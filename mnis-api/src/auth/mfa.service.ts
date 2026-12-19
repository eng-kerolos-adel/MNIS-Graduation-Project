import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Role } from '@prisma/client';
import * as argon2 from 'argon2';
import { randomBytes } from 'crypto';
import { AuthAuditService } from '../common/auth-audit.service';
import { CryptoService } from '../common/crypto.service';
import { maskPhone, normalizePhoneE164 } from '../common/phone.util';
import { env } from '../config/env';
import { FirebaseAdminService } from '../firebase/firebase-admin.service';
import { PrismaService } from '../prisma/prisma.service';

/** Lifetime of the login challenge issued after a correct password when 2FA is on. */
const MFA_CHALLENGE_TTL_SECONDS = 300;
/** A Firebase sign-in older than this cannot complete a login or enable 2FA (prevents replaying an old token). */
const MAX_SMS_AUTH_AGE_SECONDS = 300;
const RECOVERY_CODE_COUNT = 8;

export interface MfaChallenge {
  mfaRequired: true;
  mfaToken: string;
  method: 'SMS';
  phoneE164: string;
  phoneMasked: string | null;
  expiresIn: number;
}

/**
 * Optional SMS two-factor authentication for staff.
 * The SMS itself is sent and checked by Firebase Phone Auth on the client (the same provider the
 * citizen app already uses); the API only accepts a fresh Firebase ID token whose verified phone
 * number matches the one enrolled on the account. One-time recovery codes cover lost phones.
 */
@Injectable()
export class MfaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly crypto: CryptoService,
    private readonly firebase: FirebaseAdminService,
    private readonly authAudit: AuthAuditService,
  ) {}

  /** The challenge secret is derived from, but never equal to, the access-token secret, so a challenge can never be used as an access token. */
  private get challengeSecret() {
    return `${env.JWT_ACCESS_SECRET}:mfa-challenge`;
  }

  async createChallenge(user: { id: string; mfaPhone: string | null }): Promise<MfaChallenge> {
    if (!user.mfaPhone) throw new UnauthorizedException('INVALID_CREDENTIALS');
    const mfaToken = await this.jwt.signAsync(
      { sub: user.id, typ: 'mfa' },
      { secret: this.challengeSecret, expiresIn: MFA_CHALLENGE_TTL_SECONDS, algorithm: 'HS256' },
    );
    return {
      mfaRequired: true,
      mfaToken,
      method: 'SMS',
      phoneE164: user.mfaPhone,
      phoneMasked: maskPhone(user.mfaPhone),
      expiresIn: MFA_CHALLENGE_TTL_SECONDS,
    };
  }

  /** Validates the second factor and returns the user id the challenge was issued for. */
  async verifyChallenge(
    mfaToken: string,
    proof: { firebaseIdToken?: string; recoveryCode?: string },
    meta: { ip?: string } = {},
  ): Promise<string> {
    let sub: string;
    try {
      const payload = await this.jwt.verifyAsync<{ sub: string; typ: string }>(mfaToken, {
        secret: this.challengeSecret,
        algorithms: ['HS256'],
      });
      if (payload.typ !== 'mfa') throw new Error('wrong token type');
      sub = payload.sub;
    } catch {
      throw new UnauthorizedException('MFA_CHALLENGE_EXPIRED');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: sub },
      select: {
        id: true,
        isActive: true,
        mfaEnabled: true,
        mfaPhone: true,
        mfaRecoveryCodes: true,
        lockedUntil: true,
      },
    });
    if (!user || !user.isActive || !user.mfaEnabled)
      throw new UnauthorizedException('MFA_CHALLENGE_EXPIRED');
    if (user.lockedUntil && user.lockedUntil > new Date())
      throw new UnauthorizedException('INVALID_CREDENTIALS');

    if (proof.recoveryCode) {
      const hash = this.hashRecoveryCode(proof.recoveryCode);
      if (!user.mfaRecoveryCodes.includes(hash)) {
        await this.authAudit.recordFailure(user.id, 'MFA_RECOVERY_FAILED', meta);
        throw new UnauthorizedException('INVALID_MFA_CODE');
      }
      // Consume atomically: the update only matches while the code is still unused.
      const consumed = await this.prisma.user.updateMany({
        where: { id: user.id, mfaRecoveryCodes: { has: hash } },
        data: { mfaRecoveryCodes: user.mfaRecoveryCodes.filter((c) => c !== hash) },
      });
      if (consumed.count === 0) throw new UnauthorizedException('INVALID_MFA_CODE');
      this.authAudit.record(user.id, 'MFA_RECOVERY_CODE_USED', meta);
      return user.id;
    }

    if (!proof.firebaseIdToken) throw new BadRequestException('MFA_PROOF_REQUIRED');
    const phone = await this.verifiedSmsPhone(proof.firebaseIdToken);
    if (phone !== user.mfaPhone) {
      await this.authAudit.recordFailure(user.id, 'MFA_SMS_FAILED', meta);
      throw new UnauthorizedException('INVALID_MFA_CODE');
    }
    return user.id;
  }

  async status(userId: string) {
    const u = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        role: true,
        mfaEnabled: true,
        mfaEnabledAt: true,
        mfaPhone: true,
        mfaRecoveryCodes: true,
      },
    });
    if (!u) throw new UnauthorizedException();
    return {
      available: u.role !== Role.PATIENT,
      enabled: u.mfaEnabled,
      method: u.mfaEnabled ? 'SMS' : null,
      enabledAt: u.mfaEnabledAt,
      phoneMasked: maskPhone(u.mfaPhone),
      recoveryCodesRemaining: u.mfaRecoveryCodes.length,
    };
  }

  async enable(userId: string, firebaseIdToken: string) {
    const u = await this.prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
    if (!u) throw new UnauthorizedException();
    if (u.role === Role.PATIENT) throw new ForbiddenException('MFA_STAFF_ONLY');
    const phone = await this.verifiedSmsPhone(firebaseIdToken);
    const owner = await this.prisma.user.findUnique({
      where: { mfaPhone: phone },
      select: { id: true },
    });
    if (owner && owner.id !== userId) throw new ConflictException('MFA_PHONE_IN_USE');

    const codes = this.generateRecoveryCodes();
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        mfaEnabled: true,
        mfaEnabledAt: new Date(),
        mfaPhone: phone,
        mfaRecoveryCodes: codes.map((c) => this.hashRecoveryCode(c)),
      },
    });
    this.authAudit.record(userId, 'MFA_ENABLED');
    return { enabled: true, phoneMasked: maskPhone(phone), recoveryCodes: codes };
  }

  async disable(userId: string, password: string) {
    await this.assertPassword(userId, password);
    await this.prisma.user.update({
      where: { id: userId },
      data: { mfaEnabled: false, mfaEnabledAt: null, mfaPhone: null, mfaRecoveryCodes: [] },
    });
    this.authAudit.record(userId, 'MFA_DISABLED');
    return { enabled: false };
  }

  async regenerateRecoveryCodes(userId: string, password: string) {
    const u = await this.assertPassword(userId, password);
    if (!u.mfaEnabled) throw new BadRequestException('MFA_NOT_ENABLED');
    const codes = this.generateRecoveryCodes();
    await this.prisma.user.update({
      where: { id: userId },
      data: { mfaRecoveryCodes: codes.map((c) => this.hashRecoveryCode(c)) },
    });
    this.authAudit.record(userId, 'MFA_RECOVERY_CODES_REGENERATED');
    return { recoveryCodes: codes };
  }

  private async assertPassword(userId: string, password: string) {
    const u = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { passwordHash: true, mfaEnabled: true },
    });
    if (!u || !(await argon2.verify(u.passwordHash, password).catch(() => false))) {
      throw new UnauthorizedException('INVALID_CREDENTIALS');
    }
    return u;
  }

  /** Verifies a Firebase ID token produced by a *recent* SMS sign-in and returns its phone number. */
  private async verifiedSmsPhone(firebaseIdToken: string): Promise<string> {
    const decoded = await this.firebase.verifyIdToken(firebaseIdToken);
    const phone = normalizePhoneE164(decoded.phone_number);
    const provider = (decoded.firebase as { sign_in_provider?: string } | undefined)
      ?.sign_in_provider;
    const authAgeSeconds = Math.floor(Date.now() / 1000) - Number(decoded.auth_time ?? 0);
    if (!phone || provider !== 'phone') throw new BadRequestException('INVALID_FIREBASE_TOKEN');
    if (authAgeSeconds > MAX_SMS_AUTH_AGE_SECONDS)
      throw new UnauthorizedException('MFA_SMS_EXPIRED');
    return phone;
  }

  private generateRecoveryCodes(): string[] {
    // 10 base32 characters (50 bits) per code, shown as XXXXX-XXXXX.
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    return Array.from({ length: RECOVERY_CODE_COUNT }, () => {
      const bytes = randomBytes(10);
      const chars = Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
      return `${chars.slice(0, 5)}-${chars.slice(5)}`;
    });
  }

  private hashRecoveryCode(code: string): string {
    return this.crypto.sha256(
      code
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, ''),
    );
  }
}
