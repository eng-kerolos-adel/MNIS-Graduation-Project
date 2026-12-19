import { Body, Controller, Get, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { Audit, AuthUser, CurrentUser, Roles } from '../common/decorators';
import { AppointmentsService } from './appointments.service';
import { ConfirmDto, DecideDto, RedeemDto } from './dto/appointments.dto';

@ApiTags('appointments')
@ApiBearerAuth()
@Controller()
export class AppointmentsController {
  constructor(private svc: AppointmentsService) {}

  @Audit('APPOINTMENT')
  @Roles(Role.RECEPTIONIST, Role.DOCTOR, Role.LAB_TECH)
  @Get('appointments')
  list(@CurrentUser() u: AuthUser) {
    return this.svc.listAppointments(u);
  }
  @Audit('APPOINTMENT')
  @Roles(Role.RECEPTIONIST, Role.DOCTOR, Role.LAB_TECH)
  @Post('appointments/:id/confirm')
  confirm(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ConfirmDto,
    @CurrentUser() u: AuthUser,
  ) {
    return this.svc.confirm(id, dto, u);
  }
  @Audit('APPOINTMENT')
  @Roles(Role.RECEPTIONIST, Role.DOCTOR)
  @Post('appointments/:id/check-in')
  checkIn(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() u: AuthUser) {
    return this.svc.checkIn(id, u);
  }
  @Audit('APPOINTMENT')
  @Roles(Role.RECEPTIONIST, Role.DOCTOR, Role.LAB_TECH)
  @Post('appointments/:id/reject')
  reject(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DecideDto,
    @CurrentUser() u: AuthUser,
  ) {
    return this.svc.rejectAppointment(id, dto, u);
  }
  @Roles(Role.RECEPTIONIST, Role.PATIENT, Role.DOCTOR, Role.HOSPITAL_STAFF)
  @Get('doctors')
  doctors() {
    return this.svc.doctors();
  }

  @Audit('RENEWAL')
  @Roles(Role.DOCTOR)
  @Get('renewals')
  renewals(@CurrentUser() u: AuthUser) {
    return this.svc.listRenewals(u);
  }
  @Audit('RENEWAL')
  @Roles(Role.DOCTOR)
  @Post('renewals/:id/approve')
  approve(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() u: AuthUser) {
    return this.svc.approveRenewal(id, u);
  }
  @Audit('RENEWAL')
  @Roles(Role.DOCTOR)
  @Post('renewals/:id/reject')
  rejectRenewal(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DecideDto,
    @CurrentUser() u: AuthUser,
  ) {
    return this.svc.rejectRenewal(id, dto, u);
  }

  /** Brute-force guard: 10 attempts / minute per client on a 50-bit, single-use, 10-minute code. */
  @Audit('SHARED_RECORD')
  @Roles(Role.DOCTOR)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('shares/redeem')
  redeem(@Body() dto: RedeemDto, @CurrentUser() u: AuthUser) {
    return this.svc.redeem(dto.code, u);
  }
}
