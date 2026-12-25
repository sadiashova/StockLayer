import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { TenantPrismaService, currentOrganizationId } from '../../../core/tenancy/tenant-prisma.service.js';
import { StockService } from '../stock/stock.service.js';
import type { CreateSalesOrderInput, FulfillOrderInput } from './sales.controller.js';

@Injectable()
export class SalesService {
  constructor(
    private readonly tenant: TenantPrismaService,
    private readonly stock: StockService,
  ) {}

  list(status?: string) {
    return this.tenant.db.salesOrder.findMany({
      where: status ? { status: status as never } : undefined,
      orderBy: { createdAt: 'desc' },
      include: {
        warehouse: { select: { id: true, name: true } },
        _count: { select: { items: true } },
      },
    });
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
    if (!order) throw new NotFoundException('Sales order not found.');
    return order;
  }

  async create(input: CreateSalesOrderInput, createdById: string) {
    const organizationId = currentOrganizationId();
    const orderNumber = await this.generateOrderNumber(organizationId);

    // Reserve stock for each item inside a transaction (prevents overselling)
    return this.tenant.db.$transaction(async (tx) => {
      const order = await tx.salesOrder.create({
        data: {
          organizationId,
          warehouseId: input.warehouseId,
          orderNumber,
          customerName: input.customerName ?? '',
          customerRef: input.customerRef,
          status: 'CONFIRMED',
          note: input.note,
          createdById,
          confirmedAt: new Date(),
          items: {
            create: input.items.map((item) => ({
              productId: item.productId,
              quantityOrdered: item.quantityOrdered,
              quantityReserved: 0,
              quantityDispatched: 0,
              unitPrice: item.unitPrice,
              status: 'PENDING',
            })),
          },
        },
        include: { items: true },
      });

      // Reserve stock for each line
      for (const item of order.items) {
        await this.stock.reserveStock(
          tx,
          organizationId,
          item.productId,
          input.warehouseId,
          Number(item.quantityOrdered),
          order.id,
        );

        await tx.salesOrderItem.update({
          where: { id: item.id },
          data: { quantityReserved: item.quantityOrdered },
        });
      }

      return order;
    });
  }

  async confirm(id: string, actorUserId: string) {
    const order = await this.tenant.db.salesOrder.findUnique({ where: { id } });
    if (!order) throw new NotFoundException('Sales order not found.');
    if (order.status !== 'DRAFT') {
      throw new BadRequestException('Only DRAFT orders can be confirmed.');
    }
    return this.tenant.db.salesOrder.update({
      where: { id },
      data: { status: 'CONFIRMED', confirmedAt: new Date() },
    });
  }

  async fulfill(id: string, input: FulfillOrderInput, actorUserId: string) {
    const order = await this.tenant.db.salesOrder.findUnique({
      where: { id },
      include: { items: true },
    });
    if (!order) throw new NotFoundException('Sales order not found.');
    if (order.status !== 'CONFIRMED' && order.status !== 'PARTIALLY_FULFILLED') {
      throw new BadRequestException('Only CONFIRMED or PARTIALLY_FULFILLED orders can be fulfilled.');
    }

    const organizationId = currentOrganizationId();

    await this.tenant.db.$transaction(async (tx) => {
      for (const dispatch of input.items) {
        const item = order.items.find((i) => i.id === dispatch.salesOrderItemId);
        if (!item) continue;

        const remaining = Number(item.quantityReserved) - Number(item.quantityDispatched);
        if (dispatch.quantityDispatched > remaining) {
          throw new BadRequestException(
            `Cannot dispatch more than reserved for item ${dispatch.salesOrderItemId}. Remaining: ${remaining}.`,
          );
        }

        // Deduct from RESERVED balance
        const reservedBalance = await tx.stockBalance.findFirst({
          where: {
            organizationId,
            productId: item.productId,
            warehouseId: order.warehouseId,
            quality: 'RESERVED',
          },
        });
        if (reservedBalance) {
          await tx.stockBalance.update({
            where: { id: reservedBalance.id },
            data: { quantity: { decrement: dispatch.quantityDispatched } },
          });
        }

        await tx.stockMovement.create({
          data: {
            organizationId,
            productId: item.productId,
            warehouseId: order.warehouseId,
            type: 'SALE_DISPATCH',
            quality: 'RESERVED',
            quantityChange: -dispatch.quantityDispatched,
            balanceAfter: Math.max(0, Number(reservedBalance?.quantity ?? 0) - dispatch.quantityDispatched),
            referenceType: 'SalesOrder',
            referenceId: id,
            actorUserId,
          },
        });

        const newDispatched = Number(item.quantityDispatched) + dispatch.quantityDispatched;
        const isFulfilled = newDispatched >= Number(item.quantityOrdered);

        await tx.salesOrderItem.update({
          where: { id: item.id },
          data: {
            quantityDispatched: newDispatched,
            status: isFulfilled ? 'FULFILLED' : 'PARTIALLY_FULFILLED',
          },
        });
      }

      // Recalculate order status
      const updatedItems = await tx.salesOrderItem.findMany({ where: { salesOrderId: id } });
      const allFulfilled = updatedItems.every((i) => i.status === 'FULFILLED');
      const anyFulfilled = updatedItems.some(
        (i) => i.status === 'FULFILLED' || i.status === 'PARTIALLY_FULFILLED',
      );

      await tx.salesOrder.update({
        where: { id },
        data: {
          status: allFulfilled ? 'FULFILLED' : anyFulfilled ? 'PARTIALLY_FULFILLED' : 'CONFIRMED',
          ...(allFulfilled ? { fulfilledAt: new Date() } : {}),
        },
      });
    });

    return this.get(id);
  }

  async cancel(id: string, actorUserId: string) {
    const order = await this.tenant.db.salesOrder.findUnique({
      where: { id },
      include: { items: true },
    });
    if (!order) throw new NotFoundException('Sales order not found.');
    if (order.status === 'FULFILLED' || order.status === 'CANCELLED') {
      throw new BadRequestException('Cannot cancel a FULFILLED or already CANCELLED order.');
    }

    const organizationId = currentOrganizationId();

    await this.tenant.db.$transaction(async (tx) => {
      // Release reserved stock back to available
      for (const item of order.items) {
        const stillReserved = Number(item.quantityReserved) - Number(item.quantityDispatched);
        if (stillReserved > 0) {
          const reservedBalance = await tx.stockBalance.findFirst({
            where: {
              organizationId,
              productId: item.productId,
              warehouseId: order.warehouseId,
              quality: 'RESERVED',
            },
          });
          const availableBalance = await tx.stockBalance.findFirst({
            where: {
              organizationId,
              productId: item.productId,
              warehouseId: order.warehouseId,
              quality: 'AVAILABLE',
            },
          });

          if (reservedBalance) {
            await tx.stockBalance.update({
              where: { id: reservedBalance.id },
              data: { quantity: { decrement: stillReserved } },
            });
          }
          if (availableBalance) {
            await tx.stockBalance.update({
              where: { id: availableBalance.id },
              data: { quantity: { increment: stillReserved } },
            });
          }
        }
      }

      await tx.salesOrder.update({
        where: { id },
        data: { status: 'CANCELLED' },
      });
    });

    return this.get(id);
  }

  private async generateOrderNumber(organizationId: string): Promise<string> {
    const year = new Date().getFullYear();
    const count = await this.tenant.db.salesOrder.count();
    return `SO-${year}-${String(count + 1).padStart(5, '0')}`;
  }
}
