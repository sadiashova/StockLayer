import { Module } from '@nestjs/common';
import { ProductsController } from './products/products.controller.js';
import { ProductsService } from './products/products.service.js';
import { WarehousesController } from './warehouses/warehouses.controller.js';
import { WarehousesService } from './warehouses/warehouses.service.js';
import { PlatformModule } from '../platform/platform.module.js';
import { AdjustmentsService } from './adjustments/adjustments.service.js';
import { StockController } from './stock/stock.controller.js';
import { StockService } from './stock/stock.service.js';
import { TransfersController } from './transfers/transfers.controller.js';
import { TransfersService } from './transfers/transfers.service.js';
import { SalesController } from './sales/sales.controller.js';
import { SalesService } from './sales/sales.service.js';
import { ReturnsController } from './returns/returns.controller.js';
import { ReturnsService } from './returns/returns.service.js';
import { ReconciliationController } from './reconciliation/reconciliation.controller.js';
import { ReconciliationService } from './reconciliation/reconciliation.service.js';
import { InventoryReportsController } from './reports/inventory-reports.controller.js';
import { InventoryReportsService } from './reports/inventory-reports.service.js';

@Module({
  imports: [PlatformModule], // approvals for large adjustments
  // TenantPrismaService, AuditService and PlanLimitService come from the global CoreModule.
  providers: [
    ProductsService,
    WarehousesService,
    StockService,
    AdjustmentsService,
    TransfersService,
    SalesService,
    ReturnsService,
    ReconciliationService,
    InventoryReportsService,
  ],
  controllers: [
    ProductsController,
    WarehousesController,
    StockController,
    TransfersController,
    SalesController,
    ReturnsController,
    ReconciliationController,
    InventoryReportsController,
  ],
  exports: [StockService],
})
export class InventoryModule {}
