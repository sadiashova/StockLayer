import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { TenantPrismaService, currentOrganizationId } from '../../../core/tenancy/tenant-prisma.service.js';
import { StockService } from '../stock/stock.service.js';
import type { CreateReconciliationInput } from './reconciliation.controller.js';

@Injectable()
export class ReconciliationService {
  constructor(
    private readonly tenant: TenantPrismaService,
    private readonly stock: StockService,
  ) {}

  list() {
    return this.tenant.db.stockReconciliation.findMany({
      orderBy: { createdAt: 'desc' },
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
        lines: {
          include: {
            reconciliation: false,
          },
        },
      },
    });
    if (!rec) throw new NotFoundException('Reconciliation not found.');
    return rec;
  }

  async create(input: CreateReconciliationInput, createdById: string) {
    const organizationId = currentOrganizationId();

    // Snapshot current system quantities for each product in this warehouse
    const productIds = input.lines.map((l) => l.productId);
    const balances = await this.tenant.db.stockBalance.findMany({
      where: {
        warehouseId: input.warehouseId,
        productId: { in: productIds },
        quality: 'AVAILABLE',
      },
    });

    const balanceMap = new Map(balances.map((b) => [b.productId, Number(b.quantity)]));

    return this.tenant.db.stockReconciliation.create({
      data: {
        organizationId,
        warehouseId: input.warehouseId,
        status: 'PENDING_APPROVAL',
        note: input.note,
        createdById,
        lines: {
          create: input.lines.map((line) => {
            const systemQty = balanceMap.get(line.productId) ?? 0;
            const variance = line.countedQuantity - systemQty;
            return {
              productId: line.productId,
              systemQuantity: systemQty,
              countedQuantity: line.countedQuantity,
              variance,
              note: line.note,
            };
          }),
        },
      },
      include: { lines: true },
    });
  }

  async approve(id: string, approvedById: string) {
    const rec = await this.tenant.db.stockReconciliation.findUnique({
      where: { id },
      include: { lines: true },
    });
    if (!rec) throw new NotFoundException('Reconciliation not found.');
    if (rec.status !== 'PENDING_APPROVAL') {
      throw new BadRequestException('Only PENDING_APPROVAL reconciliations can be approved.');
    }

    const organizationId = currentOrganizationId();

    await this.tenant.db.$transaction(async (tx) => {
      for (const line of rec.lines) {
        const variance = Number(line.variance);
        if (variance === 0) continue;

        const balance = await tx.stockBalance.findFirst({
          where: {
            organizationId,
            productId: line.productId,
            warehouseId: rec.warehouseId,
            quality: 'AVAILABLE',
          },
        });

        const currentQty = balance ? Number(balance.quantity) : 0;
        const newQty = currentQty + variance;

        if (balance) {
          await tx.stockBalance.update({
            where: { id: balance.id },
            data: { quantity: newQty },
          });
        } else if (variance > 0) {
          await tx.stockBalance.create({
            data: {
              organizationId,
              productId: line.productId,
              warehouseId: rec.warehouseId,
              quality: 'AVAILABLE',
              quantity: newQty,
            },
          });
        }

        await tx.stockMovement.create({
          data: {
            organizationId,
            productId: line.productId,
            warehouseId: rec.warehouseId,
            type: 'RECONCILIATION',
            quality: 'AVAILABLE',
            quantityChange: variance,
            balanceAfter: newQty,
            referenceType: 'StockReconciliation',
            referenceId: id,
            actorUserId: approvedById,
            note: line.note ?? 'Reconciliation adjustment',
          },
        });
      }

      await tx.stockReconciliation.update({
        where: { id },
        data: { status: 'APPROVED', approvedById, approvedAt: new Date() },
      });
    });

    return this.get(id);
  }

  async reject(id: string) {
    const rec = await this.tenant.db.stockReconciliation.findUnique({ where: { id } });
    if (!rec) throw new NotFoundException('Reconciliation not found.');
    if (rec.status !== 'PENDING_APPROVAL') {
      throw new BadRequestException('Only PENDING_APPROVAL reconciliations can be rejected.');
    }
    return this.tenant.db.stockReconciliation.update({
      where: { id },
      data: { status: 'REJECTED' },
    });
  }
}
