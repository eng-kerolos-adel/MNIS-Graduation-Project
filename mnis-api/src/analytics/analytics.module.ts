import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { AiModule } from '../ai/ai.module';
import { DirectivesService } from './directives.service';
import { AnalyticsController } from './analytics.controller';
import { AnalyticsService } from './analytics.service';

// --- Module ---
@Module({
  imports: [PrismaModule, NotificationsModule, AiModule],
  controllers: [AnalyticsController],
  providers: [AnalyticsService, DirectivesService],
  exports: [AnalyticsService],
})
export class AnalyticsModule {}
