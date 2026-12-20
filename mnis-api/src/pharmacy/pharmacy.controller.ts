import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { Audit, AuthUser, CurrentUser, Roles } from '../common/decorators';
import { AllowancesService } from './allowances.service';
import { ClaimsService } from './claims.service';
import { InventoryService } from './inventory.service';
import {
  ClaimsQueryDto,
  CreateClaimDto,
  CreateDrugDto,
  DispenseAllowanceDto,
  RunSettlementDto,
  UpdateDrugDto,
} from './dto/pharmacy.dto';

/** Pharmacy back office. Stock, claims and settlements are always the caller's own pharmacy's. */
@ApiTags('pharmacy')
@ApiBearerAuth()
@Audit('PHARMACY')
@Roles(Role.PHARMACIST)
@Controller('pharmacy')
export class PharmacyController {
  constructor(
    private readonly inventory: InventoryService,
    private readonly claims: ClaimsService,
    private readonly allowances: AllowancesService,
  ) {}

  // ---------- Inventory ----------
  @Get('inventory') listInventory(@CurrentUser() u: AuthUser) {
    return this.inventory.list(u);
  }

  @Post('inventory') createDrug(@Body() dto: CreateDrugDto, @CurrentUser() u: AuthUser) {
    return this.inventory.create(dto, u);
  }

  @Patch('inventory/:id') updateDrug(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateDrugDto,
    @CurrentUser() u: AuthUser,
  ) {
    return this.inventory.update(id, dto, u);
  }

  // ---------- Claims ----------
  @Post('claims') createClaim(@Body() dto: CreateClaimDto, @CurrentUser() u: AuthUser) {
    return this.claims.create(dto, u);
  }

  @Get('claims') listClaims(@Query() q: ClaimsQueryDto, @CurrentUser() u: AuthUser) {
    return this.claims.list(u, q);
  }

  @Patch('claims/:id/submit') submitClaim(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() u: AuthUser,
  ) {
    return this.claims.submit(id, u);
  }

  // ---------- Settlements ----------
  @Get('settlements') listSettlements(@CurrentUser() u: AuthUser) {
    return this.claims.listSettlements(u);
  }

  @Post('settlements/run') runSettlement(
    @Body() dto: RunSettlementDto,
    @CurrentUser() u: AuthUser,
  ) {
    return this.claims.runSettlement(dto, u);
  }

  // ---------- Chronic allowances ----------
  @Get('allowances/patient/:patientId') @Roles(Role.PHARMACIST, Role.DOCTOR) allowancesFor(
    @Param('patientId', ParseUUIDPipe) patientId: string,
  ) {
    return this.allowances.forPatient(patientId);
  }

  @Post('allowances/dispense') dispenseAllowance(
    @Body() dto: DispenseAllowanceDto,
    @CurrentUser() u: AuthUser,
  ) {
    return this.allowances.dispense(dto, u);
  }
}
