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
    summary: 'Create a referral',
    description:
      'Doctor refers a patient to a hospital, lab, or pharmacy. ' +
      'CRITICAL urgency + HOSPITAL target immediately opens an ErCase.',
  })
  create(@Body() dto: CreateReferralDto, @CurrentUser() user: AuthUser) {
    return this.referralsService.create(dto, user.id);
  }

  @Get()
  @Roles(Role.DOCTOR, Role.HOSPITAL_STAFF, Role.LAB_TECH, Role.PHARMACIST)
  @ApiOperation({
    summary: 'List referrals',
  })
  list(@CurrentUser() user: AuthUser) {
    return this.referralsService.list(user.role, user.id);
  }

  @Patch(':id/status')
  @Roles(Role.HOSPITAL_STAFF, Role.LAB_TECH, Role.PHARMACIST, Role.DOCTOR)
  @ApiOperation({
    summary: 'Act on a referral',
  })
  @ApiParam({ name: 'id', description: 'Referral UUID' })
  act(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ActOnReferralDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.referralsService.act(id, dto, user.id, user.role);
  }

  @Delete(':id')
  @Roles(Role.DOCTOR)
  @ApiOperation({
    summary: 'Cancel a referral',
  })
  @ApiParam({ name: 'id', description: 'Referral UUID' })
  cancel(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.referralsService.cancel(id, user);
  }
}
