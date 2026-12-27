import { Body, Controller, Get, HttpCode, HttpStatus, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { CurrentAuth, RequirePermissions } from '../../../core/auth/access.decorators.js';
import type { AuthContext } from '../../../core/context/request-context.js';
import { IdParam } from '../../../core/validation/id-param.pipe.js';
import { ZodValidationPipe } from '../../../core/validation/zod-validation.pipe.js';
import { unitName } from '../products/units.js';
import { SalesService } from './sales.service.js';

const salesItemSchema = z.object({
  productId: z.string().uuid(),
  quantityOrdered: z.number().positive(),
  /** Unit of quantityOrdered, e.g. "carton". unitPrice is always per base unit. */
  unit: unitName,
  unitPrice: z.number().min(0),
});

const createSalesOrderSchema = z.object({
  warehouseId: z.string().uuid(),
  customerName: z.string().max(200).optional(),
  customerRef: z.string().max(100).optional(),
  items: z.array(salesItemSchema).min(1).max(100),
  note: z.string().max(500).optional(),
  /** Reserve what is in stock and keep the rest as a backorder (otherwise a shortage is refused). */
  allowBackorder: z.boolean().optional(),
});

const salesListQuerySchema = z.object({
  status: z.enum(['DRAFT', 'CONFIRMED', 'PARTIALLY_FULFILLED', 'FULFILLED', 'CANCELLED']).optional(),
});

const fulfillItemSchema = z.object({
  salesOrderItemId: z.string().uuid(),
  quantityDispatched: z.number().min(0),
});

const fulfillOrderSchema = z.object({
  items: z.array(fulfillItemSchema).min(1).max(100),
});

export type CreateSalesOrderInput = z.infer<typeof createSalesOrderSchema>;
export type FulfillOrderInput = z.infer<typeof fulfillOrderSchema>;
export type SalesListQuery = z.infer<typeof salesListQuerySchema>;

@ApiTags('inventory/sales')
@Controller('inventory/sales')
export class SalesController {
  constructor(private readonly sales: SalesService) {}

  @Get()
  @RequirePermissions('sales.read')
  @ApiOperation({ summary: 'List sales orders (filterable by status)' })
  list(@Query(new ZodValidationPipe(salesListQuerySchema)) query: SalesListQuery) {
    return this.sales.list(query);
  }

  @Get(':id')
  @RequirePermissions('sales.read')
  @ApiOperation({ summary: 'Get one sales order with its items' })
  get(@Param('id', IdParam()) id: string) {
    return this.sales.get(id);
  }

  @Post()
  @RequirePermissions('sales.manage')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a sales order and reserve stock (409 when short, unless allowBackorder)' })
  create(
    @CurrentAuth() auth: AuthContext,
    @Body(new ZodValidationPipe(createSalesOrderSchema)) body: CreateSalesOrderInput,
  ) {
    return this.sales.create(body, auth.userId);
  }

  @Patch(':id/confirm')
  @RequirePermissions('sales.manage')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Confirm a draft sales order' })
  confirm(@Param('id', IdParam()) id: string) {
    return this.sales.confirm(id);
  }

  @Patch(':id/allocate')
  @RequirePermissions('sales.manage')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Reserve stock for backordered lines once it has arrived' })
  allocate(@Param('id', IdParam()) id: string) {
    return this.sales.allocate(id);
  }

  @Patch(':id/fulfill')
  @RequirePermissions('sales.manage')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Fulfill (dispatch) a sales order — supports partial fulfillment' })
  fulfill(
    @CurrentAuth() auth: AuthContext,
    @Param('id', IdParam()) id: string,
    @Body(new ZodValidationPipe(fulfillOrderSchema)) body: FulfillOrderInput,
  ) {
    return this.sales.fulfill(id, body, auth.userId);
  }

  @Patch(':id/cancel')
  @RequirePermissions('sales.manage')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cancel a sales order and release reserved stock' })
  cancel(@Param('id', IdParam()) id: string) {
    return this.sales.cancel(id);
  }
}
