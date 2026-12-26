import { Injectable } from '@nestjs/common';
import { AuditService } from '../../../core/audit/audit.service.js';
import { Errors } from '../../../core/errors/app-error.js';
import { TenantPrismaService, currentOrganizationId } from '../../../core/tenancy/tenant-prisma.service.js';
import { lockDocument, lockProducts, nextDocumentNumber, round4 } from '../stock/locks.js';
import { requireWarehouse } from '../stock/refs.js';
import { StockService } from '../stock/stock.service.js';
import type { CreateReturnInput, InspectReturnInput } from './returns.controller.js';

/**
 * Customer returns. A return always points at the sold order lines, and can
 * never be more than was dispatched minus what was already returned.
 * Restocked units go back at the cost they were sold for (their FIFO layers),
 * and a negative RETURN entry reverses the revenue and that cost.
 * Damaged or quarantined units reverse only the revenue: they are not sellable stock.
 */
@Injectable()
export class ReturnsService {
  constructor(
    private readonly tenant: TenantPrismaService,
    private readonly stock: StockService,
    private readonly audit: AuditService,
  ) {}

  list() {
    return this.tenant.db.productReturn.findMany({
      orderBy: { createdAt: 'desc' },
      take: 200,
      include: {
        salesOrder: { select: { id: true, orderNumber: true, customerName: true } },
        _count: { select: { items: true } },
      },
    });
  }

  async get(id: string) {
    const ret = await this.tenant.db.productReturn.findUnique({
      where: { id },
      include: {
        salesOrder: { select: { id: true, orderNumber: true, customerName: true } },
        warehouse: { select: { id: true, name: true } },
        items: {
          include: { product: { select: { id: true, sku: true, name: true, unitLabel: true } } },
        },
      },
    });
    if (!ret) throw Errors.notFound('Return');
    return ret;
  }

  async create(input: CreateReturnInput, createdById: string) {
    const organizationId = currentOrganizationId();
    const lineIds = input.items.map((i) => i.salesOrderItemId);
    if (new Set(lineIds).size !== lineIds.length) throw Errors.validation({ items: 'The same order line is listed more than once.' });
    if (input.warehouseId) await requireWarehouse(this.tenant.db, input.warehouseId);

    const id = await this.audit.track(
      { action: 'sales.return.create', entityType: 'ProductReturn', metadata: { salesOrderId: input.salesOrderId } },
      () =>
        this.tenant.db.$transaction(async (tx) => {
          // Locking the order makes two returns for the same sale wait for each other.
          await lockDocument(tx, 'SalesOrder', input.salesOrderId, 'Sales order');
          const order = await tx.salesOrder.findUniqueOrThrow({ where: { id: input.salesOrderId }, include: { items: true } });
          const lines = new Map(order.items.map((i) => [i.id, i]));
          const already = await tx.returnItem.groupBy({
            by: ['salesOrderItemId'],
            where: { salesOrderItemId: { in: lineIds } },
            _sum: { quantityReturned: true },
          });
          const returned = new Map(already.map((r) => [r.salesOrderItemId, Number(r._sum.quantityReturned ?? 0)]));
          for (const item of input.items) {
            const line = lines.get(item.salesOrderItemId);
            if (!line) throw Errors.validation({ items: 'A line does not belong to this sales order.' });
            const max = round4(Number(line.quantityDispatched) - (returned.get(line.id) ?? 0));
            if (item.quantityReturned > max + 0.0001) {
              throw Errors.conflict('OVER_RETURN', `Only ${max} units of this line were dispatched and not yet returned.`);
            }
          }

          const returnNumber = await nextDocumentNumber(tx, 'RET', async (start) =>
            (await tx.productReturn.findFirst({ where: { returnNumber: { startsWith: start } }, orderBy: { returnNumber: 'desc' } }))
              ?.returnNumber,
          );
          const ret = await tx.productReturn.create({
            data: {
              organizationId,
              salesOrderId: order.id,
              warehouseId: input.warehouseId ?? order.warehouseId,
              returnNumber,
              note: input.note,
              createdById,
            },
          });
          await tx.returnItem.createMany({
            data: input.items.map((item) => ({
              organizationId,
              returnId: ret.id,
              salesOrderItemId: item.salesOrderItemId,
              productId: lines.get(item.salesOrderItemId)!.productId,
              quantityReturned: item.quantityReturned,
              note: item.note,
            })),
          });
          return ret.id;
        }),
    );
    return this.get(id);
  }

  async inspect(id: string, input: InspectReturnInput, actorUserId: string) {
    const organizationId = currentOrganizationId();
    await this.audit.track(
      { action: 'sales.return.inspect', entityType: 'ProductReturn', entityId: id, metadata: { lines: input.items } },
      () =>
        this.tenant.db.$transaction(async (tx) => {
          await lockDocument(tx, 'ProductReturn', id, 'Return');
          const ret = await tx.productReturn.findUniqueOrThrow({
            where: { id },
            include: { items: { include: { salesOrderItem: true } } },
          });
          if (ret.status !== 'REQUESTED') throw Errors.conflict('INVALID_STATUS', 'Only new returns can be inspected.');
          if (!ret.warehouseId || !ret.salesOrderId) throw Errors.conflict('RETURN_INCOMPLETE', 'This return has no sale or warehouse.');
          const decisions = new Map(input.items.map((i) => [i.returnItemId, i]));
          if (decisions.size !== ret.items.length || ret.items.some((i) => !decisions.has(i.id))) {
            throw Errors.validation({ items: 'Decide every returned line exactly once.' });
          }

          await lockProducts(tx, ret.items.map((i) => i.productId));
          let anyQuarantined = false;
          let allRestocked = true;
          for (const item of ret.items) {
            const decision = decisions.get(item.id)!;
            const qty = Number(item.quantityReturned);
            const line = item.salesOrderItem;
            if (!line) throw Errors.conflict('RETURN_INCOMPLETE', 'A returned line is not linked to the sale.');
            await tx.returnItem.update({ where: { id: item.id }, data: { disposition: decision.disposition, note: decision.note ?? item.note } });

            // Cost per unit the sale used under each method, for the negative COGS entry.
            const sold = await tx.cogsEntry.aggregate({
              where: { salesOrderItemId: line.id, kind: 'SALE' },
              _sum: { quantity: true, wacCost: true },
            });
            const soldQty = Number(sold._sum.quantity ?? 0);
            const wacPerUnit = soldQty > 0 ? Number(sold._sum.wacCost ?? 0) / soldQty : 0;

            let fifoBack = 0;
            let wacBack = 0;
            if (decision.disposition === 'AVAILABLE') {
              const slices = await this.stock.restoreConsumptions(tx, 'SALE', line.id, qty);
              await this.stock.addStock(tx, organizationId, item.productId, ret.warehouseId!, qty, {
                type: 'RETURN_RESTOCK',
                layers: slices.map((s) => ({ ...s, source: 'RETURN' as const, sourceRefId: item.id })),
                referenceType: 'ProductReturn',
                referenceId: id,
                actorUserId,
              });
              fifoBack = slices.reduce((s, x) => s + x.quantity * x.unitCost, 0);
              wacBack = qty * wacPerUnit;
            } else {
              allRestocked = false;
              if (decision.disposition === 'QUARANTINED') anyQuarantined = true;
              await this.stock.addNonSellable(tx, organizationId, item.productId, ret.warehouseId!, decision.disposition, qty, {
                referenceType: 'ProductReturn',
                referenceId: id,
                note: decision.note,
                actorUserId,
              });
            }

            await tx.cogsEntry.create({
              data: {
                organizationId,
                kind: 'RETURN',
                salesOrderId: ret.salesOrderId!,
                salesOrderItemId: line.id,
                productId: item.productId,
                warehouseId: ret.warehouseId!,
                quantity: -qty,
                revenue: -round4(qty * Number(line.unitPrice)),
                fifoCost: -round4(fifoBack),
                wacCost: -round4(wacBack),
              },
            });
          }

          await tx.productReturn.update({
            where: { id },
            data: {
              status: allRestocked ? 'RESTOCKED' : anyQuarantined ? 'QUARANTINED' : 'INSPECTED',
              inspectedAt: new Date(),
            },
          });
        }),
    );
    return this.get(id);
  }
}
