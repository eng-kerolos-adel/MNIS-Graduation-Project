import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { Audit, AuthUser, CurrentUser, Roles } from '../common/decorators';
import { PrismaService } from '../prisma/prisma.service';
import { AiService } from './ai.service';
import { AiAskDto, AiForecastQueryDto, FollowUpDto } from './dto/ai.dto';

/** Ministry AI (early warning, forecasts, recommendations, Q&A, weekly report). Executives only. */
@ApiTags('ai')
@ApiBearerAuth()
@Audit('AI')
@Roles(Role.EXECUTIVE)
@Controller('ai')
export class AiController {
  constructor(
    private readonly ai: AiService,
    private readonly prisma: PrismaService,
  ) {}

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

  /** AI recommendations with the ministry's follow-up status on each. */
  @Get('recommendations')
  async recommendations() {
    const res = await this.ai.cached<{ recommendations: Array<{ id: string }> }>(
      '/v1/recommendations',
    );
    const followUps = await this.prisma.recommendationFollowUp.findMany({
      where: { recommendationId: { in: res.recommendations.map((r) => r.id) } },
    });
    const byId = new Map(followUps.map((f) => [f.recommendationId, f]));
    return {
      ...res,
      recommendations: res.recommendations.map((r) => {
        const f = byId.get(r.id);
        return {
          ...r,
          followUp: f
            ? { status: f.status, note: f.note, updatedAt: f.updatedAt }
            : { status: 'OPEN' },
        };
      }),
    };
  }

  @Patch('recommendations/:id/follow-up')
  followUp(@Param('id') id: string, @Body() dto: FollowUpDto, @CurrentUser() u: AuthUser) {
    if (!/^[A-Za-z_]+:[A-Za-z0-9_:]+$/.test(id) || id.length > 120)
      throw new BadRequestException('INVALID_RECOMMENDATION_ID');
    return this.prisma.recommendationFollowUp.upsert({
      where: { recommendationId: id },
      create: {
        recommendationId: id,
        status: dto.status,
        note: dto.note?.trim() || null,
        updatedById: u.id,
      },
      update: { status: dto.status, note: dto.note?.trim() || null, updatedById: u.id },
    });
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
