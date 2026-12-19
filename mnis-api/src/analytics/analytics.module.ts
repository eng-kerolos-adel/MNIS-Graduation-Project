import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { EpidemiologyEngineService } from './epidemiology-engine.service';
import { AnalyticsController } from './analytics.controller';
import { AnalyticsService } from './analytics.service';

// --- Module ---
@Module({
  imports: [PrismaModule, NotificationsModule],
  controllers: [AnalyticsController],
  providers: [AnalyticsService, EpidemiologyEngineService],
  exports: [AnalyticsService, EpidemiologyEngineService],
})
export class AnalyticsModule {}
