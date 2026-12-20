import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AddressChangeStatus, FacilityType, NotifType, Role, Prisma } from '@prisma/client';
import { FacilitiesService, facilityTypeForStaff } from '../facilities/facilities.service';
import * as argon2 from 'argon2';
import { AuthStateCache } from '../common/auth-state-cache';
import { AuthAuditService } from '../common/auth-audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { generateTempPassword } from '../common/password.util';
import {
  getGovernorateMeta,
  inferLocationFromFacilityText,
  normalizeGovernorate,
} from '../common/egypt-geo.util';
import { NotificationsService } from '../notifications/notifications.service';
import {
  CreateStaffDto,
  UpdateLocationDto,
  CreateFacilityBundleDto,
  AuditLogQueryDto,
} from './dto/admin.dto';
import { BUNDLE_ROLES, SELECT } from './admin.helpers';

@Injectable()
export class AdminService {
  constructor(
    private prisma: PrismaService,
    private notifs: NotificationsService,
    private authCache: AuthStateCache,
    private authAudit: AuthAuditService,
    private facilities: FacilitiesService,
  ) {}

  private resolveLocationFields(input: {
    governorate?: string;
    city?: string;
    district?: string;
    addressEn?: string;
    addressAr?: string;
    latitude?: number;
    longitude?: number;
    facilityEn?: string;
    facilityAr?: string;
  }) {
    // Only the governorate may be recognised from the address or facility name; coordinates,
    // city and address are stored only when actually entered (never approximated).
    const inferred = inferLocationFromFacilityText(input.facilityEn, input.facilityAr);
    const governorate =
      normalizeGovernorate(input.governorate) ??
      normalizeGovernorate(input.addressAr) ??
      normalizeGovernorate(input.addressEn) ??
      inferred.governorate ??
      null;
    return {
      governorate,
      city: input.city?.trim() || null,
      district: input.district?.trim() || null,
      addressAr: input.addressAr?.trim() || null,
      addressEn: input.addressEn?.trim() || null,
      latitude: typeof input.latitude === 'number' ? input.latitude : null,
      longitude: typeof input.longitude === 'number' ? input.longitude : null,
    };
  }

  list() {
    return this.prisma.user.findMany({
      where: { role: { not: Role.PATIENT } },
      select: SELECT,
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
  }

  async create(dto: CreateStaffDto) {
    const temp = generateTempPassword();
    const loc = this.resolveLocationFields(dto);
    const user = await this.prisma.user.create({
      data: {
        ...dto,
        ...loc,
        email: dto.email.toLowerCase(),
        passwordHash: await argon2.hash(temp),
        mustChangePassword: true,
      },
      select: SELECT,
    });
    const facilityId = await this.facilities.linkStaffByName(
      user.facilityEn,
      user.facilityAr,
      facilityTypeForStaff(user.role, user.specialityEn, user.licenseNo),
      loc,
    );
    // The temporary password is shown exactly once and never stored in clear.
    return {
      user: { ...user, facilityId: facilityId ?? user.facilityId },
      temporaryPassword: temp,
    };
  }

  async setActive(id: string, isActive: boolean, actorId?: string) {
    if (actorId && id === actorId && !isActive) {
      throw new BadRequestException('CANNOT_DEACTIVATE_SELF');
    }
    const u = await this.prisma.user.findUnique({ where: { id } });
    if (!u || u.role === Role.PATIENT) throw new NotFoundException();
    const [user] = await this.prisma.$transaction([
      this.prisma.user.update({ where: { id }, data: { isActive }, select: SELECT }),
      ...(isActive
        ? []
        : [
            this.prisma.refreshToken.updateMany({
              where: { userId: id, revokedAt: null },
              data: { revokedAt: new Date() },
            }),
          ]),
    ]);
    this.authCache.invalidate(id);
    return user;
  }

  async resetPassword(id: string) {
    const u = await this.prisma.user.findUnique({ where: { id } });
    if (!u || u.role === Role.PATIENT) throw new NotFoundException();
    const temp = generateTempPassword();
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id },
        data: {
          passwordHash: await argon2.hash(temp),
          mustChangePassword: true,
          failedLogins: 0,
          lockedUntil: null,
          // An admin reset is the recovery path for a lost 2FA phone: the user re-enrols after login.
          mfaEnabled: false,
          mfaEnabledAt: null,
          mfaPhone: null,
          mfaRecoveryCodes: [],
        },
      }),
      this.prisma.refreshToken.updateMany({
        where: { userId: id, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);
    this.authCache.invalidate(id);
    if (u.mfaEnabled) this.authAudit.record(id, 'MFA_RESET_BY_ADMIN');
    return { temporaryPassword: temp, mfaReset: u.mfaEnabled };
  }

  async deleteStaff(id: string, actorId: string) {
    if (id === actorId) {
      throw new BadRequestException('CANNOT_DELETE_SELF');
    }
    const target = await this.prisma.user.findUnique({
      where: { id },
      select: { id: true, role: true, email: true, fullNameEn: true },
    });
    if (!target || target.role === Role.PATIENT) {
      throw new NotFoundException('STAFF_NOT_FOUND');
    }

    await this.prisma.$transaction([
      this.prisma.pushNotification.deleteMany({ where: { userId: id } }),
      this.prisma.doctorSchedule.deleteMany({ where: { doctorId: id } }),
      this.prisma.refreshToken.deleteMany({ where: { userId: id } }),
      this.prisma.pushToken.deleteMany({ where: { userId: id } }),

      this.prisma.appointment.updateMany({ where: { doctorId: id }, data: { doctorId: null } }),
      this.prisma.appointment.updateMany({
        where: { decidedById: id },
        data: { decidedById: null },
      }),
      this.prisma.visit.updateMany({ where: { doctorId: id }, data: { doctorId: null } }),
      this.prisma.prescription.updateMany({
        where: { verifiedById: id },
        data: { verifiedById: null },
      }),
      this.prisma.prescription.updateMany({
        where: { dispensedById: id },
        data: { dispensedById: null },
      }),
      this.prisma.renewalRequest.updateMany({
        where: { decidedById: id },
        data: { decidedById: null },
      }),
      this.prisma.labSample.updateMany({ where: { enteredById: id }, data: { enteredById: null } }),
      this.prisma.labSample.updateMany({
        where: { verifiedById: id },
        data: { verifiedById: null },
      }),
      this.prisma.conditionFlag.updateMany({
        where: { reviewedById: id },
        data: { reviewedById: null },
      }),
      this.prisma.referral.updateMany({ where: { decidedById: id }, data: { decidedById: null } }),
      this.prisma.document.updateMany({
        where: { reviewedById: id },
        data: { reviewedById: null },
      }),
      this.prisma.shareToken.updateMany({ where: { usedById: id }, data: { usedById: null } }),
      this.prisma.nfcCard.updateMany({ where: { printedById: id }, data: { printedById: null } }),
      this.prisma.nfcCard.updateMany({ where: { revokedById: id }, data: { revokedById: null } }),
      this.prisma.pharmacySettlement.updateMany({
        where: { submittedById: id },
        data: { submittedById: null },
      }),
      this.prisma.patient.updateMany({
        where: { deletionRequestedById: id },
        data: { deletionRequestedById: null },
      }),

      this.prisma.referral.updateMany({ where: { senderId: id }, data: { senderId: actorId } }),
      this.prisma.prescription.updateMany({
        where: { physicianId: id },
        data: { physicianId: actorId },
      }),
      this.prisma.pharmacyClaim.updateMany({
        where: { dispensedById: id },
        data: { dispensedById: actorId },
      }),
      this.prisma.labSample.updateMany({
        where: { orderedById: id },
        data: { orderedById: actorId },
      }),
      this.prisma.conditionFlag.updateMany({
        where: { flaggedById: id },
        data: { flaggedById: actorId },
      }),
      this.prisma.calibrationRecord.updateMany({
        where: { performedById: id },
        data: { performedById: actorId },
      }),
      this.prisma.radiologyUpload.updateMany({
        where: { uploadedById: id },
        data: { uploadedById: actorId },
      }),
      this.prisma.orCase.updateMany({ where: { surgeonId: id }, data: { surgeonId: actorId } }),
      this.prisma.orCase.updateMany({ where: { createdById: id }, data: { createdById: actorId } }),

      this.prisma.user.delete({ where: { id } }),
    ]);

    this.authCache.invalidate(id);
    return { ok: true, deletedId: id, email: target.email };
  }

  async getAuditLogs(q: AuditLogQueryDto = {}) {
    const at: Prisma.DateTimeFilter = {};
    if (q.from) at.gte = new Date(q.from);
    if (q.to) at.lte = new Date(q.to);
    if (q.before) at.lt = new Date(q.before);
    const logs = await this.prisma.auditLog.findMany({
      where: {
        ...(q.userId && { userId: q.userId }),
        ...(q.resourceType && { resourceType: q.resourceType }),
        ...(q.resourceId && { resourceId: q.resourceId }),
        ...(q.method && { method: q.method.toUpperCase() }),
        ...(q.path && { path: { contains: q.path, mode: 'insensitive' as const } }),
        ...(q.statusCode && { statusCode: q.statusCode }),
        ...(Object.keys(at).length && { at }),
      },
      orderBy: { at: 'desc' },
      take: q.limit ?? 100,
    });
    const userIds = Array.from(new Set(logs.map((l) => l.userId).filter((x): x is string => !!x)));
    const users = await this.prisma.user.findMany({
      where: { id: { in: userIds } },
      select: { id: true, email: true, fullNameEn: true, fullNameAr: true, role: true },
    });
    const userMap = new Map(users.map((u) => [u.id, u]));
    return logs.map((l) => ({
      ...l,
      createdAt: l.at,
      actor: l.userId ? (userMap.get(l.userId) ?? null) : null,
    }));
  }

  async getSecurityPosture() {
    const [
      totalAuditLogs,
      failedRequests,
      activeSessions,
      lockedAccounts,
      activeNfcCards,
      revokedNfcCards,
      signedPrescriptions,
      totalPatients,
    ] = await Promise.all([
      this.prisma.auditLog.count(),
      this.prisma.auditLog.count({ where: { statusCode: { gte: 400 } } }),
      this.prisma.refreshToken.count({ where: { revokedAt: null, expiresAt: { gt: new Date() } } }),
      this.prisma.user.count({ where: { lockedUntil: { gt: new Date() } } }),
      this.prisma.nfcCard.count({ where: { status: 'ACTIVE' } }),
      this.prisma.nfcCard.count({ where: { status: { not: 'ACTIVE' } } }),
      this.prisma.prescription.count({ where: { signatureHash: { not: null } } }),
      this.prisma.patient.count(),
    ]);

    return {
      encryptionStandard: 'AES-256-GCM (Authenticated Field-Level Encryption)',
      blindIndexStandard: 'HMAC-SHA256 (O(1) Constant-Time National ID Lookup)',
      passwordStandard: 'Argon2id + 5-Strike Brute-Force Lockout',
      rxSignatureStandard: 'HMAC-SHA256 Canonical Digital Seal',
      nationalScaleCapacity: 120_000_000,
      governorateShards: 27,
      totalAuditLogs,
      failedRequests,
      activeSessions,
      lockedAccounts,
      activeNfcCards,
      revokedNfcCards,
      signedPrescriptions,
      totalPatients,
      checkedAt: new Date().toISOString(),
    };
  }

  async listFacilities() {
    const staff = await this.prisma.user.findMany({
      where: { role: { not: Role.PATIENT } },
      select: SELECT,
      orderBy: { createdAt: 'asc' },
    });

    const groups = new Map<
      string,
      {
        key: string;
        facilityEn: string;
        facilityAr: string;
        staff: typeof staff;
      }
    >();

    for (const u of staff) {
      const en = u.facilityEn?.trim() || 'Not linked to a facility';
      const ar = u.facilityAr?.trim() || 'غير مرتبط بمنشأة';
      const key = en.toLowerCase();
      const existing = groups.get(key);
      if (existing) {
        existing.staff.push(u);
      } else {
        groups.set(key, { key, facilityEn: en, facilityAr: ar, staff: [u] });
      }
    }

    return Array.from(groups.values()).map((g) => {
      const roles = new Set(g.staff.map((s) => s.role));
      const hasAssistant = g.staff.some((s) => s.specialityEn === 'CLINIC_ASSISTANT');
      const isRadiology = g.staff.some(
        (s) =>
          s.specialityEn?.toUpperCase().startsWith('RADIOLOGY') ||
          s.licenseNo?.toUpperCase().startsWith('RAD-'),
      );
      let facilityType:
        'CLINIC' | 'LAB' | 'RADIOLOGY' | 'HOSPITAL' | 'PHARMACY' | 'RECEPTION' | 'COMMAND' =
        'COMMAND';
      if (roles.has(Role.HOSPITAL_STAFF)) {
        facilityType = 'HOSPITAL';
      } else if (roles.has(Role.LAB_TECH)) {
        facilityType = isRadiology ? 'RADIOLOGY' : 'LAB';
      } else if (hasAssistant || roles.has(Role.DOCTOR)) {
        facilityType = 'CLINIC';
      } else if (roles.has(Role.PHARMACIST)) {
        facilityType = 'PHARMACY';
      } else if (roles.has(Role.RECEPTIONIST)) {
        facilityType = 'RECEPTION';
      }
      const primaryWithLoc =
        g.staff.find((s) => s.governorate || s.addressAr || s.latitude != null) ?? g.staff[0];
      const fallbackLoc = inferLocationFromFacilityText(g.facilityEn, g.facilityAr);
      return {
        key: g.key,
        facilityId: g.staff.find((s) => s.facilityId)?.facilityId ?? null,
        facilityType,
        facilityEn: g.facilityEn,
        facilityAr: g.facilityAr,
        governorate: primaryWithLoc?.governorate ?? fallbackLoc.governorate,
        city: primaryWithLoc?.city ?? fallbackLoc.city,
        district: primaryWithLoc?.district ?? null,
        addressAr: primaryWithLoc?.addressAr ?? fallbackLoc.addressAr,
        addressEn: primaryWithLoc?.addressEn ?? fallbackLoc.addressEn,
        latitude: primaryWithLoc?.latitude ?? fallbackLoc.latitude,
        longitude: primaryWithLoc?.longitude ?? fallbackLoc.longitude,
        staffCount: g.staff.length,
        staff: g.staff,
      };
    });
  }

  async updateStaffLocation(id: string, dto: UpdateLocationDto) {
    const target = await this.prisma.user.findUnique({
      where: { id },
      select: { id: true, role: true, facilityEn: true, facilityAr: true, facilityId: true },
    });
    if (!target || target.role === Role.PATIENT) throw new NotFoundException('STAFF_NOT_FOUND');
    const loc = this.resolveLocationFields({
      ...dto,
      facilityEn: target.facilityEn ?? undefined,
      facilityAr: target.facilityAr ?? undefined,
    });
    if (dto.applyToFacility && target.facilityEn) {
      await this.prisma.user.updateMany({
        where: { facilityEn: target.facilityEn, role: { not: Role.PATIENT } },
        data: loc,
      });
      if (target.facilityId) {
        await this.prisma.facility.update({ where: { id: target.facilityId }, data: loc });
      }
    } else {
      await this.prisma.user.update({ where: { id }, data: loc });
    }
    return this.prisma.user.findUniqueOrThrow({ where: { id }, select: SELECT });
  }

  async listAddressChangeRequests() {
    const rows = await this.prisma.addressChangeRequest.findMany({
      include: {
        doctor: {
          select: {
            id: true,
            fullNameAr: true,
            fullNameEn: true,
            email: true,
            facilityAr: true,
            facilityEn: true,
            specialityAr: true,
            specialityEn: true,
            governorate: true,
            city: true,
            district: true,
            addressAr: true,
            addressEn: true,
          },
        },
      },
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
      take: 100,
    });
    return rows;
  }

  async decideAddressChangeRequest(
    id: string,
    decision: 'APPROVED' | 'REJECTED',
    reviewerId: string,
    note?: string,
  ) {
    const req = await this.prisma.addressChangeRequest.findUnique({
      where: { id },
      include: {
        doctor: { select: { id: true, facilityEn: true, fullNameAr: true, fullNameEn: true } },
      },
    });
    if (!req) throw new NotFoundException('ADDRESS_REQUEST_NOT_FOUND');
    if (req.status !== AddressChangeStatus.PENDING) {
      throw new BadRequestException('ADDRESS_REQUEST_ALREADY_DECIDED');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      if (decision === 'APPROVED') {
        const meta = getGovernorateMeta(req.newGovernorate);
        const locData = {
          governorate: normalizeGovernorate(req.newGovernorate) ?? req.newGovernorate,
          city: req.newCity || meta?.en || null,
          district: req.newDistrict || null,
          addressAr: req.newAddressAr,
          addressEn: req.newAddressEn || req.newAddressAr,
          latitude: req.newLatitude ?? meta?.lat ?? null,
          longitude: req.newLongitude ?? meta?.lng ?? null,
        };
        await tx.user.update({ where: { id: req.doctorId }, data: locData });
        if (req.doctor.facilityEn) {
          await tx.user.updateMany({
            where: {
              facilityEn: req.doctor.facilityEn,
              role: Role.RECEPTIONIST,
              specialityEn: 'CLINIC_ASSISTANT',
            },
            data: locData,
          });
        }
      }
      return tx.addressChangeRequest.update({
        where: { id },
        data: {
          status:
            decision === 'APPROVED' ? AddressChangeStatus.APPROVED : AddressChangeStatus.REJECTED,
          reviewedById: reviewerId,
          reviewedAt: new Date(),
          reviewNote: note?.trim() || null,
        },
      });
    });

    await this.notifs
      .sendToUser(
        req.doctorId,
        NotifType.ADDRESS_CHANGE_DECIDED,
        decision === 'APPROVED'
          ? 'Clinic Address Change Approved'
          : 'Clinic Address Change Rejected',
        decision === 'APPROVED'
          ? 'تمت الموافقة على تغيير عنوان العيادة ✓'
          : 'تم رفض طلب تغيير عنوان العيادة',
        decision === 'APPROVED'
          ? `Admin approved your clinic relocation to: ${req.newAddressEn || req.newAddressAr}.`
          : `Your clinic address change request was declined${note ? `: ${note}` : '.'}`,
        decision === 'APPROVED'
          ? `وافق مدير النظام على تحديث عنوان عيادتك إلى: ${req.newAddressAr}.`
          : `رفض مدير النظام طلب تغيير عنوان العيادة${note ? `: ${note}` : '.'}`,
        {
          category: 'ADDRESS_CHANGE_DECIDED',
          requestId: id,
          status: decision,
          href: '/doctor/schedule',
        },
      )
      .catch(() => undefined);

    return updated;
  }

  /**
   * Opens a new facility and its first accounts in one step. Creates exactly what the admin
   * entered, nothing invented:
   *  - the facility itself (type from the form; refused if one with that name already exists);
   *  - the primary account (doctor / lab intake / chief pharmacist / hospital officer);
   *  - optionally a secondary account (clinic assistant / lab specialist / dispensing pharmacist /
   *    hospital doctor) when its email and names are given.
   * Emails already in use are refused (never silently altered); licence numbers and specialities
   * come from the form or stay empty; every account must change its temporary password at first
   * sign-in. Beds, schedules and stock are added later by the facility itself.
   */
  async createFacilityBundle(dto: CreateFacilityBundleDto) {
    const facilityType =
      dto.facilityType === 'LAB'
        ? dto.labSubType === 'RADIOLOGY'
          ? FacilityType.RADIOLOGY
          : FacilityType.LAB
        : FacilityType[dto.facilityType];
    const facilityEn = dto.facilityEn.trim();
    const facilityAr = dto.facilityAr.trim();
    const loc = this.resolveLocationFields({ ...dto, facilityEn, facilityAr });

    const primaryEmail = dto.primaryEmail.trim().toLowerCase();
    const secondaryEmail = dto.secondaryEmail?.trim().toLowerCase() || null;
    if (secondaryEmail === primaryEmail) throw new BadRequestException('EMAILS_MUST_DIFFER');
    if (secondaryEmail && (!dto.secondaryNameEn?.trim() || !dto.secondaryNameAr?.trim())) {
      throw new BadRequestException('SECONDARY_NAME_REQUIRED');
    }
    const needsSpeciality =
      dto.facilityType === 'CLINIC' || (dto.facilityType === 'HOSPITAL' && !!secondaryEmail);
    if (needsSpeciality && (!dto.specialityEn?.trim() || !dto.specialityAr?.trim())) {
      throw new BadRequestException('SPECIALITY_REQUIRED');
    }
    const taken = await this.prisma.user.findMany({
      where: { email: { in: [primaryEmail, ...(secondaryEmail ? [secondaryEmail] : [])] } },
      select: { email: true },
    });
    if (taken.length)
      throw new ConflictException({ message: 'EMAIL_TAKEN', emails: taken.map((t) => t.email) });

    const roles = BUNDLE_ROLES[dto.facilityType];
    const radiology = facilityType === FacilityType.RADIOLOGY;
    const primary = {
      email: primaryEmail,
      nameEn: dto.primaryNameEn.trim(),
      nameAr: dto.primaryNameAr.trim(),
      temp: generateTempPassword(),
      ...roles.primary(radiology),
    };
    const secondary = secondaryEmail
      ? {
          email: secondaryEmail,
          nameEn: dto.secondaryNameEn!.trim(),
          nameAr: dto.secondaryNameAr!.trim(),
          temp: generateTempPassword(),
          ...roles.secondary(radiology),
        }
      : null;
    const [primaryHash, secondaryHash] = await Promise.all([
      argon2.hash(primary.temp),
      secondary ? argon2.hash(secondary.temp) : Promise.resolve(null),
    ]);
    const speciality = (isDoctor: boolean) =>
      isDoctor
        ? {
            specialityEn: dto.specialityEn?.trim() || null,
            specialityAr: dto.specialityAr?.trim() || null,
          }
        : {};

    const result = await this.prisma.$transaction(async (tx) => {
      const exists = await tx.facility.findFirst({
        where: { type: facilityType, nameEn: { equals: facilityEn, mode: 'insensitive' } },
        select: { id: true },
      });
      if (exists) throw new ConflictException('FACILITY_EXISTS');
      const facility = await tx.facility.create({
        data: {
          type: facilityType,
          nameEn: facilityEn,
          nameAr: facilityAr,
          governorate: loc.governorate ?? null,
          city: loc.city ?? null,
          district: loc.district ?? null,
          addressEn: loc.addressEn ?? null,
          addressAr: loc.addressAr ?? null,
          latitude: loc.latitude ?? null,
          longitude: loc.longitude ?? null,
        },
        select: { id: true },
      });
      const common = {
        facilityId: facility.id,
        facilityEn,
        facilityAr,
        ...loc,
        mustChangePassword: true,
      };
      const primaryUser = await tx.user.create({
        data: {
          email: primary.email,
          passwordHash: primaryHash,
          role: primary.role,
          fullNameEn: primary.nameEn,
          fullNameAr: primary.nameAr,
          licenseNo: dto.licenseNo?.trim() || null,
          ...speciality(primary.role === Role.DOCTOR),
          ...common,
        },
        select: SELECT,
      });
      const secondaryUser = secondary
        ? await tx.user.create({
            data: {
              email: secondary.email,
              passwordHash: secondaryHash!,
              role: secondary.role,
              fullNameEn: secondary.nameEn,
              fullNameAr: secondary.nameAr,
              ...speciality(secondary.role === Role.DOCTOR),
              // A clinic assistant runs the clinic of the doctor created with it.
              ...(dto.facilityType === 'CLINIC' && { assistsDoctorId: primaryUser.id }),
              ...common,
            },
            select: SELECT,
          })
        : null;
      return { facilityId: facility.id, primaryUser, secondaryUser };
    });

    this.authCache.clear();
    const accounts = [
      {
        user: result.primaryUser,
        temporaryPassword: primary.temp,
        roleLabelEn: primary.labelEn,
        roleLabelAr: primary.labelAr,
      },
      ...(result.secondaryUser && secondary
        ? [
            {
              user: result.secondaryUser,
              temporaryPassword: secondary.temp,
              roleLabelEn: secondary.labelEn,
              roleLabelAr: secondary.labelAr,
            },
          ]
        : []),
    ];
    // Temporary passwords are shown exactly once and never stored in clear.
    return {
      facilityType: dto.facilityType,
      facilityId: result.facilityId,
      facilityEn,
      facilityAr,
      accounts,
    };
  }
}
