import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { Audit, AuthUser, CurrentUser, Roles } from '../common/decorators';
import { LabAnalyticsService } from './lab-analytics.service';
import { QcService } from './qc.service';
import { RadiologyService } from './radiology.service';
import { ReagentsService } from './reagents.service';
import {
  CreateCalibrationDto,
  CreateInstrumentDto,
  CreateReagentDto,
  RadiologyQueryDto,
  UpdateInstrumentDto,
  UpdateReagentDto,
  UploadRadiologyDto,
} from './dto/lab-equipment.dto';

/** A lab's own reagents, analysers, imaging and statistics (facility scope on every route). */

@ApiTags('lab-reagents')
@ApiBearerAuth()
@Audit('LAB_REAGENT')
@Roles(Role.LAB_TECH)
@Controller('lab/reagents')
export class ReagentsController {
  constructor(private readonly svc: ReagentsService) {}

  @Get() list(@CurrentUser() u: AuthUser) {
    return this.svc.list(u);
  }

  @Get('alerts') alerts(@CurrentUser() u: AuthUser) {
    return this.svc.lowStock(u);
  }

  @Post() create(@Body() dto: CreateReagentDto, @CurrentUser() u: AuthUser) {
    return this.svc.create(dto, u);
  }

  @Patch(':id') update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateReagentDto,
    @CurrentUser() u: AuthUser,
  ) {
    return this.svc.update(id, dto, u);
  }

  @Delete(':id') remove(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() u: AuthUser) {
    return this.svc.remove(id, u);
  }
}

@ApiTags('lab-qc')
@ApiBearerAuth()
@Audit('LAB_QC')
@Roles(Role.LAB_TECH)
@Controller('lab/instruments')
export class QcController {
  constructor(private readonly svc: QcService) {}

  @Get() list(@CurrentUser() u: AuthUser) {
    return this.svc.list(u);
  }

  @Post() create(@Body() dto: CreateInstrumentDto, @CurrentUser() u: AuthUser) {
    return this.svc.create(dto, u);
  }

  @Patch(':id') update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateInstrumentDto,
    @CurrentUser() u: AuthUser,
  ) {
    return this.svc.update(id, dto, u);
  }

  @Get(':id/calibrations') calibrations(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() u: AuthUser,
  ) {
    return this.svc.calibrations(id, u);
  }

  @Post(':id/calibrations') addCalibration(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateCalibrationDto,
    @CurrentUser() u: AuthUser,
  ) {
    return this.svc.addCalibration(id, dto, u);
  }
}

@ApiTags('lab-radiology')
@ApiBearerAuth()
@Audit('LAB_RADIOLOGY')
@Roles(Role.LAB_TECH, Role.DOCTOR)
@Controller('lab/radiology')
export class RadiologyController {
  constructor(private readonly svc: RadiologyService) {}

  @Get() list(@Query() q: RadiologyQueryDto, @CurrentUser() u: AuthUser) {
    return this.svc.listForPatient(q.patientId, u);
  }

  @Post() @Roles(Role.LAB_TECH) upload(
    @Body() dto: UploadRadiologyDto,
    @CurrentUser() u: AuthUser,
  ) {
    return this.svc.upload(dto, u);
  }

  @Get(':id') getOne(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() u: AuthUser) {
    return this.svc.getOne(id, u);
  }

  @Delete(':id') @Roles(Role.LAB_TECH) remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() u: AuthUser,
  ) {
    return this.svc.remove(id, u);
  }
}

@ApiTags('lab-analytics')
@ApiBearerAuth()
@Audit('LAB_ANALYTICS')
@Roles(Role.LAB_TECH)
@Controller('lab/analytics')
export class LabAnalyticsController {
  constructor(private readonly svc: LabAnalyticsService) {}

  @Get() monthly(@CurrentUser() u: AuthUser) {
    return this.svc.monthly(u);
  }
}
