import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { PharmacyModule } from '../pharmacy/pharmacy.module';
import { PrescriptionsController } from './prescriptions.controller';
import { PrescriptionsService } from './prescriptions.service';

@Module({
  imports: [NotificationsModule, PharmacyModule],
  controllers: [PrescriptionsController],
  providers: [PrescriptionsService],
})
export class PrescriptionsModule {}
