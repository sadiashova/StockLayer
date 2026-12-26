import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { TenantPrismaService, currentOrganizationId } from '../../../core/tenancy/tenant-prisma.service.js';
import { StockService } from '../stock/stock.service.js';
import type { CreateReturnInput, InspectReturnInput } from './returns.controller.js';

@Injectable()
export class ReturnsService {
  constructor(
    private readonly tenant: TenantPrismaService,
    private readonly stock: StockService,
  ) {}

  list() {
    return this.tenant.db.productReturn.findMany({
      orderBy: { createdAt: 'desc' },
      include: { _count: { select: { items: true } } },
    });
  }

  async get(id: string) {
    const ret = await this.tenant.db.productReturn.findUnique({
      where: { id },
      include: {
        items: {
          include: { product: { select: { id: true, sku: true, name: true } } },
        },
      },
    });
    if (!ret) throw new NotFoundException('Return not found.');
    return ret;
  }

  async create(input: CreateReturnInput, createdById: string) {
    const organizationId = currentOrganizationId();
    const returnNumber = await this.generateReturnNumber();

    return this.tenant.db.productReturn.create({
      data: {
        organizationId,
        salesOrderId: input.salesOrderId,
        warehouseId: input.warehouseId,
        returnNumber,
        note: input.note,
        createdById,
        items: {
          create: input.items.map((item) => ({
            productId: item.productId,
            quantityReturned: item.quantityReturned,
            note: item.note,
          })),
        },
      },
      include: { items: true },
    });
  }

  async inspect(id: string, input: InspectReturnInput, actorUserId: string) {
    const ret = await this.tenant.db.productReturn.findUnique({
      where: { id },
      include: { items: true },
    });
    if (!ret) throw new NotFoundException('Return not found.');
    if (ret.status !== 'REQUESTED') {
      throw new BadRequestException('Only REQUESTED returns can be inspected.');
    }
    if (!ret.warehouseId) {
      throw new BadRequestException('Return has no warehouse assigned.');
    }

    const organizationId = currentOrganizationId();

    await this.tenant.db.$transaction(async (tx) => {
      for (const inspection of input.items) {
        const item = ret.items.find((i) => i.id === inspection.returnItemId);
        if (!item) continue;

        await tx.returnItem.update({
          where: { id: inspection.returnItemId },
          data: { disposition: inspection.disposition, note: inspection.note },
        });

        // Add back to stock based on disposition
        if (inspection.disposition === 'AVAILABLE') {
          await this.stock.addStock(
            tx,
            organizationId,
            item.productId,
            ret.warehouseId!,
            Number(item.quantityReturned),
            {
              type: 'RETURN_RESTOCK',
              referenceType: 'ProductReturn',
              referenceId: id,
              actorUserId,
            },
          );
        } else {
          // DAMAGED or QUARANTINED — record a movement but put in special quality bucket
          await tx.stockBalance.upsert({
            where: {
              organizationId_productId_warehouseId_quality: {
                organizationId,
                productId: item.productId,
                warehouseId: ret.warehouseId!,
                quality: inspection.disposition,
              },
            },
            create: {
              organizationId,
              productId: item.productId,
              warehouseId: ret.warehouseId!,
              quality: inspection.disposition,
              quantity: Number(item.quantityReturned),
            },
            update: {
              quantity: { increment: Number(item.quantityReturned) },
            },
          });

          await tx.stockMovement.create({
            data: {
              organizationId,
              productId: item.productId,
              warehouseId: ret.warehouseId!,
              type: 'RETURN_DAMAGED',
              quality: inspection.disposition as never,
              quantityChange: Number(item.quantityReturned),
              balanceAfter: Number(item.quantityReturned),
              referenceType: 'ProductReturn',
              referenceId: id,
              actorUserId,
            },
          });
        }
      }

      await tx.productReturn.update({
        where: { id },
        data: { status: 'INSPECTED', inspectedAt: new Date() },
      });
    });

    return this.get(id);
  }

  private async generateReturnNumber(): Promise<string> {
    const year = new Date().getFullYear();
    const count = await this.tenant.db.productReturn.count();
    return `RET-${year}-${String(count + 1).padStart(5, '0')}`;
  }
}
