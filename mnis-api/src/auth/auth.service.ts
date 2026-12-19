import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { NotifType, Prisma, Role } from '@prisma/client';
import * as argon2 from 'argon2';
import { randomBytes, randomUUID } from 'crypto';
import { env } from '../config/env';
import { AuthStateCache } from '../common/auth-state-cache';
import { AuthAuditService } from '../common/auth-audit.service';
import { MfaService } from './mfa.service';
import { PrismaService } from '../prisma/prisma.service';
import { CryptoService } from '../common/crypto.service';
import { assertPhoneAvailable, maskPhone, normalizePhoneE164 } from '../common/phone.util';
import { FirebaseAdminService } from '../firebase/firebase-admin.service';
import { NotificationsService } from '../notifications/notifications.service';

export interface ClientMeta {
  ip?: string;
  userAgent?: string;
}

@Injectable()
export class AuthService {
  constructor(
    private prisma: PrismaService,
    private jwt: JwtService,
    private crypto: CryptoService,
    private firebase: FirebaseAdminService,
    private notifs: NotificationsService,
    private authCache: AuthStateCache,
    private authAudit: AuthAuditService,
    private mfa: MfaService,
  ) {}

  async login(identifier: string, password: string, meta: ClientMeta) {
    const id = identifier.trim();
    const include = { patient: { select: { phoneVerifiedAt: true } } };
    const user = /^\d{14}$/.test(id)
      ? await this.prisma.user.findFirst({
          where: { patient: { nationalIdIdx: this.crypto.blindIndex(id) } },
          include,
        })
      : await this.prisma.user.findUnique({ where: { email: id.toLowerCase() }, include });
    // Same error for every failure mode: no user enumeration.
    const fail = () => new UnauthorizedException('INVALID_CREDENTIALS');
    if (!user || !user.isActive) {
      await argon2.hash(password).catch(() => undefined);
      this.authAudit.record(null, 'LOGIN_FAILED', { ip: meta.ip });
      throw fail();
    }
    if (user.lockedUntil && user.lockedUntil > new Date()) {
      this.authAudit.record(user.id, 'LOGIN_LOCKED', { ip: meta.ip });
      throw fail();
    }

    const ok = await argon2.verify(user.passwordHash, password).catch(() => false);
    if (!ok) {
      await this.authAudit.recordFailure(user.id, 'LOGIN_FAILED', { ip: meta.ip });
      throw fail();
    }
    // Staff with SMS 2FA: the password alone only earns a short-lived challenge.
    if (user.mfaEnabled && user.role !== Role.PATIENT) {
      this.authAudit.record(user.id, 'MFA_CHALLENGE_ISSUED', { ip: meta.ip });
      return this.mfa.createChallenge(user);
    }
    return this.completeLogin(user, meta);
  }

  /** Second step of a 2FA login: exchanges the challenge + SMS proof (or a recovery code) for tokens. */
  async completeMfaLogin(
    mfaToken: string,
    proof: { firebaseIdToken?: string; recoveryCode?: string },
    meta: ClientMeta,
  ) {
    const userId = await this.mfa.verifyChallenge(mfaToken, proof, { ip: meta.ip });
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { patient: { select: { phoneVerifiedAt: true } } },
    });
    if (!user || !user.isActive) throw new UnauthorizedException('INVALID_CREDENTIALS');
    return this.completeLogin(user, meta);
  }

  private async completeLogin(
    user: Prisma.UserGetPayload<{ include: { patient: { select: { phoneVerifiedAt: true } } } }>,
    meta: ClientMeta,
  ) {
    if (user.failedLogins || user.lockedUntil) {
      await this.prisma.user.update({
        where: { id: user.id },
        data: { failedLogins: 0, lockedUntil: null },
      });
    }
    const tokens = await this.issue(user.id, user.role, randomUUID(), meta);
    this.authAudit.record(user.id, 'LOGIN_SUCCESS', { ip: meta.ip });
    return {
      ...tokens,
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        fullNameEn: user.fullNameEn,
        fullNameAr: user.fullNameAr,
        licenseNo: user.licenseNo,
        specialityEn: user.specialityEn,
        specialityAr: user.specialityAr,
        facilityEn: user.facilityEn,
        facilityAr: user.facilityAr,
        governorate: user.governorate,
        city: user.city,
        district: user.district,
        addressEn: user.addressEn,
        addressAr: user.addressAr,
        latitude: user.latitude,
        longitude: user.longitude,
        patientId: user.patientId,
        mustChangePassword: user.mustChangePassword,
        phoneVerified: user.role !== Role.PATIENT || Boolean(user.patient?.phoneVerifiedAt),
      },
    };
  }

  async refresh(rawToken: string | undefined, meta: ClientMeta) {
    if (!rawToken) throw new UnauthorizedException();
    const row = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: this.crypto.sha256(rawToken) },
      include: { user: true },
    });
    if (!row) throw new UnauthorizedException();
    if (row.revokedAt) {
      const elapsedMs = Date.now() - row.revokedAt.getTime();
      // Only allow the 10s grace window if the session family still has an active unrevoked token
      // (i.e. concurrent rotation in progress, NOT explicitly logged out / revoked).
      if (elapsedMs <= 10_000 && row.expiresAt >= new Date() && row.user.isActive) {
        const activeSibling = await this.prisma.refreshToken.findFirst({
          where: { familyId: row.familyId, revokedAt: null },
          select: { id: true },
        });
        if (activeSibling) {
          return this.issue(row.userId, row.user.role, row.familyId, meta);
        }
      }
      // A rotated or logged-out token was presented again => kill the whole family.
      await this.prisma.refreshToken.updateMany({
        where: { familyId: row.familyId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      throw new UnauthorizedException();
    }
    if (row.expiresAt < new Date() || !row.user.isActive) throw new UnauthorizedException();
    return this.issue(row.userId, row.user.role, row.familyId, meta, row.id);
  }

  async logout(rawToken: string | undefined) {
    if (!rawToken) return;
    const row = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: this.crypto.sha256(rawToken) },
    });
    if (row)
      await this.prisma.refreshToken.updateMany({
        where: { familyId: row.familyId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
  }

  async me(userId: string) {
    const u = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        role: true,
        fullNameEn: true,
        fullNameAr: true,
        licenseNo: true,
        specialityEn: true,
        specialityAr: true,
        facilityEn: true,
        facilityAr: true,
        governorate: true,
        city: true,
        district: true,
        addressEn: true,
        addressAr: true,
        latitude: true,
        longitude: true,
        patientId: true,
        mustChangePassword: true,
        patient: { select: { phoneVerifiedAt: true } },
      },
    });
    if (!u) return u;
    const { patient, ...rest } = u;
    return { ...rest, phoneVerified: u.role !== Role.PATIENT || Boolean(patient?.phoneVerifiedAt) };
  }

  async createFirebaseToken(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, role: true, facilityEn: true, patientId: true, isActive: true },
    });
    if (!user || !user.isActive) throw new UnauthorizedException();
    return this.firebase.createCustomToken(user);
  }

  async getPhoneStatus(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { patient: { select: { phone: true, phoneVerifiedAt: true } } },
    });
    const phone = user?.patient?.phone ?? null;
    const verifiedAt = user?.patient?.phoneVerifiedAt ?? null;
    return {
      hasPhone: Boolean(phone),
      phoneE164: phone,
      phoneMasked: maskPhone(phone),
      verified: Boolean(phone && verifiedAt),
      verifiedAt,
    };
  }

  async verifyCitizenPhone(userId: string, firebaseIdToken: string) {
    const decoded = await this.firebase.verifyIdToken(firebaseIdToken);
    const verifiedPhone = normalizePhoneE164(decoded.phone_number);
    if (!verifiedPhone) {
      throw new BadRequestException('INVALID_FIREBASE_TOKEN');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, patientId: true, patient: { select: { id: true, phone: true } } },
    });
    if (!user?.patient) {
      throw new BadRequestException('NO_PHONE_REGISTERED');
    }
    const registeredPhone = normalizePhoneE164(user.patient.phone);
    if (!registeredPhone) {
      throw new BadRequestException('NO_PHONE_REGISTERED');
    }
    if (registeredPhone !== verifiedPhone) {
      throw new ForbiddenException('PHONE_MISMATCH');
    }
    await assertPhoneAvailable(this.prisma, registeredPhone, user.patient.id);

    const verifiedAt = new Date();
    await this.prisma.patient.update({
      where: { id: user.patient.id },
      data: { phoneVerifiedAt: verifiedAt },
    });

    await this.notifs.sendToUser(
      user.id,
      NotifType.GENERAL,
      'Identity Verified',
      'تم تأكيد هويتك بنجاح',
      'Your reception-registered phone number has been verified in MNIS.',
      'تم التحقق من رقم هاتفك المسجل لدى الاستقبال وتأكيد هويتك كمواطن في منظومة MNIS.',
      { event: 'PHONE_VERIFIED' },
    );

    return {
      verified: true,
      phoneMasked: maskPhone(registeredPhone),
      verifiedAt,
    };
  }

  listSessions(userId: string) {
    return this.prisma.refreshToken.findMany({
      where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
      select: { id: true, ip: true, userAgent: true, createdAt: true, expiresAt: true },
    });
  }

  async revokeAllSessions(userId: string) {
    const res = await this.prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return { revoked: res.count };
  }

  async changePassword(userId: string, current: string, next: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || !(await argon2.verify(user.passwordHash, current).catch(() => false)))
      throw new UnauthorizedException('INVALID_CREDENTIALS');
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: userId },
        data: {
          passwordHash: await argon2.hash(next),
          mustChangePassword: false,
          failedLogins: 0,
          lockedUntil: null,
        },
      }),
      // Every existing session is signed out; the client must log in again with the new password.
      this.prisma.refreshToken.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);
    this.authCache.invalidate(userId);
    this.authAudit.record(userId, 'PASSWORD_CHANGED');
    return { ok: true, reloginRequired: true };
  }

  private async issue(
    userId: string,
    role: string,
    familyId: string,
    meta: ClientMeta,
    revokeId?: string,
  ) {
    const accessToken = await this.jwt.signAsync(
      { sub: userId, role },
      { secret: env.JWT_ACCESS_SECRET, expiresIn: env.ACCESS_TTL_SECONDS, algorithm: 'HS256' },
    );
    const refreshToken = randomBytes(48).toString('base64url');
    const createOp = this.prisma.refreshToken.create({
      data: {
        userId,
        familyId,
        tokenHash: this.crypto.sha256(refreshToken),
        expiresAt: new Date(Date.now() + env.REFRESH_TTL_DAYS * 86_400_000),
        ip: meta.ip?.slice(0, 64),
        userAgent: meta.userAgent?.slice(0, 200),
      },
    });
    if (revokeId) {
      await this.prisma.$transaction([
        this.prisma.refreshToken.update({
          where: { id: revokeId },
          data: { revokedAt: new Date() },
        }),
        createOp,
      ]);
    } else {
      await createOp;
    }
    return { accessToken, refreshToken, expiresIn: env.ACCESS_TTL_SECONDS };
  }
}
