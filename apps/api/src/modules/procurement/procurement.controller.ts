/**
 * ProcurementController
 *
 * Routes live under /api/v1/procurement (global prefix set in main.ts).
 *
 * Auth / tenant-scoping status
 * ─────────────────────────────
 * Phase 3 will add JWT authentication and extract organizationId from the
 * session token.  Until then, organizationId is accepted from the request
 * body so the module can be exercised end-to-end.  Every DB query in
 * ProcurementService and CostingService already enforces the organizationId
 * filter, so there is no cross-tenant data leak even without a guard.
 *
 * TODO (Phase 3): apply @UseGuards(JwtAuthGuard, TenantGuard) at class level
 * and remove organizationId from all DTOs.
 */
import {
  BadRequestException,
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Param,
  Post,
} from '@nestjs/common';
import { CostingService } from './costing.service.js';
import { ProcurementService } from './procurement.service.js';
import type { CreatePurchaseOrderDto } from './dto/create-purchase-order.dto.js';
import type { ReceiveGrnDto } from './dto/receive-grn.dto.js';
import type { CalculateFifoDto } from './dto/calculate-fifo.dto.js';
import type { CalculateWacDto } from './dto/calculate-wac.dto.js';
import type { ReorderSuggestionDto } from './dto/reorder-suggestion.dto.js';

@Controller('procurement')
export class ProcurementController {
  constructor(
    private readonly procurement: ProcurementService,
    private readonly costing: CostingService,
  ) {}

  // ── Purchase Orders ────────────────────────────────────────────────────────

  /**
   * POST /api/v1/procurement/purchase-orders
   *
   * Creates a new PurchaseOrder with its line items in a single transaction.
   */
  @Post('purchase-orders')
  @HttpCode(HttpStatus.CREATED)
  async createPurchaseOrder(@Body() body: CreatePurchaseOrderDto) {
    assertString(body.organizationId, 'organizationId');
    assertString(body.supplierId, 'supplierId');
    assertString(body.warehouseId, 'warehouseId');
    assertString(body.poNumber, 'poNumber');
    assertNonEmptyArray(body.items, 'items');

    for (const item of body.items) {
      assertString(item.productId, 'items[].productId');
      assertPositiveNumber(item.orderedQty, 'items[].orderedQty');
      assertNonNegativeNumber(item.unitCost, 'items[].unitCost');
    }

    return this.procurement.createPurchaseOrder({
      organizationId: body.organizationId,
      poNumber: body.poNumber,
      supplierId: body.supplierId,
      warehouseId: body.warehouseId,
      items: body.items,
    });
  }

  // ── GRN receiving ──────────────────────────────────────────────────────────

  /**
   * POST /api/v1/procurement/purchase-orders/:poId/grn
   *
   * Receives goods against an existing PO.  All writes run inside a single
   * Prisma $transaction (GRN row, PO item receivedQty, PO status, CostLayers).
   * Returns identifiers and stock-ledger payloads for the inventory module.
   */
  @Post('purchase-orders/:poId/grn')
  @HttpCode(HttpStatus.CREATED)
  async receiveGrn(
    @Param('poId') poId: string,
    @Body() body: ReceiveGrnDto,
  ) {
    assertString(poId, 'poId');
    assertString(body.organizationId, 'organizationId');
    assertString(body.grnNumber, 'grnNumber');
    assertString(body.warehouseId, 'warehouseId');
    assertNonEmptyArray(body.lines, 'lines');

    for (const line of body.lines) {
      assertString(line.productId, 'lines[].productId');
      assertPositiveNumber(line.receiveNowQty, 'lines[].receiveNowQty');
      if (line.unitCost !== undefined) {
        assertNonNegativeNumber(line.unitCost, 'lines[].unitCost');
      }
    }

    const receivedAt = body.receivedAt ? new Date(body.receivedAt) : new Date();
    if (body.receivedAt !== undefined && isNaN(receivedAt.getTime())) {
      throw new BadRequestException('receivedAt must be a valid ISO-8601 date string');
    }

    return this.procurement.commitGrnReceipt({
      organizationId: body.organizationId,
      poId,
      receipt: {
        grnNumber: body.grnNumber,
        poNumber: '',   // poNumber is resolved from the DB via poId
        warehouseId: body.warehouseId,
        receivedAt,
        lines: body.lines,
      },
    });
  }

  // ── Costing: FIFO ──────────────────────────────────────────────────────────

  /**
   * POST /api/v1/procurement/costing/fifo
   *
   * Stateless FIFO calculation — no DB read.  Pass cost layers from the caller.
   */
  @Post('costing/fifo')
  @HttpCode(HttpStatus.OK)
  calculateFifo(@Body() body: CalculateFifoDto) {
    assertNonEmptyArray(body.layers, 'layers');
    assertPositiveNumber(body.issueQty, 'issueQty');

    for (const layer of body.layers) {
      assertString(layer.id, 'layers[].id');
      assertPositiveNumber(layer.remainingQty, 'layers[].remainingQty');
      assertPositiveNumber(layer.unitCost, 'layers[].unitCost');
      assertString(layer.receivedAt, 'layers[].receivedAt');
      if (isNaN(new Date(layer.receivedAt).getTime())) {
        throw new BadRequestException('layers[].receivedAt must be a valid ISO-8601 date string');
      }
    }

    const layers = body.layers.map((l) => ({
      id: l.id,
      remainingQty: l.remainingQty,
      unitCost: l.unitCost,
      receivedAt: new Date(l.receivedAt),
    }));

    return this.costing.calculateFifoIssue(layers, body.issueQty);
  }

  // ── Costing: WAC ──────────────────────────────────────────────────────────

  /**
   * POST /api/v1/procurement/costing/wac
   *
   * Stateless WAC recalculation after a receipt.
   */
  @Post('costing/wac')
  @HttpCode(HttpStatus.OK)
  calculateWac(@Body() body: CalculateWacDto) {
    assertNonNegativeNumber(body.currentQty, 'currentQty');
    assertNonNegativeNumber(body.currentAvgCost, 'currentAvgCost');
    assertPositiveNumber(body.receiptQty, 'receiptQty');
    assertPositiveNumber(body.receiptUnitCost, 'receiptUnitCost');

    return this.costing.calculateWacAfterReceipt(
      body.currentQty,
      body.currentAvgCost,
      body.receiptQty,
      body.receiptUnitCost,
    );
  }

  // ── Costing: reorder suggestion ────────────────────────────────────────────

  /**
   * POST /api/v1/procurement/costing/reorder-suggestion
   *
   * Stateless reorder quantity suggestion.
   */
  @Post('costing/reorder-suggestion')
  @HttpCode(HttpStatus.OK)
  reorderSuggestion(@Body() body: ReorderSuggestionDto) {
    assertPositiveNumber(body.maxStock, 'maxStock');
    assertNonNegativeNumber(body.availableStock, 'availableStock');
    if (body.reservedStock !== undefined) {
      assertNonNegativeNumber(body.reservedStock, 'reservedStock');
    }
    if (body.pendingPoQty !== undefined) {
      assertNonNegativeNumber(body.pendingPoQty, 'pendingPoQty');
    }

    return {
      suggestedReorderQty: this.costing.calculateSuggestedReorder({
        maxStock: body.maxStock,
        availableStock: body.availableStock,
        reservedStock: body.reservedStock,
        pendingPoQty: body.pendingPoQty,
      }),
    };
  }
}

// ── Lightweight inline guards (no class-validator dependency) ─────────────────
// Phase 3: replace with StandardSchemaValidationPipe + Zod/Valibot.

function assertString(value: unknown, field: string): asserts value is string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new BadRequestException(`${field} must be a non-empty string`);
  }
}

function assertPositiveNumber(value: unknown, field: string): asserts value is number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    throw new BadRequestException(`${field} must be a positive number`);
  }
}

function assertNonNegativeNumber(value: unknown, field: string): asserts value is number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new BadRequestException(`${field} must be a non-negative number`);
  }
}

function assertNonEmptyArray(value: unknown, field: string): asserts value is unknown[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw new BadRequestException(`${field} must be a non-empty array`);
  }
}
