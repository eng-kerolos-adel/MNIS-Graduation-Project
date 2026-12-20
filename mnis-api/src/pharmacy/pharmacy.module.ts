import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { AllowancesService } from './allowances.service';
import { ClaimsService } from './claims.service';
import { InventoryService } from './inventory.service';
import { PharmacyController } from './pharmacy.controller';
import { StockService } from './stock.service';

/** Pharmacy back office: stock, insurance claims and settlements, chronic quotas. */
@Module({
  imports: [PrismaModule, NotificationsModule],
  controllers: [PharmacyController],
  providers: [InventoryService, ClaimsService, AllowancesService, StockService],
  // Dispensing a prescription (prescriptions module) takes units from stock and files the claim.
  exports: [StockService],
})
export class PharmacyModule {}
