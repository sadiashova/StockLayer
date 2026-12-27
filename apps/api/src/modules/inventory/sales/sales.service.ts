import { Injectable } from '@nestjs/common';
import { calculateOrderTotals } from '@stocklayer/shared';
import { AuditService } from '../../../core/audit/audit.service.js';
import { Errors } from '../../../core/errors/app-error.js';
import { TenantPrismaService, currentOrganizationId, type TenantTx } from '../../../core/tenancy/tenant-prisma.service.js';
import { currentTaxRate, savedOrderTotals } from '../../../core/tax/order-tax.js';
import { toBaseQuantities } from '../products/units.js';
import { lockDocument, lockProducts, nextDocumentNumber, round4 } from '../stock/locks.js';
import { assertNoDuplicates, requireProducts, requireWarehouse } from '../stock/refs.js';
import { StockService } from '../stock/stock.service.js';
import type { CreateSalesOrderInput, FulfillOrderInput, SalesListQuery } from './sales.controller.js';

/** Subtotal, tax and total; prices are without tax. */
const totalsOf = (order: { taxRatePercent: unknown; taxAmount: unknown; items: { quantityOrdered: unknown; unitPrice: unknown }[] }) =>
  savedOrderTotals(order, order.items.map((i) => ({ quantity: Number(i.quantityOrdered), unitPrice: Number(i.unitPrice) })));

/**
 * Sales orders: reserve on create (optionally backorder the rest), dispatch
 * from reserved stock using FIFO cost layers, and record revenue + COGS.
 */
@Injectable()
export class SalesService {
  constructor(
    private readonly tenant: TenantPrismaService,
    private readonly stock: StockService,
    private readonly audit: AuditService,
  ) {}

  async list(query: SalesListQuery) {
    const orders = await this.tenant.db.salesOrder.findMany({
      where: query.status ? { status: query.status } : undefined,
      orderBy: { createdAt: 'desc' },
      take: 200,
      include: {
        warehouse: { select: { id: true, name: true } },
        _count: { select: { items: true } },
        items: { select: { quantityOrdered: true, unitPrice: true } },
      },
    });
    return orders.map(({ items, ...order }) => ({ ...order, ...totalsOf({ ...order, items }) }));
  }

  async get(id: string) {
    const order = await this.tenant.db.salesOrder.findUnique({
      where: { id },
      include: {
        warehouse: { select: { id: true, name: true } },
        items: {
          include: { product: { select: { id: true, sku: true, name: true, unitLabel: true } } },
        },
      },
    });
    if (!order) throw Errors.notFound('Sales order');
    return { ...order, ...totalsOf(order) };
  }

  async create(input: CreateSalesOrderInput, createdById: string) {
    const organizationId = currentOrganizationId();
    const productIds = input.items.map((i) => i.productId);
    assertNoDuplicates(productIds, 'items');
    await requireWarehouse(this.tenant.db, input.warehouseId);
    await requireProducts(this.tenant.db, productIds, { activeOnly: true });
    const quantities = await toBaseQuantities(this.tenant.db, input.items.map((i) => ({ ...i, quantity: i.quantityOrdered })), 'items');

    const orderId = await this.audit.track(
      { action: 'sales.order.create', entityType: 'SalesOrder', metadata: { warehouseId: input.warehouseId, lines: input.items.length } },
      () =>
        this.tenant.db.$transaction(async (tx) => {
          const orderNumber = await nextDocumentNumber(tx, 'SO', async (start) =>
            (await tx.salesOrder.findFirst({ where: { orderNumber: { startsWith: start } }, orderBy: { orderNumber: 'desc' } }))?.orderNumber,
          );
          // The rate and the amount are saved now: a later change of the setting does not change this order (D95).
          const { taxRatePercent, taxAmount } = calculateOrderTotals(
            input.items.map((item, i) => ({ quantity: quantities[i]!, unitPrice: item.unitPrice })),
            await currentTaxRate(tx),
          );
          const order = await tx.salesOrder.create({
            data: {
              organizationId,
              warehouseId: input.warehouseId,
              orderNumber,
              customerName: input.customerName ?? '',
              customerRef: input.customerRef,
              status: 'CONFIRMED',
              note: input.note,
              taxRatePercent,
              taxAmount,
              createdById,
              confirmedAt: new Date(),
            },
          });
          await tx.salesOrderItem.createMany({
            data: input.items.map((item, i) => ({
              organizationId,
              salesOrderId: order.id,
              productId: item.productId,
              quantityOrdered: quantities[i]!,
              unitPrice: item.unitPrice,
            })),
          });

          await lockProducts(tx, productIds);
          const items = await tx.salesOrderItem.findMany({ where: { salesOrderId: order.id }, include: { product: true } });
          for (const item of items) {
            await this.reserveLine(tx, organizationId, order.warehouseId, item, input.allowBackorder ?? false);
          }
          return order.id;
        }),
    );
    return this.get(orderId);
  }

  /** Reserves what can be reserved now for lines that are still backordered. */
  async allocate(id: string) {
    const organizationId = currentOrganizationId();
    await this.audit.track({ action: 'sales.order.allocate', entityType: 'SalesOrder', entityId: id }, () =>
      this.tenant.db.$transaction(async (tx) => {
        await lockDocument(tx, 'SalesOrder', id, 'Sales order');
        const order = await tx.salesOrder.findUniqueOrThrow({ where: { id }, include: { items: { include: { product: true } } } });
        if (order.status !== 'CONFIRMED' && order.status !== 'PARTIALLY_FULFILLED') {
          throw Errors.conflict('INVALID_STATUS', 'Only open orders can get stock allocated.');
        }
        const open = order.items.filter((i) => Number(i.quantityBackordered) > 0);
        if (open.length === 0) throw Errors.conflict('NOTHING_TO_ALLOCATE', 'This order has no backordered lines.');
        await lockProducts(tx, open.map((i) => i.productId));
        for (const item of open) await this.reserveLine(tx, organizationId, order.warehouseId, item, true);
      }),
    );
    return this.get(id);
  }

  /** Kept for DRAFT orders created by older clients. */
  async confirm(id: string) {
    await this.tenant.db.$transaction(async (tx) => {
      await lockDocument(tx, 'SalesOrder', id, 'Sales order');
      const order = await tx.salesOrder.findUniqueOrThrow({ where: { id } });
      if (order.status !== 'DRAFT') throw Errors.conflict('INVALID_STATUS', 'Only DRAFT orders can be confirmed.');
      await tx.salesOrder.update({ where: { id }, data: { status: 'CONFIRMED', confirmedAt: new Date() } });
    });
    return this.get(id);
  }

  async fulfill(id: string, input: FulfillOrderInput, actorUserId: string) {
    const organizationId = currentOrganizationId();
    const lineIds = input.items.map((i) => i.salesOrderItemId);
    if (new Set(lineIds).size !== lineIds.length) {
      throw Errors.validation({ items: 'The same order line is listed more than once.' });
    }

    await this.audit.track(
      { action: 'sales.order.dispatch', entityType: 'SalesOrder', entityId: id, metadata: { lines: input.items } },
      () =>
        this.tenant.db.$transaction(async (tx) => {
          // Lock first, then read: a second dispatch of the same order waits here and sees the new numbers.
          await lockDocument(tx, 'SalesOrder', id, 'Sales order');
          const order = await tx.salesOrder.findUniqueOrThrow({ where: { id }, include: { items: true } });
          if (order.status !== 'CONFIRMED' && order.status !== 'PARTIALLY_FULFILLED') {
            throw Errors.conflict('INVALID_STATUS', 'Only confirmed or partly dispatched orders can be dispatched.');
          }
          const lines = input.items.filter((d) => d.quantityDispatched > 0);
          if (lines.length === 0) throw Errors.validation({ items: 'Enter a quantity to dispatch.' });
          const items = new Map(order.items.map((i) => [i.id, i]));
          for (const d of lines) {
            const item = items.get(d.salesOrderItemId);
            if (!item) throw Errors.validation({ items: 'A line does not belong to this order.' });
            const ready = round4(Number(item.quantityReserved) - Number(item.quantityDispatched));
            if (d.quantityDispatched > ready + 0.0001) {
              throw Errors.conflict(
                'OVER_DISPATCH',
                `Only ${ready} reserved units of this line are ready to dispatch.`,
              );
            }
          }

          await lockProducts(tx, lines.map((d) => items.get(d.salesOrderItemId)!.productId));
          for (const d of lines) {
            const item = items.get(d.salesOrderItemId)!;
            const product = await tx.product.findUniqueOrThrow({ where: { id: item.productId } });
            const issue = await this.stock.removeStock(tx, organizationId, item.productId, order.warehouseId, d.quantityDispatched, {
              type: 'SALE_DISPATCH',
              reason: 'SALE',
              quality: 'RESERVED',
              consumptionRef: item.id,
              referenceType: 'SalesOrder',
              referenceId: id,
              actorUserId,
            });
            await tx.cogsEntry.create({
              data: {
                organizationId,
                kind: 'SALE',
                salesOrderId: id,
                salesOrderItemId: item.id,
                productId: item.productId,
                warehouseId: order.warehouseId,
                quantity: d.quantityDispatched,
                revenue: round4(d.quantityDispatched * Number(item.unitPrice)),
                fifoCost: issue.fifoCost,
                wacCost: round4(d.quantityDispatched * Number(product.avgCostPerUnit)),
              },
            });
            const dispatched = round4(Number(item.quantityDispatched) + d.quantityDispatched);
            await tx.salesOrderItem.update({
              where: { id: item.id },
              data: {
                quantityDispatched: dispatched,
                status: dispatched >= Number(item.quantityOrdered) ? 'FULFILLED' : 'PARTIALLY_FULFILLED',
              },
            });
          }

          const updated = await tx.salesOrderItem.findMany({ where: { salesOrderId: id } });
          const allDone = updated.every((i) => i.status === 'FULFILLED');
          await tx.salesOrder.update({
            where: { id },
            data: { status: allDone ? 'FULFILLED' : 'PARTIALLY_FULFILLED', ...(allDone ? { fulfilledAt: new Date() } : {}) },
          });
        }),
    );
    return this.get(id);
  }

  async cancel(id: string) {
    const organizationId = currentOrganizationId();
    await this.audit.track({ action: 'sales.order.cancel', entityType: 'SalesOrder', entityId: id }, () =>
      this.tenant.db.$transaction(async (tx) => {
        await lockDocument(tx, 'SalesOrder', id, 'Sales order');
        const order = await tx.salesOrder.findUniqueOrThrow({ where: { id }, include: { items: true } });
        if (order.status === 'FULFILLED' || order.status === 'CANCELLED') {
          throw Errors.conflict('INVALID_STATUS', 'A fully dispatched or cancelled order cannot be cancelled.');
        }
        await lockProducts(tx, order.items.map((i) => i.productId));
        for (const item of order.items) {
          const stillReserved = round4(Number(item.quantityReserved) - Number(item.quantityDispatched));
          await this.stock.releaseReservation(tx, organizationId, item.productId, order.warehouseId, stillReserved);
          await tx.salesOrderItem.update({
            where: { id: item.id },
            data: {
              quantityReserved: item.quantityDispatched,
              quantityBackordered: 0,
              status: Number(item.quantityDispatched) > 0 ? item.status : 'CANCELLED',
            },
          });
        }
        await tx.salesOrder.update({ where: { id }, data: { status: 'CANCELLED' } });
      }),
    );
    return this.get(id);
  }

  /** Reserves min(still needed, reservable); without backorder a shortage is a 409. */
  private async reserveLine(
    tx: TenantTx,
    organizationId: string,
    warehouseId: string,
    item: { id: string; productId: string; quantityOrdered: unknown; quantityReserved: unknown; product: { name: string; sku: string } },
    allowBackorder: boolean,
  ) {
    const needed = round4(Number(item.quantityOrdered) - Number(item.quantityReserved));
    if (needed <= 0) return;
    const free = await this.stock.reservable(tx, organizationId, item.productId, warehouseId);
    const take = Math.min(needed, free);
    if (take < needed && !allowBackorder) {
      throw Errors.conflict(
        'INSUFFICIENT_STOCK',
        `Only ${free} of ${item.product.name} (${item.product.sku}) can be reserved, ${needed} ordered. Order less, or allow a backorder.`,
      );
    }
    if (take > 0) await this.stock.reserveStock(tx, organizationId, item.productId, warehouseId, take);
    const reserved = round4(Number(item.quantityReserved) + take);
    await tx.salesOrderItem.update({
      where: { id: item.id },
      data: { quantityReserved: reserved, quantityBackordered: round4(Number(item.quantityOrdered) - reserved) },
    });
  }
}
