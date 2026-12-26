import { Module } from '@nestjs/common';
import { InventoryModule } from '../inventory/inventory.module.js';
import { CostingService } from './costing.service.js';
import { FinanceController } from './finance.controller.js';
import { FinanceService } from './finance.service.js';
import { ProcurementController } from './procurement.controller.js';
import { ProcurementService } from './procurement.service.js';

@Module({
  // InventoryModule exports StockService: a goods receipt adds stock through Member 2's ledger.
  imports: [InventoryModule],
  controllers: [ProcurementController, FinanceController],
  providers: [CostingService, ProcurementService, FinanceService],
  exports: [CostingService, ProcurementService, FinanceService],
})
export class ProcurementModule {}
