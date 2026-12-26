import { Injectable } from '@nestjs/common';
import { AuditService } from '../../../core/audit/audit.service.js';
import { Errors } from '../../../core/errors/app-error.js';
import { TenantPrismaService, currentOrganizationId } from '../../../core/tenancy/tenant-prisma.service.js';
import { toBaseQuantities } from '../products/units.js';
import { lockDocument, lockProducts, round4 } from '../stock/locks.js';
import { assertNoDuplicates, requireProducts, requireWarehouse } from '../stock/refs.js';
import { StockService } from '../stock/stock.service.js';
import type { CreateReconciliationInput } from './reconciliation.controller.js';

/**
 * Stock counts. The person who counted cannot approve their own count.
 * On approval a surplus becomes a new cost layer at the product's average
 * cost (WAC); a shortage uses up the oldest layers (FIFO), expired ones included.
 */
@Injectable()
export class ReconciliationService {
  constructor(
    private readonly tenant: TenantPrismaService,
    private readonly stock: StockService,
    private readonly audit: AuditService,
  ) {}

  list() {
    return this.tenant.db.stockReconciliation.findMany({
      orderBy: { createdAt: 'desc' },
      take: 200,
      include: {
        warehouse: { select: { id: true, name: true } },
        _count: { select: { lines: true } },
      },
    });
  }

  async get(id: string) {
    const rec = await this.tenant.db.stockReconciliation.findUnique({
      where: { id },
      include: {
        warehouse: { select: { id: true, name: true } },
        lines: { include: { product: { select: { id: true, sku: true, name: true } } } },
      },
    });
    if (!rec) throw Errors.notFound('Reconciliation');
    return rec;
  }

  async create(input: CreateReconciliationInput, createdById: string) {
    const organizationId = currentOrganizationId();
    const productIds = input.lines.map((l) => l.productId);
    assertNoDuplicates(productIds, 'lines');
    await requireWarehouse(this.tenant.db, input.warehouseId);
    await requireProducts(this.tenant.db, productIds);
    const counted = await toBaseQuantities(this.tenant.db, input.lines.map((l) => ({ ...l, quantity: l.countedQuantity })), 'lines');

    const id = await this.audit.track(
      { action: 'stock.count.create', entityType: 'StockReconciliation', metadata: { warehouseId: input.warehouseId } },
      () =>
        this.tenant.db.$transaction(async (tx) => {
          // Snapshot what the system says the shelf holds (AVAILABLE stock).
          const balances = await tx.stockBalance.findMany({
            where: { warehouseId: input.warehouseId, productId: { in: productIds }, quality: 'AVAILABLE' },
          });
          const system = new Map(balances.map((b) => [b.productId, Number(b.quantity)]));
          const rec = await tx.stockReconciliation.create({
            data: { organizationId, warehouseId: input.warehouseId, status: 'PENDING_APPROVAL', note: input.note, createdById },
          });
          await tx.reconciliationLine.createMany({
            data: input.lines.map((line, i) => {
              const systemQuantity = system.get(line.productId) ?? 0;
              return {
                organizationId,
                reconciliationId: rec.id,
                productId: line.productId,
                systemQuantity,
                countedQuantity: counted[i]!,
                variance: round4(counted[i]! - systemQuantity),
                note: line.note,
              };
            }),
          });
          return rec.id;
        }),
    );
    return this.get(id);
  }

  async approve(id: string, approvedById: string) {
    const organizationId = currentOrganizationId();
    await this.audit.track({ action: 'stock.count.approve', entityType: 'StockReconciliation', entityId: id }, () =>
      this.tenant.db.$transaction(async (tx) => {
        await lockDocument(tx, 'StockReconciliation', id, 'Reconciliation');
        const rec = await tx.stockReconciliation.findUniqueOrThrow({ where: { id }, include: { lines: true } });
        if (rec.status !== 'PENDING_APPROVAL') throw Errors.conflict('INVALID_STATUS', 'Only pending counts can be approved.');
        if (rec.createdById === approvedById) {
          throw Errors.forbidden('You cannot approve a count you created. Ask another manager.');
        }
        await lockProducts(tx, rec.lines.map((l) => l.productId));

        for (const line of rec.lines) {
          const variance = Number(line.variance);
          if (variance === 0) continue;
          const common = {
            referenceType: 'StockReconciliation',
            referenceId: id,
            note: line.note ?? 'Stock count adjustment',
            actorUserId: approvedById,
          };
          if (variance > 0) {
            const product = await tx.product.findUniqueOrThrow({ where: { id: line.productId } });
            await this.stock.addStock(tx, organizationId, line.productId, rec.warehouseId, variance, {
              type: 'RECONCILIATION',
              layers: [{ quantity: variance, unitCost: Number(product.avgCostPerUnit), source: 'ADJUSTMENT', sourceRefId: line.id }],
              ...common,
            });
          } else {
            await this.stock.removeStock(tx, organizationId, line.productId, rec.warehouseId, -variance, {
              type: 'RECONCILIATION',
              reason: 'ADJUSTMENT',
              consumptionRef: line.id,
              includeExpired: true,
              ...common,
            });
          }
        }
        await tx.stockReconciliation.update({ where: { id }, data: { status: 'APPROVED', approvedById, approvedAt: new Date() } });
      }),
    );
    return this.get(id);
  }

  async reject(id: string, actorUserId: string) {
    await this.audit.track({ action: 'stock.count.reject', entityType: 'StockReconciliation', entityId: id }, () =>
      this.tenant.db.$transaction(async (tx) => {
        await lockDocument(tx, 'StockReconciliation', id, 'Reconciliation');
        const rec = await tx.stockReconciliation.findUniqueOrThrow({ where: { id } });
        if (rec.status !== 'PENDING_APPROVAL') throw Errors.conflict('INVALID_STATUS', 'Only pending counts can be rejected.');
        await tx.stockReconciliation.update({ where: { id }, data: { status: 'REJECTED', approvedById: actorUserId, approvedAt: new Date() } });
      }),
    );
    return this.get(id);
  }
}
