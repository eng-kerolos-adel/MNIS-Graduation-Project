import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { LabAnalyticsService } from './lab-analytics.service';
import {
  LabAnalyticsController,
  QcController,
  RadiologyController,
  ReagentsController,
} from './lab-equipment.controller';
import { LabController } from './lab.controller';
import { LabService } from './lab.service';
import { QcService } from './qc.service';
import { RadiologyService } from './radiology.service';
import { ReagentsService } from './reagents.service';

/** Laboratory and radiology: samples and results, reagents, analysers (QC), imaging, statistics. */
@Module({
  imports: [NotificationsModule],
  controllers: [
    LabController,
    ReagentsController,
    QcController,
    RadiologyController,
    LabAnalyticsController,
  ],
  providers: [LabService, ReagentsService, QcService, RadiologyService, LabAnalyticsService],
})
export class LabModule {}
