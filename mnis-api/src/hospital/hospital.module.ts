import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { BedsService } from './beds.service';
import { BloodBankService } from './blood-bank.service';
import { ComplianceService } from './compliance.service';
import { ErService } from './er.service';
import { LiveErService } from './live-er.service';
import { OrService } from './or.service';
import {
  BedsErController,
  BloodBankController,
  ComplianceController,
  OrController,
} from './hospital.controller';

/** Hospital operations: beds, emergency, operating theatres, blood bank and quality indicators. */
@Module({
  imports: [NotificationsModule],
  controllers: [BedsErController, BloodBankController, OrController, ComplianceController],
  providers: [
    BedsService,
    ErService,
    OrService,
    BloodBankService,
    ComplianceService,
    LiveErService,
  ],
})
export class HospitalModule {}
