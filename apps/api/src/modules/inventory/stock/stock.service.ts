import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { CostConsumptionReason, CostLayerSource } from '../../../generated/prisma/client.js';
import { AuditService } from '../../../core/audit/audit.service.js';
import { Errors } from '../../../core/errors/app-error.js';
import type { ReportInput } from '../../../core/reports/report.service.js';
import { TenantPrismaService, currentOrganizationId, type TenantTx } from '../../../core/tenancy/tenant-prisma.service.js';
import { calculateFifoIssue } from '../../procurement/costing.service.js';
import { isLow, loadReorderLevels } from '../../procurement/reorder.js';
import { isExpired } from './expiry.js';
import { lockProducts, round4 } from './locks.js';
import type { MovementListQuery } from './stock.controller.js';
import type { AdjustStockInput } from './stock.schemas.js';

type InMovementType = 'PURCHASE_RECEIPT' | 'TRANSFER_IN' | 'RETURN_RESTOCK' | 'RECONCILIATION' | 'ADJUSTMENT_ADD';
type OutMovementType = 'SALE_DISPATCH' | 'TRANSFER_OUT' | 'ADJUSTMENT_REMOVE' | 'RECONCILIATION';

/** One FIFO cost layer to create when stock comes in. */
export interface LayerSpec {
  quantity: number;
  unitCost: number;
  /** Original receipt date; transfers and returns keep it so FIFO order stays right. */
  receivedAt?: Date;
  batchId?: string | null;
  expiresAt?: Date | null;
  source: CostLayerSource;
  sourceRefId?: string | null;
  grnId?: string | null;
}

/** A slice of a cost layer that was used (or given back). */
export interface CostSlice {
  costLayerId: string;
  quantity: number;
  unitCost: number;
  receivedAt: Date;
  batchId: string | null;
  expiresAt: Date | null;
}

export interface IssueResult {
  movementId: string;
  /** FIFO cost of the units that left (sum of slice quantity x unit cost). */
  fifoCost: number;
  slices: CostSlice[];
}

/**
 * STOCK + COST LAYERS (Member 2's ledger joined with Member 3's FIFO layers).
 *
 * Invariant, for every product and warehouse:
 *   sum(CostLayer.remainingQty) == AVAILABLE + RESERVED balance.
 * Every helper below keeps it. Callers must already hold the product row
 * locks (lockProducts) inside the same transaction.
 */
@Injectable()
export class StockService {
  constructor(
    private readonly tenant: TenantPrismaService,
    private readonly audit: AuditService,
  ) {}

  // ---------------------------------------------------------------------------
  // Queries
  // ---------------------------------------------------------------------------

  balances(filter: { warehouseId?: string; productId?: string }) {
    return this.tenant.db.stockBalance.findMany({
      where: {
        ...(filter.warehouseId ? { warehouseId: filter.warehouseId } : {}),
        ...(filter.productId ? { productId: filter.productId } : {}),
      },
      include: {
        product: { select: { id: true, sku: true, name: true, unitLabel: true, units: { select: { name: true, factor: true } } } },
        warehouse: { select: { id: true, name: true, code: true } },
      },
      orderBy: [{ warehouse: { name: 'asc' } }, { product: { name: 'asc' } }],
    });
  }

  async balancesReport(filter: { warehouseId?: string; productId?: string }): Promise<ReportInput> {
    const rows = await this.balances(filter);
    const warehouse = filter.warehouseId ? await this.tenant.db.warehouse.findUnique({ where: { id: filter.warehouseId } }) : null;
    return {
      key: 'stock-balances',
      title: 'Stock balances',
      filters: filter.warehouseId ? [{ label: 'Warehouse', value: warehouse?.name ?? 'unknown' }] : [],
      columns: [
        { key: 'sku', label: 'SKU', type: 'text' },
        { key: 'product', label: 'Product', type: 'text' },
        { key: 'warehouse', label: 'Warehouse', type: 'text' },
        { key: 'state', label: 'State', type: 'text' },
        { key: 'quantity', label: 'Quantity', type: 'number' },
        { key: 'unit', label: 'Unit', type: 'text' },
      ],
      rows: rows.map((b) => ({
        sku: b.product.sku, product: b.product.name, warehouse: b.warehouse.name, state: b.quality,
        quantity: Number(b.quantity), unit: b.product.unitLabel,
      })),
    };
  }

  /**
   * Goods on the way between warehouses: they left the source (dispatched) and did not
   * arrive yet. They belong to neither warehouse's balance, so they are their own quantity.
   */
  async inTransit(filter: { warehouseId?: string; productId?: string } = {}) {
    const items = await this.tenant.db.transferItem.findMany({
      where: {
        ...(filter.productId ? { productId: filter.productId } : {}),
        transfer: {
          status: { in: ['DISPATCHED', 'PARTIALLY_RECEIVED'] },
          ...(filter.warehouseId ? { OR: [{ fromWarehouseId: filter.warehouseId }, { toWarehouseId: filter.warehouseId }] } : {}),
        },
      },
      include: {
        product: { select: { id: true, sku: true, name: true, unitLabel: true, units: { select: { name: true, factor: true } } } },
        transfer: {
          select: {
            id: true, dispatchedAt: true,
            fromWarehouse: { select: { id: true, name: true, code: true } },
            toWarehouse: { select: { id: true, name: true, code: true } },
          },
        },
      },
      orderBy: { transfer: { dispatchedAt: 'asc' } },
    });
    return items
      .map((i) => ({
        id: i.id,
        transferId: i.transfer.id,
        dispatchedAt: i.transfer.dispatchedAt,
        fromWarehouse: i.transfer.fromWarehouse,
        toWarehouse: i.transfer.toWarehouse,
        product: i.product,
        dispatched: Number(i.quantityDispatched),
        received: Number(i.quantityReceived),
        inTransit: round4(Number(i.quantityDispatched) - Number(i.quantityReceived)),
      }))
      .filter((i) => i.inTransit > 0);
  }

  async movements(query: MovementListQuery & { productId?: string }) {
    const { productId, warehouseId, page, pageSize } = query;
    const skip = (page - 1) * pageSize;

    const where = {
      ...(productId ? { productId } : {}),
      ...(warehouseId ? { warehouseId } : {}),
    };

    const [items, total] = await Promise.all([
      this.tenant.db.stockMovement.findMany({
        where,
        skip,
        take: pageSize,
        orderBy: { createdAt: 'desc' },
        include: {
          product: { select: { id: true, sku: true, name: true } },
          warehouse: { select: { id: true, name: true } },
        },
      }),
      this.tenant.db.stockMovement.count({ where }),
    ]);

    return { items, total, page, pageSize, totalPages: Math.ceil(total / pageSize) };
  }

  /** One row per limit: a warehouse with its own rule, or the product's own limits (see reorder.ts). */
  async lowStockProducts() {
    return (await loadReorderLevels(this.tenant.db)).filter(isLow).map((l) => ({
      id: l.productId, sku: l.sku, name: l.name, unitLabel: l.unitLabel, minStockLevel: l.minStock,
      totalAvailable: l.available, warehouseId: l.warehouseId, warehouseName: l.warehouseName,
    }));
  }

  // ---------------------------------------------------------------------------
  // Manual adjustment (stock.adjust)
  // ---------------------------------------------------------------------------

  async adjust(input: AdjustStockInput, actorUserId: string) {
    const [product, warehouse] = await Promise.all([
      this.tenant.db.product.findUnique({ where: { id: input.productId } }),
      this.tenant.db.warehouse.findUnique({ where: { id: input.warehouseId } }),
    ]);
    if (!product) throw Errors.notFound('Product');
    if (!warehouse || !warehouse.isActive) throw Errors.notFound('Warehouse');
    const organizationId = currentOrganizationId();

    return this.audit.track(
      {
        action: 'stock.adjust',
        entityType: 'Product',
        entityId: input.productId,
        metadata: { warehouseId: input.warehouseId, quantityChange: input.quantityChange },
      },
      () =>
        this.tenant.db.$transaction(async (tx) => {
          await lockProducts(tx, [input.productId]);
          if (input.quantityChange > 0) {
            const fresh = await tx.product.findUniqueOrThrow({ where: { id: input.productId } });
            const unitCost = input.unitCost ?? Number(fresh.avgCostPerUnit);
            const movement = await this.addStock(tx, organizationId, input.productId, input.warehouseId, input.quantityChange, {
              type: 'ADJUSTMENT_ADD',
              layers: [{ quantity: input.quantityChange, unitCost, source: 'ADJUSTMENT' }],
              note: input.note,
              actorUserId,
            });
            return movement;
          }
          const issue = await this.removeStock(tx, organizationId, input.productId, input.warehouseId, -input.quantityChange, {
            type: 'ADJUSTMENT_REMOVE',
            reason: 'ADJUSTMENT',
            includeExpired: true,
            note: input.note,
            actorUserId,
          });
          return tx.stockMovement.findUniqueOrThrow({ where: { id: issue.movementId } });
        }),
    );
  }

  // ---------------------------------------------------------------------------
  // Building blocks used by sales, transfers, returns, counts and GRN.
  // All of them run inside the caller's transaction, after lockProducts().
  // ---------------------------------------------------------------------------

  /** Stock in: AVAILABLE goes up, one cost layer per LayerSpec, one ledger row. */
  async addStock(
    tx: TenantTx,
    organizationId: string,
    productId: string,
    warehouseId: string,
    quantity: number,
    opts: {
      type: InMovementType;
      layers: LayerSpec[];
      batchId?: string | null;
      referenceType?: string;
      referenceId?: string;
      note?: string;
      actorUserId?: string;
    },
  ) {
    if (!(quantity > 0)) throw Errors.validation({ quantity: 'Quantity must be more than 0.' });
    const layerTotal = round4(opts.layers.reduce((s, l) => s + l.quantity, 0));
    if (Math.abs(layerTotal - round4(quantity)) > 0.0001) {
      throw new Error(`Cost layers (${layerTotal}) must add up to the quantity received (${quantity}).`);
    }

    const balance = await this.getOrCreateBalance(tx, organizationId, productId, warehouseId, 'AVAILABLE');
    const newQty = round4(Number(balance.quantity) + quantity);
    await tx.stockBalance.update({ where: { id: balance.id }, data: { quantity: newQty } });

    const now = new Date();
    await tx.costLayer.createMany({
      data: opts.layers
        .filter((l) => l.quantity > 0)
        .map((l) => ({
          organizationId,
          productId,
          warehouseId,
          grnId: l.grnId ?? null,
          source: l.source,
          sourceRefId: l.sourceRefId ?? null,
          batchId: l.batchId ?? null,
          expiresAt: l.expiresAt ?? null,
          receivedQty: round4(l.quantity),
          remainingQty: round4(l.quantity),
          unitCost: round4(l.unitCost),
          receivedAt: l.receivedAt ?? now,
        })),
    });

    const value = opts.layers.reduce((s, l) => s + l.quantity * l.unitCost, 0);
    return tx.stockMovement.create({
      data: {
        organizationId,
        productId,
        warehouseId,
        batchId: opts.batchId ?? undefined,
        type: opts.type,
        quality: 'AVAILABLE',
        quantityChange: quantity,
        balanceAfter: newQty,
        unitCost: round4(value / quantity),
        referenceType: opts.referenceType,
        referenceId: opts.referenceId,
        note: opts.note,
        actorUserId: opts.actorUserId,
      },
    });
  }

  /**
   * Stock out: the balance of `quality` goes down and the oldest cost layers are used (FIFO).
   * Expired layers are skipped unless `includeExpired` (write-offs); when only expired
   * stock is left the request is refused with 409 EXPIRED_STOCK (BB-08).
   */
  async removeStock(
    tx: TenantTx,
    organizationId: string,
    productId: string,
    warehouseId: string,
    quantity: number,
    opts: {
      type: OutMovementType;
      reason: CostConsumptionReason;
      quality?: 'AVAILABLE' | 'RESERVED';
      /** Id the consumption is linked to (sales order item, transfer item). Defaults to the movement id. */
      consumptionRef?: string;
      includeExpired?: boolean;
      toWarehouseId?: string;
      referenceType?: string;
      referenceId?: string;
      note?: string;
      actorUserId?: string;
    },
  ): Promise<IssueResult> {
    if (!(quantity > 0)) throw Errors.validation({ quantity: 'Quantity must be more than 0.' });
    const quality = opts.quality ?? 'AVAILABLE';
    const balance = await this.getOrCreateBalance(tx, organizationId, productId, warehouseId, quality);
    const newQty = round4(Number(balance.quantity) - quantity);
    if (newQty < 0) {
      throw Errors.conflict(
        'INSUFFICIENT_STOCK',
        `Not enough ${quality.toLowerCase()} stock: ${Number(balance.quantity)} left, ${quantity} needed.`,
      );
    }

    const layers = await tx.costLayer.findMany({
      where: { productId, warehouseId, remainingQty: { gt: 0 } },
      orderBy: [{ receivedAt: 'asc' }, { createdAt: 'asc' }],
    });
    const usable = opts.includeExpired ? layers : layers.filter((l) => !isExpired(l.expiresAt));
    const fifo = calculateFifoIssue(
      usable.map((l) => ({ id: l.id, remainingQty: Number(l.remainingQty), unitCost: Number(l.unitCost), receivedAt: l.receivedAt })),
      quantity,
    );
    if (fifo.shortageQty > 0.0001) {
      const expiredQty = layers.length - usable.length > 0;
      if (expiredQty) {
        throw Errors.conflict(
          'EXPIRED_STOCK',
          `Only ${round4(quantity - fifo.shortageQty)} usable units are left; the rest of this stock has expired and cannot be dispatched.`,
        );
      }
      throw Errors.conflict('INSUFFICIENT_STOCK', 'Stock cost records do not cover this quantity. Please contact support.');
    }

    const byId = new Map(layers.map((l) => [l.id, l]));
    const slices: CostSlice[] = [];
    for (const used of fifo.consumedLayers) {
      const layer = byId.get(used.layerId)!;
      await tx.costLayer.update({ where: { id: layer.id }, data: { remainingQty: { decrement: round4(used.usedQty) } } });
      slices.push({
        costLayerId: layer.id,
        quantity: round4(used.usedQty),
        unitCost: used.unitCost,
        receivedAt: layer.receivedAt,
        batchId: layer.batchId,
        expiresAt: layer.expiresAt,
      });
    }
    const fifoCost = round4(slices.reduce((s, x) => s + x.quantity * x.unitCost, 0));

    await tx.stockBalance.update({ where: { id: balance.id }, data: { quantity: newQty } });
    const movement = await tx.stockMovement.create({
      data: {
        id: randomUUID(),
        organizationId,
        productId,
        warehouseId,
        toWarehouseId: opts.toWarehouseId,
        type: opts.type,
        quality,
        quantityChange: -quantity,
        balanceAfter: newQty,
        unitCost: round4(fifoCost / quantity),
        referenceType: opts.referenceType,
        referenceId: opts.referenceId,
        note: opts.note,
        actorUserId: opts.actorUserId,
      },
    });

    await tx.costLayerConsumption.createMany({
      data: slices.map((s) => ({
        organizationId,
        costLayerId: s.costLayerId,
        productId,
        warehouseId,
        reason: opts.reason,
        referenceId: opts.consumptionRef ?? movement.id,
        quantity: s.quantity,
        unitCost: s.unitCost,
      })),
    });

    return { movementId: movement.id, fifoCost, slices };
  }

  /**
   * Stock out of ONE given cost layer (goods sent back to the supplier), not FIFO.
   * Reserved units are never touched, and fresh units promised to an order stay in place.
   */
  async removeFromLayer(
    tx: TenantTx,
    organizationId: string,
    costLayerId: string,
    quantity: number,
    opts: { type: 'PURCHASE_RETURN'; reason: CostConsumptionReason; referenceType: string; referenceId: string; note?: string; actorUserId?: string },
  ): Promise<{ unitCost: number }> {
    if (!(quantity > 0)) throw Errors.validation({ quantity: 'Quantity must be more than 0.' });
    const layer = await tx.costLayer.findUniqueOrThrow({ where: { id: costLayerId } });
    const { productId, warehouseId } = layer;
    const balance = await this.getOrCreateBalance(tx, organizationId, productId, warehouseId, 'AVAILABLE');
    const free = isExpired(layer.expiresAt) ? Number(balance.quantity) : await this.reservable(tx, organizationId, productId, warehouseId);
    const possible = Math.min(Number(layer.remainingQty), free);
    if (quantity > possible + 0.00005) {
      throw Errors.conflict('INSUFFICIENT_STOCK', `Only ${round4(possible)} units of this receipt can still be sent back; the rest was sold, moved or is reserved.`);
    }
    const unitCost = Number(layer.unitCost);
    const newQty = round4(Number(balance.quantity) - quantity);
    await tx.costLayer.update({ where: { id: layer.id }, data: { remainingQty: { decrement: quantity } } });
    await tx.stockBalance.update({ where: { id: balance.id }, data: { quantity: newQty } });
    await tx.stockMovement.create({
      data: {
        organizationId, productId, warehouseId, batchId: layer.batchId, type: opts.type, quality: 'AVAILABLE', quantityChange: -quantity,
        balanceAfter: newQty, unitCost, referenceType: opts.referenceType, referenceId: opts.referenceId, note: opts.note, actorUserId: opts.actorUserId,
      },
    });
    await tx.costLayerConsumption.create({
      data: { organizationId, costLayerId, productId, warehouseId, reason: opts.reason, referenceId: opts.referenceId, quantity, unitCost },
    });
    return { unitCost };
  }

  /**
   * How many units can still be reserved: AVAILABLE stock that is backed by
   * non-expired cost layers not already promised to other orders.
   */
  async reservable(tx: TenantTx, organizationId: string, productId: string, warehouseId: string): Promise<number> {
    const [available, reserved, layers] = await Promise.all([
      this.getOrCreateBalance(tx, organizationId, productId, warehouseId, 'AVAILABLE'),
      this.getOrCreateBalance(tx, organizationId, productId, warehouseId, 'RESERVED'),
      tx.costLayer.findMany({ where: { productId, warehouseId, remainingQty: { gt: 0 } } }),
    ]);
    const fresh = layers
      .filter((l) => !isExpired(l.expiresAt))
      .reduce((s, l) => s + Number(l.remainingQty), 0);
    return Math.max(0, round4(Math.min(Number(available.quantity), fresh - Number(reserved.quantity))));
  }

  /** Moves stock from AVAILABLE to RESERVED (cost layers stay; they cover both). */
  async reserveStock(tx: TenantTx, organizationId: string, productId: string, warehouseId: string, quantity: number) {
    if (quantity <= 0) return;
    const free = await this.reservable(tx, organizationId, productId, warehouseId);
    if (free + 0.0001 < quantity) {
      throw Errors.conflict('INSUFFICIENT_STOCK', `Only ${free} units can be reserved, ${quantity} requested.`);
    }
    await this.moveQuality(tx, organizationId, productId, warehouseId, 'AVAILABLE', 'RESERVED', quantity);
  }

  /** Gives reserved stock back (order cancelled). */
  async releaseReservation(tx: TenantTx, organizationId: string, productId: string, warehouseId: string, quantity: number) {
    if (quantity <= 0) return;
    await this.moveQuality(tx, organizationId, productId, warehouseId, 'RESERVED', 'AVAILABLE', quantity);
  }

  /**
   * Gives back units of earlier consumptions (transfer received, customer return restocked).
   * Returns the original cost slices so new layers keep the same cost, date, batch and expiry.
   */
  async restoreConsumptions(
    tx: TenantTx,
    reason: CostConsumptionReason,
    referenceId: string,
    quantity: number,
  ): Promise<Omit<CostSlice, 'costLayerId'>[]> {
    const rows = await tx.costLayerConsumption.findMany({
      where: { reason, referenceId },
      include: { costLayer: { select: { receivedAt: true, batchId: true, expiresAt: true } } },
      // Oldest cost first, so the result does not depend on row order inside one createMany.
      orderBy: [{ costLayer: { receivedAt: 'asc' } }, { createdAt: 'asc' }, { id: 'asc' }],
    });
    let needed = round4(quantity);
    const out: Omit<CostSlice, 'costLayerId'>[] = [];
    for (const row of rows) {
      if (needed <= 0) break;
      const free = round4(Number(row.quantity) - Number(row.restoredQty));
      if (free <= 0) continue;
      const take = Math.min(free, needed);
      await tx.costLayerConsumption.update({ where: { id: row.id }, data: { restoredQty: { increment: take } } });
      out.push({
        quantity: take,
        unitCost: Number(row.unitCost),
        receivedAt: row.costLayer.receivedAt,
        batchId: row.costLayer.batchId,
        expiresAt: row.costLayer.expiresAt,
      });
      needed = round4(needed - take);
    }
    if (needed > 0) {
      throw Errors.conflict('NOTHING_TO_RESTORE', 'More units were given back than were taken out.');
    }
    return out;
  }

  // ---------------------------------------------------------------------------
  // Private
  // ---------------------------------------------------------------------------

  private async moveQuality(
    tx: TenantTx,
    organizationId: string,
    productId: string,
    warehouseId: string,
    from: 'AVAILABLE' | 'RESERVED',
    to: 'AVAILABLE' | 'RESERVED',
    quantity: number,
  ) {
    const source = await this.getOrCreateBalance(tx, organizationId, productId, warehouseId, from);
    if (Number(source.quantity) + 0.0001 < quantity) {
      throw Errors.conflict('INSUFFICIENT_STOCK', `Not enough ${from.toLowerCase()} stock (${Number(source.quantity)}).`);
    }
    const target = await this.getOrCreateBalance(tx, organizationId, productId, warehouseId, to);
    await tx.stockBalance.update({ where: { id: source.id }, data: { quantity: round4(Number(source.quantity) - quantity) } });
    await tx.stockBalance.update({ where: { id: target.id }, data: { quantity: round4(Number(target.quantity) + quantity) } });
  }

  /** Adds to the DAMAGED or QUARANTINED bucket (no cost layer: not sellable). */
  async addNonSellable(
    tx: TenantTx,
    organizationId: string,
    productId: string,
    warehouseId: string,
    quality: 'DAMAGED' | 'QUARANTINED',
    quantity: number,
    opts: { referenceType?: string; referenceId?: string; note?: string; actorUserId?: string },
  ) {
    const balance = await this.getOrCreateBalance(tx, organizationId, productId, warehouseId, quality);
    const newQty = round4(Number(balance.quantity) + quantity);
    await tx.stockBalance.update({ where: { id: balance.id }, data: { quantity: newQty } });
    return tx.stockMovement.create({
      data: {
        organizationId,
        productId,
        warehouseId,
        type: 'RETURN_DAMAGED',
        quality,
        quantityChange: quantity,
        balanceAfter: newQty,
        referenceType: opts.referenceType,
        referenceId: opts.referenceId,
        note: opts.note,
        actorUserId: opts.actorUserId,
      },
    });
  }

  private async getOrCreateBalance(
    tx: TenantTx,
    organizationId: string,
    productId: string,
    warehouseId: string,
    quality: 'AVAILABLE' | 'RESERVED' | 'DAMAGED' | 'QUARANTINED' | 'EXPIRED',
  ) {
    // Safe without a race: callers hold the product row lock.
    const existing = await tx.stockBalance.findFirst({ where: { productId, warehouseId, quality } });
    if (existing) return existing;
    return tx.stockBalance.create({ data: { organizationId, productId, warehouseId, quality, quantity: 0 } });
  }
}
