import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser } from '../common/decorators';
import { CryptoService } from '../common/crypto.service';
import { FacilitiesService } from '../facilities/facilities.service';
import { assertFacilityRecord, myFacilityId } from '../facilities/facility-scope';
import { hasConsentedOpenReferral } from '../referrals/referrals.service';
import { UploadRadiologyDto } from './dto/lab-equipment.dto';

const MAX_BYTES = 5 * 1024 * 1024;

const LIST_SELECT = {
  id: true,
  patientId: true,
  titleEn: true,
  titleAr: true,
  modality: true,
  bodyPartEn: true,
  bodyPartAr: true,
  findingsEn: true,
  findingsAr: true,
  mimeType: true,
  fileSizeBytes: true,
  notes: true,
  createdAt: true,
  uploadedById: true,
  facilityId: true,
  facility: { select: { nameEn: true, nameAr: true } },
} satisfies Prisma.RadiologyUploadSelect;

/**
 * Radiology images and reports. They are part of the patient's medical file:
 *  - doctors may read them (like the rest of the record);
 *  - a radiology/lab centre reads what it produced, and other centres only while the patient
 *    has a consented open referral to them;
 *  - only the producing centre may upload or delete.
 */
@Injectable()
export class RadiologyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly facilities: FacilitiesService,
  ) {}

  async listForPatient(patientId: string, u: AuthUser) {
    const canSeeAll = await this.canReadWholeHistory(patientId, u);
    const rows = await this.prisma.radiologyUpload.findMany({
      where: { patientId, ...(canSeeAll ? {} : { facilityId: myFacilityId(u) }) },
      select: LIST_SELECT,
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    return rows.map((r) => this.present(r));
  }

  async getOne(id: string, u: AuthUser) {
    const row = await this.prisma.radiologyUpload.findUnique({
      where: { id },
      include: { facility: { select: { nameEn: true, nameAr: true } } },
    });
    if (!row) throw new BadRequestException('RADIOLOGY_NOT_FOUND');
    const own = !!u.facilityId && row.facilityId === u.facilityId;
    if (!own && !(await this.canReadWholeHistory(row.patientId, u))) {
      throw new ForbiddenException('PATIENT_CONSENT_REQUIRED');
    }
    const { fileBase64, ...rest } = row;
    return { ...this.present(rest), fileBase64: this.crypto.openField(fileBase64) };
  }

  async upload(dto: UploadRadiologyDto, u: AuthUser) {
    const centre = await this.facilities.requireOwn(u, ['RADIOLOGY', 'LAB', 'HOSPITAL']);
    const base64 = dto.fileBase64.replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
    const bytes = Buffer.from(base64, 'base64').length;
    if (bytes < 1) throw new BadRequestException('RADIOLOGY_FILE_EMPTY');
    if (bytes > MAX_BYTES) throw new BadRequestException('RADIOLOGY_FILE_TOO_LARGE');
    const patient = await this.prisma.patient.findUnique({
      where: { id: dto.patientId },
      select: { id: true },
    });
    if (!patient) throw new BadRequestException('PATIENT_NOT_FOUND');

    const created = await this.prisma.radiologyUpload.create({
      data: {
        patientId: dto.patientId,
        uploadedById: u.id,
        facilityId: centre.id,
        modality: dto.modality,
        bodyPartEn: dto.bodyPartEn.trim(),
        bodyPartAr: dto.bodyPartAr.trim(),
        titleEn: dto.titleEn?.trim() || `${dto.modality} — ${dto.bodyPartEn.trim()}`,
        titleAr: dto.titleAr?.trim() || `${dto.modality} — ${dto.bodyPartAr.trim()}`,
        findingsEn: this.crypto.sealField(dto.findingsEn?.trim() || null),
        findingsAr: this.crypto.sealField(dto.findingsAr?.trim() || null),
        notes: this.crypto.sealField(dto.notes?.trim() || null),
        mimeType: dto.mimeType,
        fileSizeBytes: bytes,
        fileBase64: this.crypto.sealField(base64),
      },
      select: LIST_SELECT,
    });
    return this.present(created);
  }

  async remove(id: string, u: AuthUser) {
    assertFacilityRecord(
      await this.prisma.radiologyUpload.findUnique({ where: { id }, select: { facilityId: true } }),
      u,
      'RADIOLOGY_NOT_FOUND',
    );
    await this.prisma.radiologyUpload.delete({ where: { id } });
    return { ok: true };
  }

  /** Doctors, or a centre with a consented open referral for this patient, see every centre's imaging. */
  private async canReadWholeHistory(patientId: string, u: AuthUser) {
    if (u.role === Role.DOCTOR) return true;
    return hasConsentedOpenReferral(this.prisma, patientId, u.facilityId);
  }

  private present<
    T extends {
      notes: string | null;
      findingsEn: string | null;
      findingsAr: string | null;
      createdAt: Date;
    },
  >(row: T) {
    return {
      ...row,
      notes: this.crypto.openField(row.notes),
      findingsEn: this.crypto.openField(row.findingsEn) ?? '',
      findingsAr: this.crypto.openField(row.findingsAr) ?? '',
      uploadedAt: row.createdAt,
    };
  }
}
