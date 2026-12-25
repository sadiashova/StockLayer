import { Module } from '@nestjs/common';
import { CostingService } from './costing.service.js';
import { ProcurementService } from './procurement.service.js';

@Module({
  providers: [CostingService, ProcurementService],
  exports: [CostingService, ProcurementService],
})
export class ProcurementModule {}