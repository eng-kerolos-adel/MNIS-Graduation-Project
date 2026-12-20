import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { Audit, AuthUser, CurrentUser, Roles } from '../common/decorators';
import { BedsService } from './beds.service';
import { BloodBankService } from './blood-bank.service';
import { ComplianceService } from './compliance.service';
import { ErService } from './er.service';
import { OrService } from './or.service';
import { BloodBankQueryDto, CreateBloodUnitDto, UpdateBloodUnitDto } from './dto/blood-bank.dto';
import {
  AdmitDto,
  BedStatusDto,
  CreateBedDto,
  ErIntakeDto,
  ErStatusDto,
  UpdateBedDto,
} from './dto/hospital.dto';
import { CreateOrCaseDto, OrQueryDto, UpdateOrCaseDto } from './dto/or.dto';

/** Hospital operations. Every route works only on the caller's own hospital (facility scope). */

@ApiTags('hospital')
@ApiBearerAuth()
@Audit('HOSPITAL')
@Roles(Role.HOSPITAL_STAFF, Role.DOCTOR)
@Controller('hospital')
export class BedsErController {
  constructor(
    private readonly beds: BedsService,
    private readonly er: ErService,
  ) {}

  @Get('beds') listBeds(@CurrentUser() u: AuthUser) {
    return this.beds.list(u);
  }

  @Post('beds') @Roles(Role.HOSPITAL_STAFF) createBed(
    @Body() dto: CreateBedDto,
    @CurrentUser() u: AuthUser,
  ) {
    return this.beds.create(dto, u);
  }

  @Patch('beds/:id') @Roles(Role.HOSPITAL_STAFF) updateBed(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateBedDto,
    @CurrentUser() u: AuthUser,
  ) {
    return this.beds.update(id, dto, u);
  }

  @Patch('beds/:id/status') setBedStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: BedStatusDto,
    @CurrentUser() u: AuthUser,
  ) {
    return this.beds.setStatus(id, dto.status, u);
  }

  @Get('er') listEr(@CurrentUser() u: AuthUser) {
    return this.er.list(u);
  }

  @Post('er') intake(@Body() dto: ErIntakeDto, @CurrentUser() u: AuthUser) {
    return this.er.intake(dto, u);
  }

  @Patch('er/:id/status') setErStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ErStatusDto,
    @CurrentUser() u: AuthUser,
  ) {
    return this.er.setStatus(id, dto.status, u);
  }

  @Post('er/:id/admit') admit(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AdmitDto,
    @CurrentUser() u: AuthUser,
  ) {
    return this.er.admit(id, dto.bedId, u);
  }
}

@ApiTags('hospital-blood-bank')
@ApiBearerAuth()
@Audit('BLOOD_BANK')
@Roles(Role.HOSPITAL_STAFF, Role.DOCTOR)
@Controller('hospital/blood-bank')
export class BloodBankController {
  constructor(private readonly svc: BloodBankService) {}

  @Get() list(@Query() q: BloodBankQueryDto, @CurrentUser() u: AuthUser) {
    return this.svc.list(u, q);
  }

  @Get('summary') summary(@CurrentUser() u: AuthUser) {
    return this.svc.summary(u);
  }

  @Post() create(@Body() dto: CreateBloodUnitDto, @CurrentUser() u: AuthUser) {
    return this.svc.create(dto, u);
  }

  @Patch(':id') updateStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateBloodUnitDto,
    @CurrentUser() u: AuthUser,
  ) {
    return this.svc.updateStatus(id, dto, u);
  }
}

@ApiTags('hospital-or')
@ApiBearerAuth()
@Audit('OR_CASE')
@Roles(Role.HOSPITAL_STAFF, Role.DOCTOR)
@Controller('hospital/or-cases')
export class OrController {
  constructor(private readonly svc: OrService) {}

  @Get() list(@Query() q: OrQueryDto, @CurrentUser() u: AuthUser) {
    return this.svc.list(u, q.date);
  }

  @Post() create(@Body() dto: CreateOrCaseDto, @CurrentUser() u: AuthUser) {
    return this.svc.create(dto, u);
  }

  @Patch(':id') update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateOrCaseDto,
    @CurrentUser() u: AuthUser,
  ) {
    return this.svc.update(id, dto, u);
  }
}

@ApiTags('hospital-compliance')
@ApiBearerAuth()
@Audit('HOSPITAL_COMPLIANCE')
@Roles(Role.HOSPITAL_STAFF)
@Controller('hospital/compliance')
export class ComplianceController {
  constructor(private readonly svc: ComplianceService) {}

  @Get() metrics(@CurrentUser() u: AuthUser) {
    return this.svc.metrics(u);
  }
}
