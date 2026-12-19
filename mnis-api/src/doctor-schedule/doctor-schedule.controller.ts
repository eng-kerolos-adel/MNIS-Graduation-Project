import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiQuery, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { Audit, AuthUser, CurrentUser, Roles } from '../common/decorators';
import { DoctorScheduleService } from './doctor-schedule.service';
import { CreateScheduleDto, CreateAddressChangeDto } from './dto/doctor-schedule.dto';

// ─────────────────────────────────────────────────────────────────────────────
//  Controller
// ─────────────────────────────────────────────────────────────────────────────

@ApiTags('schedule')
@ApiBearerAuth()
@Controller('schedule')
export class DoctorScheduleController {
  constructor(private readonly svc: DoctorScheduleService) {}

  // ── Doctor & Lab listing ───────────────────────────────────────────────────

  /**
   * GET /schedule/doctors
   * Lists all active doctors — used by the booking UI in the receptionist and
   * patient-facing apps to populate the "choose a doctor" step.
   */
  @Audit('SCHEDULE')
  @Roles(Role.RECEPTIONIST, Role.DOCTOR, Role.LAB_TECH, Role.PATIENT)
  @Get('doctors')
  listDoctors(
    @Query('lat') lat?: string,
    @Query('lng') lng?: string,
    @Query('governorate') governorate?: string,
    @Query('strictGeo') strictGeo?: string,
    @Query('radiusKm') radiusKm?: string,
  ) {
    return this.svc.listDoctors({ lat, lng, governorate, strictGeo, radiusKm });
  }

  /**
   * GET /schedule/labs
   * Lists all registered laboratories across Egypt for citizen lab appointment booking.
   */
  @Audit('SCHEDULE')
  @Roles(Role.RECEPTIONIST, Role.DOCTOR, Role.LAB_TECH, Role.PATIENT)
  @Get('labs')
  listLabs(
    @Query('lat') lat?: string,
    @Query('lng') lng?: string,
    @Query('governorate') governorate?: string,
    @Query('strictGeo') strictGeo?: string,
    @Query('radiusKm') radiusKm?: string,
  ) {
    return this.svc.listLabs({ lat, lng, governorate, strictGeo, radiusKm });
  }

  @Audit('SCHEDULE')
  @Roles(Role.PATIENT, Role.DOCTOR, Role.RECEPTIONIST, Role.ADMIN)
  @Get('resolve-location')
  resolveLocation(@Query('lat') lat: string, @Query('lng') lng: string) {
    return this.svc.resolveLocation(Number(lat), Number(lng));
  }

  @Audit('SCHEDULE')
  @Roles(Role.DOCTOR)
  @Post('address-change-requests')
  requestAddressChange(@Body() dto: CreateAddressChangeDto, @CurrentUser() user: AuthUser) {
    return this.svc.createAddressChangeRequest(user.id, dto);
  }

  @Audit('SCHEDULE')
  @Roles(Role.DOCTOR)
  @Get('address-change-requests/my')
  myAddressChangeRequests(@CurrentUser() user: AuthUser) {
    return this.svc.listMyAddressChangeRequests(user.id);
  }

  /**
   * GET /schedule/hospitals
   * Lists all registered hospitals across Egypt for inter-facility referrals and bed coordination.
   */
  @Audit('SCHEDULE')
  @Roles(Role.RECEPTIONIST, Role.DOCTOR, Role.LAB_TECH, Role.HOSPITAL_STAFF, Role.PATIENT)
  @Get('hospitals')
  listHospitals() {
    return this.svc.listHospitals();
  }

  // ── Available slots ────────────────────────────────────────────────────────

  /**
   * GET /schedule/doctors/:doctorId/slots?date=YYYY-MM-DD
   * Returns the free appointment slots for a specific doctor on a calendar date.
   * Used by reception and patients during the booking flow.
   */
  @Audit('SCHEDULE')
  @Roles(Role.RECEPTIONIST, Role.PATIENT, Role.DOCTOR, Role.LAB_TECH)
  @ApiQuery({ name: 'date', description: 'Calendar date (YYYY-MM-DD)', required: true })
  @Get('doctors/:doctorId/slots')
  getAvailableSlots(
    @Param('doctorId', ParseUUIDPipe) doctorId: string,
    @Query('date') date: string,
  ) {
    if (!date) throw new BadRequestException('Query parameter "date" is required');
    return this.svc.getAvailableSlots(doctorId, date);
  }

  // ── Doctor's own schedule ──────────────────────────────────────────────────

  /**
   * GET /schedule/my
   * Returns the authenticated doctor's weekly schedule template.
   */
  @Audit('SCHEDULE')
  @Roles(Role.DOCTOR)
  @Get('my')
  getMySchedule(@CurrentUser() user: AuthUser) {
    return this.svc.getMySchedule(user.id, user.role);
  }

  /**
   * POST /schedule/my
   * Adds or updates a weekly recurring slot.
   * Uniqueness key: (doctorId, dayOfWeek, startTime).  If the slot already
   * exists it is updated in-place (endTime and slotMinutes are refreshed).
   */
  @Audit('SCHEDULE')
  @Roles(Role.DOCTOR)
  @Post('my')
  upsertSlot(@Body() dto: CreateScheduleDto, @CurrentUser() user: AuthUser) {
    return this.svc.upsertSlot(dto, user.id);
  }

  /**
   * DELETE /schedule/my/:id
   * Removes one of the authenticated doctor's schedule rows.
   * Returns 403 if the row belongs to a different doctor.
   */
  @Audit('SCHEDULE')
  @Roles(Role.DOCTOR)
  @Delete('my/:id')
  deleteSlot(@Param('id', ParseUUIDPipe) scheduleId: string, @CurrentUser() user: AuthUser) {
    return this.svc.deleteSlot(scheduleId, user.id);
  }
}
