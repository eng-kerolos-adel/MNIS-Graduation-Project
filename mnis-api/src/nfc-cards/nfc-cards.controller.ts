import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Role } from '@prisma/client';
import type { Request } from 'express';
import { Audit, AuthUser, CurrentUser, Public, Roles } from '../common/decorators';
import { NfcCardsService } from './nfc-cards.service';
import {
  PrintCardDto,
  RevokeCardDto,
  VerifyCardDto,
  PrepareHardwareCardDto,
  ConfirmHardwareCardDto,
  CardUidDto,
  ScanHardwareCardDto,
} from './dto/nfc-cards.dto';

// --- Controller ---
@ApiTags('nfc-cards')
@ApiBearerAuth()
@Audit('NFC_CARD')
@Controller('nfc-cards')
export class NfcCardsController {
  constructor(private svc: NfcCardsService) {}

  @Post('print')
  @Roles(Role.RECEPTIONIST, Role.DOCTOR)
  printCard(@Body() dto: PrintCardDto, @CurrentUser() user: AuthUser) {
    return this.svc.print(dto.patientId, user.id);
  }

  @Post('hardware/prepare')
  @Roles(Role.RECEPTIONIST, Role.DOCTOR, Role.ADMIN)
  prepareHardwareCard(@Body() dto: PrepareHardwareCardDto, @CurrentUser() user: AuthUser) {
    return this.svc.prepareHardwareCard(dto, user.id);
  }

  @Post('hardware/confirm')
  @Roles(Role.RECEPTIONIST, Role.DOCTOR, Role.ADMIN)
  confirmHardwareCard(@Body() dto: ConfirmHardwareCardDto, @CurrentUser() user: AuthUser) {
    return this.svc.confirmHardwareCard(dto, user.id);
  }

  @Post('hardware/read-key')
  @Roles(
    Role.DOCTOR,
    Role.PHARMACIST,
    Role.LAB_TECH,
    Role.HOSPITAL_STAFF,
    Role.RECEPTIONIST,
    Role.ADMIN,
  )
  getReadKey(@Body() dto: CardUidDto) {
    return this.svc.getReadKeyForUid(dto.uid);
  }

  @Public()
  @Throttle({ default: { limit: 15, ttl: 60_000 } })
  @Post('verify-key')
  getEmergencyReadKey(@Body() dto: CardUidDto) {
    return this.svc.getReadKeyForUid(dto.uid);
  }

  @Post('hardware/unlock-key')
  @Roles(Role.RECEPTIONIST, Role.ADMIN)
  getUnlockKey(@Body() dto: CardUidDto) {
    return this.svc.getUnlockKeyForUid(dto.uid);
  }

  @Post('scan')
  @Roles(
    Role.DOCTOR,
    Role.PHARMACIST,
    Role.LAB_TECH,
    Role.HOSPITAL_STAFF,
    Role.RECEPTIONIST,
    Role.ADMIN,
  )
  scanHardwareCard(
    @Body() dto: ScanHardwareCardDto,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
  ) {
    return this.svc.scanHardwareCard(dto, user, req.ip);
  }

  @Patch(':id/revoke')
  @Roles(Role.RECEPTIONIST, Role.DOCTOR)
  revokeCard(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RevokeCardDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.svc.revoke(id, dto.revokeReason, user.id);
  }

  @Post('replace')
  @Roles(Role.RECEPTIONIST, Role.DOCTOR)
  replaceCard(@Body() dto: PrintCardDto, @CurrentUser() user: AuthUser) {
    return this.svc.requestReplacement(dto.patientId, user.id);
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('verify')
  verifyCard(@Body() dto: VerifyCardDto, @Req() req: Request) {
    return this.svc.verify(dto.token, req.ip, dto.uid);
  }

  @Get('patient/:patientId')
  @Roles(Role.RECEPTIONIST, Role.DOCTOR)
  listCards(@Param('patientId', ParseUUIDPipe) patientId: string) {
    return this.svc.listCards(patientId);
  }
}
