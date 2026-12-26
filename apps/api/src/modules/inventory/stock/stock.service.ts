import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { TenantPrismaService, currentOrganizationId, type TenantTx } from '../../../core/tenancy/tenant-prisma.service.js';
import type { AdjustStockInput, MovementListQuery } from './stock.controller.js';

@Injectable()
export class StockService {
  constructor(private readonly tenant: TenantPrismaService) {}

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
        product: { select: { id: true, sku: true, name: true, unitLabel: true } },
        warehouse: { select: { id: true, name: true, code: true } },
      },
      orderBy: [{ warehouse: { name: 'asc' } }, { product: { name: 'asc' } }],
    });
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

  async lowStockProducts() {
    const organizationId = currentOrganizationId();

    // Get all products that have a minStockLevel > 0
    const products = await this.tenant.db.product.findMany({
      where: { status: 'ACTIVE', minStockLevel: { gt: 0 } },
      include: {
        stockBalances: { where: { quality: 'AVAILABLE' } },
      },
    });

    return products
      .map((p) => {
        const available = p.stockBalances.reduce((sum, b) => sum + Number(b.quantity), 0);
        return { ...p, totalAvailable: available };
      })
      .filter((p) => p.totalAvailable <= Number(p.minStockLevel));
  }

  // ---------------------------------------------------------------------------
  // Writes
  // ---------------------------------------------------------------------------

  async adjust(input: AdjustStockInput, actorUserId: string) {
    const organizationId = currentOrganizationId();

    // Validate product and warehouse belong to this org (tenant client handles isolation,
    // but we need to fetch them for the movement record anyway).
    const [product, warehouse] = await Promise.all([
      this.tenant.db.product.findUnique({ where: { id: input.productId } }),
      this.tenant.db.warehouse.findUnique({ where: { id: input.warehouseId } }),
    ]);
    if (!product) throw new NotFoundException('Product not found.');
    if (!warehouse) throw new NotFoundException('Warehouse not found.');

    return this.tenant.db.$transaction(async (tx) => {
      const currentBalance = await this.getOrCreateBalance(
        tx, organizationId, input.productId, input.warehouseId,
      );

      const newQty = Number(currentBalance.quantity) + input.quantityChange;
      if (newQty < 0) {
        throw new BadRequestException(
          `Adjustment would result in negative stock (current: ${currentBalance.quantity}, change: ${input.quantityChange}).`,
        );
      }

      await tx.stockBalance.update({
        where: { id: currentBalance.id },
        data: { quantity: newQty },
      });

      return tx.stockMovement.create({
        data: {
          organizationId,
          productId: input.productId,
          warehouseId: input.warehouseId,
          type: input.quantityChange > 0 ? 'ADJUSTMENT_ADD' : 'ADJUSTMENT_REMOVE',
          quality: 'AVAILABLE',
          quantityChange: input.quantityChange,
          balanceAfter: newQty,
          note: input.note,
          actorUserId,
        },
      });
    });
  }

  // ---------------------------------------------------------------------------
  // Internal helpers (called by other services)
  // ---------------------------------------------------------------------------

  /**
   * Increase available stock after a purchase receipt or transfer-in.
   * Called by Member 3's GRN service and by TransfersService.
   */
  async addStock(
    tx: TenantTx,
    organizationId: string,
    productId: string,
    warehouseId: string,
    quantity: number,
    opts: {
      type: 'PURCHASE_RECEIPT' | 'TRANSFER_IN' | 'RETURN_RESTOCK' | 'RECONCILIATION';
      unitCost?: number;
      batchId?: string;
      referenceType?: string;
      referenceId?: string;
      note?: string;
      actorUserId?: string;
    },
  ) {
    const balance = await this.getOrCreateBalance(tx, organizationId, productId, warehouseId);
    const newQty = Number(balance.quantity) + quantity;

    await tx.stockBalance.update({ where: { id: balance.id }, data: { quantity: newQty } });

    return tx.stockMovement.create({
      data: {
        organizationId,
        productId,
        warehouseId,
        batchId: opts.batchId,
        type: opts.type,
        quality: 'AVAILABLE',
        quantityChange: quantity,
        balanceAfter: newQty,
        unitCost: opts.unitCost,
        referenceType: opts.referenceType,
        referenceId: opts.referenceId,
        note: opts.note,
        actorUserId: opts.actorUserId,
      },
    });
  }

  /**
   * Decrease available stock (sales dispatch, transfer-out, etc.).
   * Throws if stock would go negative.
   */
  async removeStock(
    tx: TenantTx,
    organizationId: string,
    productId: string,
    warehouseId: string,
    quantity: number,
    opts: {
      type: 'SALE_DISPATCH' | 'TRANSFER_OUT' | 'ADJUSTMENT_REMOVE' | 'QUARANTINE' | 'RECONCILIATION';
      toWarehouseId?: string;
      unitCost?: number;
      batchId?: string;
      referenceType?: string;
      referenceId?: string;
      note?: string;
      actorUserId?: string;
    },
  ) {
    const balance = await this.getOrCreateBalance(tx, organizationId, productId, warehouseId);
    const newQty = Number(balance.quantity) - quantity;

    if (newQty < 0) {
      throw new BadRequestException(
        `Insufficient stock for product ${productId} in warehouse ${warehouseId}. Available: ${balance.quantity}, requested: ${quantity}.`,
      );
    }

    await tx.stockBalance.update({ where: { id: balance.id }, data: { quantity: newQty } });

    return tx.stockMovement.create({
      data: {
        organizationId,
        productId,
        warehouseId,
        toWarehouseId: opts.toWarehouseId,
        batchId: opts.batchId,
        type: opts.type,
        quality: 'AVAILABLE',
        quantityChange: -quantity,
        balanceAfter: newQty,
        unitCost: opts.unitCost,
        referenceType: opts.referenceType,
        referenceId: opts.referenceId,
        note: opts.note,
        actorUserId: opts.actorUserId,
      },
    });
  }

  /**
   * Reserve stock (committed but not yet dispatched).
   * Moves quantity from AVAILABLE to RESERVED balance row.
   */
  async reserveStock(
    tx: TenantTx,
    organizationId: string,
    productId: string,
    warehouseId: string,
    quantity: number,
    referenceId: string,
  ) {
    const available = await this.getOrCreateBalance(tx, organizationId, productId, warehouseId, 'AVAILABLE');
    if (Number(available.quantity) < quantity) {
      throw new BadRequestException(
        `Not enough available stock to reserve. Available: ${available.quantity}, requested: ${quantity}.`,
      );
    }

    const reserved = await this.getOrCreateBalance(tx, organizationId, productId, warehouseId, 'RESERVED');

    await Promise.all([
      tx.stockBalance.update({
        where: { id: available.id },
        data: { quantity: Number(available.quantity) - quantity },
      }),
      tx.stockBalance.update({
        where: { id: reserved.id },
        data: { quantity: Number(reserved.quantity) + quantity },
      }),
    ]);
  }

  // ---------------------------------------------------------------------------
  // Private
  // ---------------------------------------------------------------------------

  private async getOrCreateBalance(
    tx: TenantTx,
    organizationId: string,
    productId: string,
    warehouseId: string,
    quality: 'AVAILABLE' | 'RESERVED' | 'DAMAGED' | 'QUARANTINED' | 'EXPIRED' = 'AVAILABLE',
  ) {
    const existing = await tx.stockBalance.findFirst({
      where: { organizationId, productId, warehouseId, quality },
    });
    if (existing) return existing;

    return tx.stockBalance.create({
      data: { organizationId, productId, warehouseId, quality, quantity: 0 },
    });
  }
}
