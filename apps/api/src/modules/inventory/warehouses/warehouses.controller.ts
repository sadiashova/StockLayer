import { Body, Controller, Get, HttpCode, HttpStatus, Param, Patch, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { RequirePermissions } from '../../../core/auth/access.decorators.js';
import { IdParam } from '../../../core/validation/id-param.pipe.js';
import { ZodValidationPipe } from '../../../core/validation/zod-validation.pipe.js';
import { WarehousesService } from './warehouses.service.js';

const createWarehouseSchema = z.object({
  name: z.string().min(1).max(200),
  code: z.string().min(1).max(20),
  address: z.string().max(500).optional(),
});

const updateWarehouseSchema = createWarehouseSchema.partial();

export type CreateWarehouseInput = z.infer<typeof createWarehouseSchema>;
export type UpdateWarehouseInput = z.infer<typeof updateWarehouseSchema>;

@ApiTags('inventory/warehouses')
@Controller('inventory/warehouses')
export class WarehousesController {
  constructor(private readonly warehouses: WarehousesService) {}

  @Get()
  @RequirePermissions('inventory.read')
  @ApiOperation({ summary: 'List all warehouses for the organization' })
  list() {
    return this.warehouses.list();
  }

  @Get(':id')
  @RequirePermissions('inventory.read')
  @ApiOperation({ summary: 'Get one warehouse with its stock summary' })
  get(@Param('id', IdParam()) id: string) {
    return this.warehouses.get(id);
  }

  @Post()
  @RequirePermissions('warehouses.manage')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a new warehouse' })
  create(@Body(new ZodValidationPipe(createWarehouseSchema)) body: CreateWarehouseInput) {
    return this.warehouses.create(body);
  }

  @Patch(':id')
  @RequirePermissions('warehouses.manage')
  @ApiOperation({ summary: 'Update warehouse details' })
  update(
    @Param('id', IdParam()) id: string,
    @Body(new ZodValidationPipe(updateWarehouseSchema)) body: UpdateWarehouseInput,
  ) {
    return this.warehouses.update(id, body);
  }

  @Patch(':id/deactivate')
  @RequirePermissions('warehouses.manage')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Deactivate a warehouse (must have zero available stock)' })
  deactivate(@Param('id', IdParam()) id: string) {
    return this.warehouses.deactivate(id);
  }
}
