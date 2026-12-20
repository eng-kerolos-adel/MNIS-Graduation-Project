import { Injectable } from '@nestjs/common';
import { NotifType, Role } from '@prisma/client';
import { NotificationsService } from '../notifications/notifications.service';

export interface DirectiveInput {
  governorate: string;
  severity: 'ELEVATED' | 'CRITICAL';
  titleAr: string;
  titleEn: string;
  messageAr: string;
  messageEn: string;
}

/** Ministry directives: pushed in real time to hospitals, doctors, pharmacies and admins. */
@Injectable()
export class DirectivesService {
  constructor(private readonly notifs: NotificationsService) {}

  async broadcast(input: DirectiveInput) {
    await this.notifs.notifyRoles(
      [Role.HOSPITAL_STAFF, Role.DOCTOR, Role.ADMIN, Role.PHARMACIST],
      NotifType.EMERGENCY_ALERT,
      `MoHP Directive (${input.severity}) — ${input.titleEn}`,
      `توجيه من وزارة الصحة (${input.severity === 'CRITICAL' ? 'حرج' : 'عاجل'}) — ${input.titleAr}`,
      `[${input.governorate}] ${input.messageEn}`,
      `[نطاق: ${input.governorate}] ${input.messageAr}`,
      {
        category: 'MINISTRY_DIRECTIVE',
        severity: input.severity === 'CRITICAL' ? 'CRITICAL' : 'WARNING',
        governorate: input.governorate,
        href: '/notifications',
      },
    );
    return { ok: true, dispatchedAt: new Date().toISOString() };
  }
}
