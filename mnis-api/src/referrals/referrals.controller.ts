import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { Audit, AuthUser, CurrentUser, Roles } from '../common/decorators';
import { ReferralsService } from './referrals.service';
import { CreateReferralDto, ActOnReferralDto } from './dto/referrals.dto';

@ApiTags('Referrals')
@ApiBearerAuth()
@Audit('referral')
@Controller('referrals')
export class ReferralsController {
  constructor(private readonly referralsService: ReferralsService) {}

  @Post()
  @Roles(Role.DOCTOR)
  @ApiOperation({
    summary: 'Create a referral to a specific facility',
    description:
      'The doctor picks the receiving hospital (and department), lab or pharmacy and confirms the ' +
      'patient agreed to share their file. CRITICAL + HOSPITAL immediately opens an ER case.',
  })
  create(@Body() dto: CreateReferralDto, @CurrentUser() user: AuthUser) {
    return this.referralsService.create(dto, user);
  }

  @Get()
  @Roles(Role.DOCTOR, Role.HOSPITAL_STAFF, Role.LAB_TECH, Role.PHARMACIST)
  @ApiOperation({ summary: 'List referrals (sent by me, or received by my facility)' })
  list(@CurrentUser() user: AuthUser) {
    return this.referralsService.list(user);
  }

  /** Citizen: my referrals with their status, place and result. */
  @Get('mine')
  @Roles(Role.PATIENT)
  mine(@CurrentUser() user: AuthUser) {
    return this.referralsService.listForPatient(user);
  }

  /** Citizen withdraws consent before the referral is carried out; it gets cancelled. */
  @Post(':id/withdraw-consent')
  @Roles(Role.PATIENT)
  @ApiParam({ name: 'id', description: 'Referral UUID' })
  withdrawConsent(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.referralsService.withdrawConsent(id, user);
  }

  /** The patient's file for the receiving facility — only while open and consented. */
  @Audit('referral-patient-file')
  @Get(':id/patient-file')
  @Roles(Role.HOSPITAL_STAFF, Role.LAB_TECH, Role.PHARMACIST, Role.DOCTOR)
  @ApiParam({ name: 'id', description: 'Referral UUID' })
  patientFile(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.referralsService.patientFile(id, user);
  }

  @Patch(':id/status')
  @Roles(Role.HOSPITAL_STAFF, Role.LAB_TECH, Role.PHARMACIST)
  @ApiOperation({
    summary: 'Move a referral along: accept, reject, start, or complete with a result',
  })
  @ApiParam({ name: 'id', description: 'Referral UUID' })
  act(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ActOnReferralDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.referralsService.act(id, dto, user);
  }

  @Delete(':id')
  @Roles(Role.DOCTOR)
  @ApiOperation({ summary: 'Cancel a referral that is not being carried out yet' })
  @ApiParam({ name: 'id', description: 'Referral UUID' })
  cancel(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.referralsService.cancel(id, user);
  }
}
