import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { Audit, AuthUser, CurrentUser, Roles } from '../common/decorators';
import { PrescriptionsService } from './prescriptions.service';
import { ChangePharmacyDto, CreateRxDto, RejectDto, RxQueryDto } from './dto/prescriptions.dto';
import { DispenseDto } from '../pharmacy/dto/pharmacy.dto';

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
  /** Stock lines of the caller's pharmacy that match each item (to choose from when dispensing). */
  @Get(':id/stock-options') @Roles(Role.PHARMACIST) stockOptions(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() u: AuthUser,
  ) {
    return this.svc.stockOptions(id, u);
  }
  @Post(':id/dispense') @Roles(Role.PHARMACIST) dispense(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DispenseDto,
    @CurrentUser() u: AuthUser,
  ) {
    return this.svc.dispense(id, dto, u);
  }
  /** Citizen picks a different pharmacy for their prescription (before it is dispensed). */
  @Patch(':id/pharmacy') @Roles(Role.PATIENT) changePharmacy(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ChangePharmacyDto,
    @CurrentUser() u: AuthUser,
  ) {
    return this.svc.changePharmacy(id, dto.pharmacyId, u);
  }
  @Post(':id/reject') @Roles(Role.PHARMACIST) reject(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RejectDto,
    @CurrentUser() u: AuthUser,
  ) {
    return this.svc.reject(id, dto.reason, u);
  }
}
