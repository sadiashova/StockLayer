import { Module } from '@nestjs/common';
import { TenantPrismaService } from '../../core/tenancy/tenant-prisma.service.js';
import { ProductsController } from './products/products.controller.js';
import { ProductsService } from './products/products.service.js';
import { WarehousesController } from './warehouses/warehouses.controller.js';
import { WarehousesService } from './warehouses/warehouses.service.js';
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

@Module({
  providers: [
    TenantPrismaService,
    ProductsService,
    WarehousesService,
    StockService,
    TransfersService,
    SalesService,
    ReturnsService,
    ReconciliationService,
  ],
  controllers: [
    ProductsController,
    WarehousesController,
    StockController,
    TransfersController,
    SalesController,
    ReturnsController,
    ReconciliationController,
  ],
  exports: [StockService],
})
export class InventoryModule {}
