import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { QcController, QcService } from './qc.service';
import { ReagentsController, ReagentsService } from './reagents.service';
import { LabAnalyticsController, LabAnalyticsService } from './lab-analytics.service';
import { RadiologyController, RadiologyService } from './radiology.service';
import { LabController } from './lab.controller';
import { LabService } from './lab.service';

@Module({
  imports: [NotificationsModule],
  controllers: [
    LabController,
    QcController,
    ReagentsController,
    LabAnalyticsController,
    RadiologyController,
  ],
  providers: [LabService, QcService, ReagentsService, LabAnalyticsService, RadiologyService],
})
export class LabModule {}
