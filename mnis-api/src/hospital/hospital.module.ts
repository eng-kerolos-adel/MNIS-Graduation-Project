import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { BloodBankController, BloodBankService } from './blood-bank.service';
import { OrController, OrService } from './or.service';
import { HospitalComplianceController, HospitalComplianceService } from './compliance.service';
import { HospitalController } from './hospital.controller';
import { HospitalService } from './hospital.service';

@Module({
  imports: [NotificationsModule],
  controllers: [
    HospitalController,
    BloodBankController,
    OrController,
    HospitalComplianceController,
  ],
  providers: [HospitalService, BloodBankService, OrService, HospitalComplianceService],
})
export class HospitalModule {}
