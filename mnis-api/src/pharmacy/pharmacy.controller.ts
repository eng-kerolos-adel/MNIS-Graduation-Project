import { Controller, Get, Post, Patch, Param, ParseUUIDPipe, Body, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Role, ClaimStatus } from '@prisma/client';
import { Audit, CurrentUser, AuthUser, Roles } from '../common/decorators';
import { PharmacyService } from './pharmacy.service';
import {
  CreateClaimDto,
  DispenseAllowanceDto,
  RunSettlementDto,
  CreateDrugDto,
  UpdateDrugDto,
} from './dto/pharmacy.dto';

// --- Controller ---
@ApiTags('pharmacy')
@ApiBearerAuth()
@Audit('PHARMACY')
@Controller('pharmacy')
export class PharmacyController {
  constructor(private svc: PharmacyService) {}

  // Claims
  @Post('claims')
  @Roles(Role.PHARMACIST)
  createClaim(@Body() dto: CreateClaimDto, @CurrentUser() user: AuthUser) {
    return this.svc.createClaim(dto, user.id);
  }

  @Get('claims')
  @Roles(Role.PHARMACIST)
  listClaims(
    @Query('status') status?: ClaimStatus,
    @Query('month') month?: string,
    @Query('year') year?: string,
  ) {
    return this.svc.listClaims(
      status,
      month ? parseInt(month) : undefined,
      year ? parseInt(year) : undefined,
    );
  }

  @Patch('claims/:id/submit')
  @Roles(Role.PHARMACIST)
  submitClaim(@Param('id', ParseUUIDPipe) id: string) {
    return this.svc.submitClaim(id);
  }

  // Settlements
  @Get('settlements')
  @Roles(Role.PHARMACIST)
  listSettlements() {
    return this.svc.listSettlements();
  }

  @Post('settlements/run')
  @Roles(Role.PHARMACIST)
  runSettlement(@Body() dto: RunSettlementDto, @CurrentUser() user: AuthUser) {
    return this.svc.runSettlement(dto, user.id);
  }

  // Allowances
  @Get('allowances/patient/:patientId')
  @Roles(Role.PHARMACIST, Role.DOCTOR)
  getAllowances(@Param('patientId', ParseUUIDPipe) patientId: string) {
    return this.svc.getAllowances(patientId);
  }

  @Post('allowances/dispense')
  @Roles(Role.PHARMACIST)
  dispenseAllowance(@Body() dto: DispenseAllowanceDto) {
    return this.svc.dispenseAllowance(dto);
  }

  // Inventory
  @Get('inventory')
  @Roles(Role.PHARMACIST)
  getInventory() {
    return this.svc.getInventory();
  }

  @Post('inventory')
  @Roles(Role.PHARMACIST)
  createDrug(@Body() dto: CreateDrugDto) {
    return this.svc.createDrug(dto);
  }

  @Patch('inventory/:id')
  @Roles(Role.PHARMACIST)
  updateDrug(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateDrugDto) {
    return this.svc.updateDrug(id, dto);
  }
}
