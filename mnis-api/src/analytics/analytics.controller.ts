import { Body, Controller, Get, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { Audit, Roles } from '../common/decorators';
import { TtlCache } from '../common/ttl-cache';
import { EpidemiologyEngineService } from './epidemiology-engine.service';
import { AnalyticsService } from './analytics.service';
import { StrategicAssistantDto, StrategicDirectiveDto } from './dto/analytics.dto';

@ApiTags('analytics')
@ApiBearerAuth()
@Audit('ANALYTICS')
@Roles(Role.EXECUTIVE)
@Controller('analytics')
export class AnalyticsController {
  /** Aggregates are cached briefly per instance: dashboards stay fast and the DB is hit once per window. */
  private readonly cache = new TtlCache();

  constructor(
    private svc: AnalyticsService,
    private epi: EpidemiologyEngineService,
  ) {}

  @Get('overview')
  getOverview() {
    return this.svc.getOverview();
  }

  @Get('uhia')
  getUhiaCoverage() {
    return this.cache.wrap('getUhiaCoverage', 30_000, () => this.svc.getUhiaCoverage());
  }

  @Get('gis')
  getGisEpidemiology() {
    return this.cache.wrap('getGisEpidemiology', 30_000, () => this.svc.getGisEpidemiology());
  }

  @Get('fraud')
  getFraudDetection() {
    return this.cache.wrap('getFraudDetection', 60_000, () => this.svc.getFraudDetection());
  }

  @Get('drug-intelligence')
  getDrugIntelligence() {
    return this.cache.wrap('getDrugIntelligence', 60_000, () => this.svc.getDrugIntelligence());
  }

  @Get('facility-capacity')
  getFacilityCapacity() {
    return this.cache.wrap('getFacilityCapacity', 15_000, () => this.svc.getFacilityCapacity());
  }

  @Get('quad-ministries')
  @Roles(Role.EXECUTIVE)
  getQuadMinistries() {
    return this.cache.wrap('getQuadMinistries', 30_000, () => this.svc.getQuadMinistries());
  }

  @Get('kpis')
  @Roles(Role.EXECUTIVE)
  getKpis() {
    return this.svc.getKpis();
  }

  @Get('strategic-forecast')
  @Roles(Role.EXECUTIVE)
  getStrategicForecast() {
    return this.cache.wrap('strategicForecast', 60_000, () => this.epi.computeStrategicForecast());
  }

  @Post('strategic-assistant')
  @Roles(Role.EXECUTIVE)
  askStrategicAssistant(@Body() dto: StrategicAssistantDto) {
    return this.epi.askStrategicAssistant(dto.prompt, dto.locale ?? 'ar', dto.focusGovernorate);
  }

  @Post('strategic-directive')
  @Roles(Role.EXECUTIVE)
  broadcastDirective(@Body() dto: StrategicDirectiveDto) {
    return this.epi.broadcastStrategicDirective(dto);
  }
}
