import { Controller, Get, Patch, Post, Delete, Param, ParseUUIDPipe, Body } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { Audit, CurrentUser, AuthUser, Roles } from '../common/decorators';
import { MeService } from './me.service';
import {
  CreateAppointmentDto,
  CreateRenewalDto,
  UploadDocumentDto,
  UpdateMyProfileDto,
  UpdateMedicationReminderDto,
} from './dto/me.dto';

// --- Controller ---
@ApiTags('me')
@ApiBearerAuth()
@Audit('ME_CITIZEN')
@Roles(Role.PATIENT)
@Controller('me')
export class MeController {
  constructor(private svc: MeService) {}

  @Get('profile')
  getProfile(@CurrentUser() user: AuthUser) {
    return this.svc.getProfile(user.id);
  }

  @Patch('profile')
  updateProfile(@Body() dto: UpdateMyProfileDto, @CurrentUser() user: AuthUser) {
    return this.svc.updateProfile(user.id, dto);
  }

  @Get('prescriptions')
  getPrescriptions(@CurrentUser() user: AuthUser) {
    return this.svc.getPrescriptions(user.id);
  }

  @Get('lab-results')
  getLabResults(@CurrentUser() user: AuthUser) {
    return this.svc.getLabResults(user.id);
  }

  @Get('visits')
  getVisits(@CurrentUser() user: AuthUser) {
    return this.svc.getVisits(user.id);
  }

  @Get('appointments')
  getAppointments(@CurrentUser() user: AuthUser) {
    return this.svc.getAppointments(user.id);
  }

  @Post('appointments')
  requestAppointment(@Body() dto: CreateAppointmentDto, @CurrentUser() user: AuthUser) {
    return this.svc.requestAppointment(user.id, dto);
  }

  @Delete('appointments/:id')
  cancelAppointment(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.svc.cancelAppointment(user.id, id);
  }

  @Get('renewals')
  getRenewals(@CurrentUser() user: AuthUser) {
    return this.svc.getRenewals(user.id);
  }

  @Post('renewals')
  requestRenewal(@Body() dto: CreateRenewalDto, @CurrentUser() user: AuthUser) {
    return this.svc.requestRenewal(user.id, dto);
  }

  @Post('share-token')
  generateShareToken(@CurrentUser() user: AuthUser) {
    return this.svc.generateShareToken(user.id);
  }

  @Get('documents')
  getDocuments(@CurrentUser() user: AuthUser) {
    return this.svc.getDocuments(user.id);
  }

  @Get('documents/:id')
  getDocumentFile(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.svc.getDocumentFile(user.id, id);
  }

  @Post('documents')
  uploadDocument(@Body() dto: UploadDocumentDto, @CurrentUser() user: AuthUser) {
    return this.svc.uploadDocument(user.id, dto);
  }

  @Get('card')
  getActiveCard(@CurrentUser() user: AuthUser) {
    return this.svc.getActiveCard(user.id);
  }

  @Get('summary-hub')
  getSummaryHub(@CurrentUser() user: AuthUser) {
    return this.svc.getSummaryHub(user.id);
  }

  @Get('medication-reminders')
  getMedicationReminders(@CurrentUser() user: AuthUser) {
    return this.svc.getMedicationReminders(user.id);
  }

  @Patch('medication-reminders/:id')
  updateMedicationReminder(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateMedicationReminderDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.svc.updateMedicationReminder(user.id, id, dto);
  }

  @Post('medication-reminders/:id/taken')
  markDoseTaken(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.svc.markDoseTaken(user.id, id);
  }
}
