import { Module } from '@nestjs/common';
import { InventoryModule } from '../inventory/inventory.module.js';
import { CostingService } from './costing.service.js';
import { FinanceController } from './finance.controller.js';
import { FinanceService } from './finance.service.js';
import { ProcurementController } from './procurement.controller.js';
import { PayablesService } from './payables.service.js';
import { ProcurementReportsController } from './procurement-reports.controller.js';
import { ProcurementReportsService } from './procurement-reports.service.js';
import { ReorderRulesService } from './reorder-rules.service.js';
import { ProcurementService } from './procurement.service.js';

@Module({
  // InventoryModule exports StockService: a goods receipt adds stock through Member 2's ledger.
  imports: [InventoryModule],
  controllers: [ProcurementController, ProcurementReportsController, FinanceController],
  providers: [CostingService, ProcurementService, FinanceService, PayablesService, ReorderRulesService, ProcurementReportsService],
  exports: [CostingService, ProcurementService, FinanceService],
})
export class ProcurementModule {}
