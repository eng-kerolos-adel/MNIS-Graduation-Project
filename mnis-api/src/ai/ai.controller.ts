import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { Audit, Roles } from '../common/decorators';
import { AiService } from './ai.service';
import { AiAskDto, AiForecastQueryDto } from './dto/ai.dto';

/** Ministry AI (early warning, forecasts, recommendations, Q&A, weekly report). Executives only. */
@ApiTags('ai')
@ApiBearerAuth()
@Audit('AI')
@Roles(Role.EXECUTIVE)
@Controller('ai')
export class AiController {
  constructor(private readonly ai: AiService) {}

  @Get('status')
  status() {
    return this.ai.status();
  }

  @Get('overview')
  overview() {
    return this.ai.cached('/v1/overview');
  }

  @Get('alerts')
  alerts() {
    return this.ai.cached('/v1/alerts');
  }

  @Get('forecast')
  forecast(@Query() q: AiForecastQueryDto) {
    return this.ai.cached('/v1/forecast', {
      governorate: q.governorate || null,
      syndrome: q.syndrome || null,
      horizon: q.horizon ?? 14,
    });
  }

  @Get('recommendations')
  recommendations() {
    return this.ai.cached('/v1/recommendations');
  }

  @Post('ask')
  ask(@Body() dto: AiAskDto) {
    return this.ai.call('/v1/ask', { question: dto.question.trim(), locale: dto.locale ?? 'ar' });
  }

  @Get('reports/weekly')
  weeklyReport() {
    // The report text is model-written; keep it for 10 minutes so reopening it is instant.
    return this.ai.cached('/v1/reports/weekly', {}, 600_000);
  }
}
