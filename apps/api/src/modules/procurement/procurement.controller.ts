import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentAuth, RequirePermissions } from '../../core/auth/access.decorators.js';
import type { AuthContext } from '../../core/context/request-context.js';
import { IdParam } from '../../core/validation/id-param.pipe.js';
import { ZodValidationPipe } from '../../core/validation/zod-validation.pipe.js';
import { CostingService } from './costing.service.js';
import { PayablesService } from './payables.service.js';
import { ReorderRulesService } from './reorder-rules.service.js';
import { ProcurementService } from './procurement.service.js';
import {
  calculateFifoSchema,
  calculateWacSchema,
  createPurchaseOrderSchema,
  createPurchaseReturnSchema,
  createSupplierSchema,
  purchaseOrderListQuerySchema,
  receiveGrnSchema,
  reorderRuleSchema,
  statementQuerySchema,
  reorderSuggestionSchema,
  updateSupplierSchema,
  type CreatePurchaseOrderInput,
  type CreatePurchaseReturnInput,
  type CreateSupplierInput,
  type PurchaseOrderListQuery,
  type ReceiveGrnInput,
  type ReorderRuleInput,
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
    private readonly payables: PayablesService,
    private readonly rules: ReorderRulesService,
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

  @Get('reorder-rules')
  @RequirePermissions('procurement.read')
  @ApiOperation({ summary: 'Minimum and maximum stock per product and warehouse' })
  reorderRules() {
    return this.rules.list();
  }

  // Same permission as the product's own limits (products are edited with inventory.manage).
  @Put('reorder-rules')
  @RequirePermissions('inventory.manage')
  @ApiOperation({ summary: 'Set the limits of one product in one warehouse' })
  saveReorderRule(@Body(new ZodValidationPipe(reorderRuleSchema)) body: ReorderRuleInput) {
    return this.rules.save(body);
  }

  @Delete('reorder-rules/:id')
  @RequirePermissions('inventory.manage')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remove a warehouse limit; the product\'s own limits count again' })
  removeReorderRule(@Param('id', IdParam()) id: string) {
    return this.rules.remove(id);
  }

  // ── Goods sent back to the supplier ─────────────────────────────────────────

  @Get('purchase-returns')
  @RequirePermissions('procurement.read')
  @ApiOperation({ summary: 'Goods sent back to suppliers' })
  purchaseReturns() {
    return this.payables.listReturns();
  }

  @Get('purchase-returns/receipts')
  @RequirePermissions('procurement.read')
  @ApiOperation({ summary: 'Goods receipts of a supplier that still have units to send back' })
  returnableReceipts(@Query(new ZodValidationPipe(statementQuerySchema)) query: { supplierId: string }) {
    return this.payables.returnableReceipts(query.supplierId);
  }

  @Post('purchase-returns')
  @RequirePermissions('procurement.manage')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Send goods back: stock, cost layer, average cost and the amount owed in one transaction' })
  createPurchaseReturn(
    @CurrentAuth() auth: AuthContext,
    @Body(new ZodValidationPipe(createPurchaseReturnSchema)) body: CreatePurchaseReturnInput,
  ) {
    return this.payables.createReturn(body, auth.userId);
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
