import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { Audit, AuthUser, CurrentUser, Roles } from '../common/decorators';
import { PrescriptionsService } from './prescriptions.service';
import { CreateRxDto, RejectDto, RxQueryDto } from './dto/prescriptions.dto';

@ApiTags('prescriptions')
@ApiBearerAuth()
@Audit('PRESCRIPTION')
@Controller('prescriptions')
export class PrescriptionsController {
  constructor(private svc: PrescriptionsService) {}
  @Post() @Roles(Role.DOCTOR) create(@CurrentUser() u: AuthUser, @Body() dto: CreateRxDto) {
    return this.svc.create(u.id, dto);
  }
  @Get() @Roles(Role.DOCTOR, Role.PHARMACIST) list(
    @CurrentUser() u: AuthUser,
    @Query() q: RxQueryDto,
  ) {
    return this.svc.list(u, q.status, q.patientId);
  }
  @Post(':id/sign') @Roles(Role.DOCTOR) sign(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() u: AuthUser,
  ) {
    return this.svc.sign(id, u);
  }
  @Post(':id/verify') @Roles(Role.PHARMACIST) verify(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() u: AuthUser,
  ) {
    return this.svc.verify(id, u);
  }
  @Post(':id/dispense') @Roles(Role.PHARMACIST) dispense(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() u: AuthUser,
  ) {
    return this.svc.dispense(id, u);
  }
  @Post(':id/reject') @Roles(Role.PHARMACIST) reject(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RejectDto,
    @CurrentUser() u: AuthUser,
  ) {
    return this.svc.reject(id, dto.reason, u);
  }
}
