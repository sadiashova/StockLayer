import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { TenantPrismaService, currentOrganizationId } from '../../../core/tenancy/tenant-prisma.service.js';
import { StockService } from '../stock/stock.service.js';
import type { CreateTransferInput, ReceiveTransferInput } from './transfers.controller.js';

@Injectable()
export class TransfersService {
  constructor(
    private readonly tenant: TenantPrismaService,
    private readonly stock: StockService,
  ) {}

  list(status?: string) {
    return this.tenant.db.stockTransfer.findMany({
      where: status ? { status: status as never } : undefined,
      orderBy: { createdAt: 'desc' },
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
    if (!transfer) throw new NotFoundException('Transfer not found.');
    return transfer;
  }

  async create(input: CreateTransferInput, requestedById: string) {
    if (input.fromWarehouseId === input.toWarehouseId) {
      throw new BadRequestException('Source and destination warehouse must be different.');
    }

    const organizationId = currentOrganizationId();
    return this.tenant.db.stockTransfer.create({
      data: {
        organizationId,
        fromWarehouseId: input.fromWarehouseId,
        toWarehouseId: input.toWarehouseId,
        status: 'PENDING_APPROVAL',
        requestedById,
        note: input.note,
        items: {
          create: input.items.map((item) => ({
            productId: item.productId,
            quantityRequested: item.quantityRequested,
          })),
        },
      },
      include: { items: true },
    });
  }

  async approve(id: string, approvedById: string) {
    const transfer = await this.ensureStatus(id, 'PENDING_APPROVAL');
    return this.tenant.db.stockTransfer.update({
      where: { id },
      data: { status: 'APPROVED', approvedById },
    });
  }

  async dispatch(id: string, actorUserId: string) {
    const transfer = await this.tenant.db.stockTransfer.findUnique({
      where: { id },
      include: { items: true },
    });
    if (!transfer) throw new NotFoundException('Transfer not found.');
    if (transfer.status !== 'APPROVED') {
      throw new BadRequestException('Only APPROVED transfers can be dispatched.');
    }

    const organizationId = currentOrganizationId();

    await this.tenant.db.$transaction(async (tx) => {
      for (const item of transfer.items) {
        await this.stock.removeStock(
          tx,
          organizationId,
          item.productId,
          transfer.fromWarehouseId,
          Number(item.quantityRequested),
          {
            type: 'TRANSFER_OUT',
            toWarehouseId: transfer.toWarehouseId,
            referenceType: 'StockTransfer',
            referenceId: id,
            actorUserId,
          },
        );

        await tx.transferItem.update({
          where: { id: item.id },
          data: { quantityDispatched: item.quantityRequested },
        });
      }

      await tx.stockTransfer.update({
        where: { id },
        data: { status: 'DISPATCHED', dispatchedAt: new Date() },
      });
    });

    return this.get(id);
  }

  async receive(id: string, input: ReceiveTransferInput, actorUserId: string) {
    const transfer = await this.tenant.db.stockTransfer.findUnique({
      where: { id },
      include: { items: true },
    });
    if (!transfer) throw new NotFoundException('Transfer not found.');
    if (transfer.status !== 'DISPATCHED' && transfer.status !== 'PARTIALLY_RECEIVED') {
      throw new BadRequestException('Only DISPATCHED or PARTIALLY_RECEIVED transfers can be received.');
    }

    const organizationId = currentOrganizationId();

    await this.tenant.db.$transaction(async (tx) => {
      for (const receipt of input.items) {
        const transferItem = transfer.items.find((i) => i.id === receipt.transferItemId);
        if (!transferItem) continue;

        const alreadyReceived = Number(transferItem.quantityReceived);
        const dispatched = Number(transferItem.quantityDispatched);
        const remaining = dispatched - alreadyReceived;

        if (receipt.quantityReceived > remaining) {
          throw new BadRequestException(
            `Cannot receive more than dispatched. Remaining for item ${receipt.transferItemId}: ${remaining}.`,
          );
        }

        const discrepancy = remaining - receipt.quantityReceived;

        await tx.transferItem.update({
          where: { id: receipt.transferItemId },
          data: {
            quantityReceived: alreadyReceived + receipt.quantityReceived,
            quantityDiscrepancy: discrepancy,
          },
        });

        if (receipt.quantityReceived > 0) {
          await this.stock.addStock(
            tx,
            organizationId,
            transferItem.productId,
            transfer.toWarehouseId,
            receipt.quantityReceived,
            {
              type: 'TRANSFER_IN',
              referenceType: 'StockTransfer',
              referenceId: id,
              note: receipt.note,
              actorUserId,
            },
          );
        }
      }

      // Determine new status
      const updatedItems = await tx.transferItem.findMany({ where: { transferId: id } });
      const allReceived = updatedItems.every(
        (i) => Number(i.quantityReceived) >= Number(i.quantityDispatched),
      );

      await tx.stockTransfer.update({
        where: { id },
        data: { status: allReceived ? 'RECEIVED' : 'PARTIALLY_RECEIVED' },
      });
    });

    return this.get(id);
  }

  private async ensureStatus(id: string, expectedStatus: string) {
    const transfer = await this.tenant.db.stockTransfer.findUnique({ where: { id } });
    if (!transfer) throw new NotFoundException('Transfer not found.');
    if (transfer.status !== expectedStatus) {
      throw new BadRequestException(`Transfer must be in ${expectedStatus} status.`);
    }
    return transfer;
  }
}
