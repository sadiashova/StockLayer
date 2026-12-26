import { Injectable } from '@nestjs/common';
import { AuditService } from '../../../core/audit/audit.service.js';
import { Errors } from '../../../core/errors/app-error.js';
import { TenantPrismaService, currentOrganizationId } from '../../../core/tenancy/tenant-prisma.service.js';
import { toBaseQuantities } from '../products/units.js';
import { lockDocument, lockProducts, round4 } from '../stock/locks.js';
import { assertNoDuplicates, requireProducts, requireWarehouse } from '../stock/refs.js';
import { StockService } from '../stock/stock.service.js';
import type { CloseShortInput, CreateTransferInput, ReceiveTransferInput, TransferListQuery } from './transfers.controller.js';

/**
 * Inter-warehouse transfers:
 * request -> approve (not by the requester) -> dispatch (stock and its cost
 * layers leave the source) -> receive, also in parts (layers are re-created at
 * the destination with the same cost and date) -> RECEIVED, or CLOSED_SHORT
 * with a written discrepancy when less arrived.
 */
@Injectable()
export class TransfersService {
  constructor(
    private readonly tenant: TenantPrismaService,
    private readonly stock: StockService,
    private readonly audit: AuditService,
  ) {}

  list(query: TransferListQuery) {
    return this.tenant.db.stockTransfer.findMany({
      where: query.status ? { status: query.status } : undefined,
      orderBy: { createdAt: 'desc' },
      take: 200,
      include: {
        fromWarehouse: { select: { id: true, name: true, code: true } },
        toWarehouse: { select: { id: true, name: true, code: true } },
        _count: { select: { items: true } },
      },
    });
  }

  async get(id: string) {
    const transfer = await this.tenant.db.stockTransfer.findUnique({
      where: { id },
      include: {
        fromWarehouse: { select: { id: true, name: true } },
        toWarehouse: { select: { id: true, name: true } },
        items: {
          include: { product: { select: { id: true, sku: true, name: true, unitLabel: true } } },
        },
      },
    });
    if (!transfer) throw Errors.notFound('Transfer');
    return transfer;
  }

  async create(input: CreateTransferInput, requestedById: string) {
    if (input.fromWarehouseId === input.toWarehouseId) {
      throw Errors.validation({ toWarehouseId: 'Source and destination warehouse must be different.' });
    }
    const productIds = input.items.map((i) => i.productId);
    assertNoDuplicates(productIds, 'items');
    await requireWarehouse(this.tenant.db, input.fromWarehouseId, 'Source warehouse');
    await requireWarehouse(this.tenant.db, input.toWarehouseId, 'Destination warehouse');
    await requireProducts(this.tenant.db, productIds);
    const quantities = await toBaseQuantities(this.tenant.db, input.items.map((i) => ({ ...i, quantity: i.quantityRequested })), 'items');
    const organizationId = currentOrganizationId();

    const id = await this.audit.track(
      { action: 'transfer.request', entityType: 'StockTransfer', metadata: { from: input.fromWarehouseId, to: input.toWarehouseId } },
      () =>
        this.tenant.db.$transaction(async (tx) => {
          const transfer = await tx.stockTransfer.create({
            data: {
              organizationId,
              fromWarehouseId: input.fromWarehouseId,
              toWarehouseId: input.toWarehouseId,
              status: 'PENDING_APPROVAL',
              requestedById,
              note: input.note,
            },
          });
          await tx.transferItem.createMany({
            data: input.items.map((item, i) => ({
              organizationId,
              transferId: transfer.id,
              productId: item.productId,
              quantityRequested: quantities[i]!,
            })),
          });
          return transfer.id;
        }),
    );
    return this.get(id);
  }

  async approve(id: string, approvedById: string) {
    await this.audit.track({ action: 'transfer.approve', entityType: 'StockTransfer', entityId: id }, () =>
      this.tenant.db.$transaction(async (tx) => {
        await lockDocument(tx, 'StockTransfer', id, 'Transfer');
        const transfer = await tx.stockTransfer.findUniqueOrThrow({ where: { id } });
        if (transfer.status !== 'PENDING_APPROVAL') throw Errors.conflict('INVALID_STATUS', 'Only pending transfers can be approved.');
        if (transfer.requestedById === approvedById) {
          throw Errors.forbidden('You cannot approve a transfer you requested. Ask another manager.');
        }
        await tx.stockTransfer.update({ where: { id }, data: { status: 'APPROVED', approvedById } });
      }),
    );
    return this.get(id);
  }

  async reject(id: string, actorUserId: string, note?: string) {
    await this.audit.track({ action: 'transfer.reject', entityType: 'StockTransfer', entityId: id }, () =>
      this.tenant.db.$transaction(async (tx) => {
        await lockDocument(tx, 'StockTransfer', id, 'Transfer');
        const transfer = await tx.stockTransfer.findUniqueOrThrow({ where: { id } });
        if (transfer.status !== 'PENDING_APPROVAL' && transfer.status !== 'APPROVED') {
          throw Errors.conflict('INVALID_STATUS', 'Only transfers that were not dispatched yet can be cancelled.');
        }
        await tx.stockTransfer.update({
          where: { id },
          data: { status: 'CANCELLED', closedById: actorUserId, closedAt: new Date(), discrepancyNote: note ?? null },
        });
      }),
    );
    return this.get(id);
  }

  async dispatch(id: string, actorUserId: string) {
    const organizationId = currentOrganizationId();
    await this.audit.track({ action: 'transfer.dispatch', entityType: 'StockTransfer', entityId: id }, () =>
      this.tenant.db.$transaction(async (tx) => {
        await lockDocument(tx, 'StockTransfer', id, 'Transfer');
        const transfer = await tx.stockTransfer.findUniqueOrThrow({ where: { id }, include: { items: true } });
        if (transfer.status !== 'APPROVED') throw Errors.conflict('INVALID_STATUS', 'Only approved transfers can be dispatched.');
        await lockProducts(tx, transfer.items.map((i) => i.productId));

        for (const item of transfer.items) {
          await this.stock.removeStock(tx, organizationId, item.productId, transfer.fromWarehouseId, Number(item.quantityRequested), {
            type: 'TRANSFER_OUT',
            reason: 'TRANSFER_OUT',
            consumptionRef: item.id,
            toWarehouseId: transfer.toWarehouseId,
            referenceType: 'StockTransfer',
            referenceId: id,
            actorUserId,
          });
          await tx.transferItem.update({ where: { id: item.id }, data: { quantityDispatched: item.quantityRequested } });
        }
        await tx.stockTransfer.update({ where: { id }, data: { status: 'DISPATCHED', dispatchedAt: new Date() } });
      }),
    );
    return this.get(id);
  }

  async receive(id: string, input: ReceiveTransferInput, actorUserId: string) {
    const organizationId = currentOrganizationId();
    const lineIds = input.items.map((i) => i.transferItemId);
    if (new Set(lineIds).size !== lineIds.length) throw Errors.validation({ items: 'The same line is listed more than once.' });

    await this.audit.track(
      { action: 'transfer.receive', entityType: 'StockTransfer', entityId: id, metadata: { lines: input.items } },
      () =>
        this.tenant.db.$transaction(async (tx) => {
          await lockDocument(tx, 'StockTransfer', id, 'Transfer');
          const transfer = await tx.stockTransfer.findUniqueOrThrow({ where: { id }, include: { items: true } });
          if (transfer.status !== 'DISPATCHED' && transfer.status !== 'PARTIALLY_RECEIVED') {
            throw Errors.conflict('INVALID_STATUS', 'Only dispatched transfers can be received.');
          }
          const items = new Map(transfer.items.map((i) => [i.id, i]));
          const lines = input.items.filter((r) => r.quantityReceived > 0);
          if (lines.length === 0) throw Errors.validation({ items: 'Enter a quantity that arrived.' });
          for (const r of lines) {
            const item = items.get(r.transferItemId);
            if (!item) throw Errors.validation({ items: 'A line does not belong to this transfer.' });
            const open = round4(Number(item.quantityDispatched) - Number(item.quantityReceived));
            if (r.quantityReceived > open + 0.0001) {
              throw Errors.conflict('OVER_RECEIPT', `Only ${open} units of this line are still on the way.`);
            }
          }

          await lockProducts(tx, lines.map((r) => items.get(r.transferItemId)!.productId));
          for (const r of lines) {
            const item = items.get(r.transferItemId)!;
            const slices = await this.stock.restoreConsumptions(tx, 'TRANSFER_OUT', item.id, r.quantityReceived);
            await this.stock.addStock(tx, organizationId, item.productId, transfer.toWarehouseId, r.quantityReceived, {
              type: 'TRANSFER_IN',
              layers: slices.map((s) => ({ ...s, source: 'TRANSFER_IN' as const, sourceRefId: item.id })),
              referenceType: 'StockTransfer',
              referenceId: id,
              note: r.note,
              actorUserId,
            });
            await tx.transferItem.update({
              where: { id: item.id },
              data: { quantityReceived: round4(Number(item.quantityReceived) + r.quantityReceived) },
            });
          }

          const updated = await tx.transferItem.findMany({ where: { transferId: id } });
          const allReceived = updated.every((i) => Number(i.quantityReceived) >= Number(i.quantityDispatched));
          await tx.stockTransfer.update({ where: { id }, data: { status: allReceived ? 'RECEIVED' : 'PARTIALLY_RECEIVED' } });
        }),
    );
    return this.get(id);
  }

  /** Closes a transfer where less arrived than was sent; the missing units are recorded as a discrepancy. */
  async closeShort(id: string, input: CloseShortInput, actorUserId: string) {
    await this.audit.track(
      { action: 'transfer.close_short', entityType: 'StockTransfer', entityId: id, metadata: { note: input.note } },
      () =>
        this.tenant.db.$transaction(async (tx) => {
          await lockDocument(tx, 'StockTransfer', id, 'Transfer');
          const transfer = await tx.stockTransfer.findUniqueOrThrow({ where: { id }, include: { items: true } });
          if (transfer.status !== 'DISPATCHED' && transfer.status !== 'PARTIALLY_RECEIVED') {
            throw Errors.conflict('INVALID_STATUS', 'Only dispatched transfers that are not fully received can be closed short.');
          }
          for (const item of transfer.items) {
            const missing = round4(Number(item.quantityDispatched) - Number(item.quantityReceived));
            await tx.transferItem.update({ where: { id: item.id }, data: { quantityDiscrepancy: Math.max(0, missing) } });
          }
          await tx.stockTransfer.update({
            where: { id },
            data: { status: 'CLOSED_SHORT', closedById: actorUserId, closedAt: new Date(), discrepancyNote: input.note },
          });
        }),
    );
    return this.get(id);
  }
}
