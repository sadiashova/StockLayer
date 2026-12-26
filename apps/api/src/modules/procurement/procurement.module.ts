import { Module } from '@nestjs/common';
import { CostingService } from './costing.service.js';
import { ProcurementService } from './procurement.service.js';
import { ProcurementController } from './procurement.controller.js';

@Module({
  controllers: [ProcurementController],
  providers: [CostingService, ProcurementService],
  exports: [CostingService, ProcurementService],
})
export class ProcurementModule {}
