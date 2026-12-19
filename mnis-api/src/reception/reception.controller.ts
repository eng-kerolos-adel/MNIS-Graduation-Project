import { Controller, Get, Body, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { Audit, CurrentUser, AuthUser, Roles } from '../common/decorators';
import { CreatePatientDto } from '../patients/patients.service';
import { ReceptionService } from './reception.service';
import {
  UpdateCitizenPhoneDto,
  UpdateCitizenAddressDto,
  UpdateCitizenPhotoDto,
  RequestCitizenDeletionDto,
  SendCitizenPushDto,
} from './dto/reception.dto';

@ApiTags('reception')
@ApiBearerAuth()
@Audit('CITIZEN_ACCOUNT')
@Roles(Role.RECEPTIONIST)
@Controller('reception/citizens')
export class ReceptionController {
  constructor(private svc: ReceptionService) {}

  @Get('deletion-requests')
  @Roles(Role.RECEPTIONIST, Role.EXECUTIVE)
  listDeletionRequests() {
    return this.svc.listPendingDeletionRequests();
  }

  @Post()
  @Roles(Role.RECEPTIONIST)
  open(@Body() dto: CreatePatientDto, @CurrentUser() u: AuthUser) {
    return this.svc.openAccount(dto, u?.id);
  }

  @Post(':patientId/reset-password')
  @Roles(Role.RECEPTIONIST)
  reset(@Param('patientId', ParseUUIDPipe) id: string) {
    return this.svc.resetCitizenPassword(id);
  }

  @Patch(':patientId/phone')
  @Roles(Role.RECEPTIONIST)
  updatePhone(@Param('patientId', ParseUUIDPipe) id: string, @Body() dto: UpdateCitizenPhoneDto) {
    return this.svc.updateCitizenPhone(id, dto.phone);
  }

  @Patch(':patientId/address')
  @Roles(Role.RECEPTIONIST)
  updateAddress(
    @Param('patientId', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCitizenAddressDto,
  ) {
    return this.svc.updateCitizenAddress(id, dto);
  }

  @Patch(':patientId/photo')
  @Roles(Role.RECEPTIONIST)
  updatePhoto(@Param('patientId', ParseUUIDPipe) id: string, @Body() dto: UpdateCitizenPhotoDto) {
    return this.svc.updateCitizenPhoto(id, dto.photoUrl);
  }

  @Post(':patientId/deletion-request')
  @Roles(Role.RECEPTIONIST)
  requestDeletion(
    @Param('patientId', ParseUUIDPipe) id: string,
    @Body() dto: RequestCitizenDeletionDto,
    @CurrentUser() u: AuthUser,
  ) {
    return this.svc.requestCitizenDeletion(id, dto.reason, u);
  }

  @Post(':patientId/deletion-reject')
  @Roles(Role.RECEPTIONIST, Role.EXECUTIVE)
  rejectDeletion(@Param('patientId', ParseUUIDPipe) id: string) {
    return this.svc.rejectCitizenDeletion(id);
  }

  @Post(':patientId/deletion-approve')
  @Roles(Role.EXECUTIVE)
  approveDeletion(@Param('patientId', ParseUUIDPipe) id: string) {
    return this.svc.approveCitizenDeletion(id);
  }

  @Post(':patientId/notify')
  @Roles(Role.RECEPTIONIST)
  notifyCitizen(@Param('patientId', ParseUUIDPipe) id: string, @Body() dto: SendCitizenPushDto) {
    return this.svc.sendCitizenPush(id, dto);
  }
}
