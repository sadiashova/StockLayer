import { Body, Controller, Get, HttpCode, HttpStatus, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentAuth, RequirePermissions } from '../../core/auth/access.decorators.js';
import type { AuthContext } from '../../core/context/request-context.js';
import { IdParam } from '../../core/validation/id-param.pipe.js';
import { ZodValidationPipe } from '../../core/validation/zod-validation.pipe.js';
import { CostingService } from './costing.service.js';
import { ProcurementService } from './procurement.service.js';
import {
  calculateFifoSchema,
  calculateWacSchema,
  createPurchaseOrderSchema,
  createSupplierSchema,
  purchaseOrderListQuerySchema,
  receiveGrnSchema,
  reorderSuggestionSchema,
  updateSupplierSchema,
  type CreatePurchaseOrderInput,
  type CreateSupplierInput,
  type PurchaseOrderListQuery,
  type ReceiveGrnInput,
  type UpdateSupplierInput,
} from './procurement.schemas.js';
import type { z } from 'zod';

/**
 * Procurement (Member 3). Routes under /api/v1/procurement.
 * The organization always comes from the logged-in session (the global guards
 * and the tenant client), never from the request body.
 */
@ApiTags('procurement')
@Controller('procurement')
export class ProcurementController {
  constructor(
    private readonly procurement: ProcurementService,
    private readonly costing: CostingService,
  ) {}

  // ── Suppliers ───────────────────────────────────────────────────────────────

  @Get('suppliers')
  @RequirePermissions('procurement.read')
  @ApiOperation({ summary: 'List suppliers' })
  listSuppliers() {
    return this.procurement.listSuppliers();
  }

  @Post('suppliers')
  @RequirePermissions('procurement.manage')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a supplier' })
  createSupplier(@Body(new ZodValidationPipe(createSupplierSchema)) body: CreateSupplierInput) {
    return this.procurement.createSupplier(body);
  }

  @Patch('suppliers/:id')
  @RequirePermissions('procurement.manage')
  @ApiOperation({ summary: 'Update or deactivate a supplier' })
  updateSupplier(@Param('id', IdParam()) id: string, @Body(new ZodValidationPipe(updateSupplierSchema)) body: UpdateSupplierInput) {
    return this.procurement.updateSupplier(id, body);
  }

  // ── Purchase orders ─────────────────────────────────────────────────────────

  @Get('purchase-orders')
  @RequirePermissions('procurement.read')
  @ApiOperation({ summary: 'List purchase orders (filter by status)' })
  listPurchaseOrders(@Query(new ZodValidationPipe(purchaseOrderListQuerySchema)) query: PurchaseOrderListQuery) {
    return this.procurement.listPurchaseOrders(query);
  }

  @Get('purchase-orders/:id')
  @RequirePermissions('procurement.read')
  @ApiOperation({ summary: 'One purchase order with lines and goods receipts' })
  getPurchaseOrder(@Param('id', IdParam()) id: string) {
    return this.procurement.getPurchaseOrder(id);
  }

  @Post('purchase-orders')
  @RequirePermissions('procurement.manage')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a draft purchase order' })
  createPurchaseOrder(
    @CurrentAuth() auth: AuthContext,
    @Body(new ZodValidationPipe(createPurchaseOrderSchema)) body: CreatePurchaseOrderInput,
  ) {
    return this.procurement.createPurchaseOrder(body, auth.userId);
  }

  @Patch('purchase-orders/:id/issue')
  @RequirePermissions('procurement.manage')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Issue a draft purchase order to the supplier' })
  issuePurchaseOrder(@Param('id', IdParam()) id: string) {
    return this.procurement.issuePurchaseOrder(id);
  }

  @Patch('purchase-orders/:id/cancel')
  @RequirePermissions('procurement.manage')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cancel a purchase order that has not received goods' })
  cancelPurchaseOrder(@Param('id', IdParam()) id: string) {
    return this.procurement.cancelPurchaseOrder(id);
  }

  @Post('purchase-orders/:id/grn')
  @RequirePermissions('procurement.manage')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Receive goods (partial or full): stock, cost layers and average cost in one transaction' })
  receiveGrn(
    @CurrentAuth() auth: AuthContext,
    @Param('id', IdParam()) id: string,
    @Body(new ZodValidationPipe(receiveGrnSchema)) body: ReceiveGrnInput,
  ) {
    return this.procurement.commitGrnReceipt(id, body, auth.userId);
  }

  // ── Smart replenishment ─────────────────────────────────────────────────────

  @Get('reorder-suggestions')
  @RequirePermissions('procurement.read')
  @ApiOperation({ summary: 'Low-stock products with a suggested order quantity' })
  reorderSuggestions() {
    return this.procurement.reorderSuggestions();
  }

  // ── Stateless calculators (Member 3's first version, now behind a permission) ──

  @Post('costing/fifo')
  @RequirePermissions('procurement.read')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'FIFO calculator for given layers (no database)' })
  calculateFifo(@Body(new ZodValidationPipe(calculateFifoSchema)) body: z.infer<typeof calculateFifoSchema>) {
    return this.costing.calculateFifoIssue(body.layers, body.issueQty);
  }

  @Post('costing/wac')
  @RequirePermissions('procurement.read')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Weighted average cost after a receipt (no database)' })
  calculateWac(@Body(new ZodValidationPipe(calculateWacSchema)) body: z.infer<typeof calculateWacSchema>) {
    return this.costing.calculateWacAfterReceipt(body.currentQty, body.currentAvgCost, body.receiptQty, body.receiptUnitCost);
  }

  @Post('costing/reorder-suggestion')
  @RequirePermissions('procurement.read')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Reorder quantity calculator (no database)' })
  reorderSuggestion(@Body(new ZodValidationPipe(reorderSuggestionSchema)) body: z.infer<typeof reorderSuggestionSchema>) {
    return { suggestedReorderQty: this.costing.calculateSuggestedReorder(body) };
  }
}
