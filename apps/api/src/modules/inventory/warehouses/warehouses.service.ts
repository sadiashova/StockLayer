import { Injectable, type OnModuleInit } from '@nestjs/common';
import { AuditService } from '../../../core/audit/audit.service.js';
import { Errors } from '../../../core/errors/app-error.js';
import { PlanLimitService } from '../../../core/limits/plan-limit.service.js';
import { TenantPrismaService, currentOrganizationId } from '../../../core/tenancy/tenant-prisma.service.js';
import type { CreateWarehouseInput, UpdateWarehouseInput } from './warehouses.controller.js';

const codeTaken = (code: string) => Errors.conflict('WAREHOUSE_CODE_TAKEN', `Warehouse code "${code}" is already in use.`, { code: 'Already in use.' });

@Injectable()
export class WarehousesService implements OnModuleInit {
  constructor(
    private readonly tenant: TenantPrismaService,
    private readonly limits: PlanLimitService,
    private readonly audit: AuditService,
  ) {}

  /** Plan limit "warehouses": active warehouses use a place. */
  onModuleInit() {
    this.limits.registerCounter('warehouses', (tx) => tx.warehouse.count({ where: { isActive: true } }));
  }

  list() {
    return this.tenant.db.warehouse.findMany({
      where: { isActive: true },
      orderBy: { name: 'asc' },
      include: {
        _count: { select: { stockBalances: true } },
      },
    });
  }

  async get(id: string) {
    const wh = await this.tenant.db.warehouse.findUnique({
      where: { id },
      include: {
        bins: { orderBy: { code: 'asc' } },
        stockBalances: {
          include: { product: { select: { id: true, sku: true, name: true, unitLabel: true } } },
          orderBy: { product: { name: 'asc' } },
        },
      },
    });
    if (!wh) throw Errors.notFound('Warehouse');
    return wh;
  }

  async create(input: CreateWarehouseInput) {
    const organizationId = currentOrganizationId();
    const existing = await this.tenant.db.warehouse.findUnique({
      where: { organizationId_code: { organizationId, code: input.code } },
    });
    if (existing) throw codeTaken(input.code);

    const created = await this.limits.createWithinLimit('warehouses', (tx) =>
      tx.warehouse.create({
        data: {
          organizationId,
          name: input.name,
          code: input.code,
          address: input.address ?? '',
        },
      }),
    );
    await this.audit.log({ action: 'warehouse.create', entityType: 'Warehouse', entityId: created.id, metadata: { code: created.code } });
    return created;
  }

  async update(id: string, input: UpdateWarehouseInput) {
    await this.ensureExists(id);
    if (input.code) {
      const clash = await this.tenant.db.warehouse.findFirst({ where: { code: input.code, NOT: { id } } });
      if (clash) throw codeTaken(input.code);
    }
    const updated = await this.tenant.db.warehouse.update({
      where: { id },
      data: {
        ...(input.name !== undefined && { name: input.name }),
        ...(input.code !== undefined && { code: input.code }),
        ...(input.address !== undefined && { address: input.address }),
      },
    });
    await this.audit.log({ action: 'warehouse.update', entityType: 'Warehouse', entityId: id, metadata: { fields: Object.keys(input) } });
    return updated;
  }

  async deactivate(id: string) {
    await this.ensureExists(id);

    // Block deactivation if any available stock remains
    const hasStock = await this.tenant.db.stockBalance.findFirst({
      where: { warehouseId: id, quality: 'AVAILABLE', quantity: { gt: 0 } },
    });
    if (hasStock) {
      throw Errors.conflict(
        'WAREHOUSE_HAS_STOCK',
        'This warehouse still has available stock. Transfer it out before deactivating.',
      );
    }

    const hasAnyStock = await this.tenant.db.stockBalance.findFirst({
      where: { warehouseId: id, quality: 'RESERVED', quantity: { gt: 0 } },
    });
    if (hasAnyStock) throw Errors.conflict('WAREHOUSE_HAS_STOCK', 'This warehouse has reserved stock for open sales orders.');
    const onTheWay = await this.tenant.db.stockTransfer.findFirst({
      where: { status: { in: ['DISPATCHED', 'PARTIALLY_RECEIVED'] }, OR: [{ fromWarehouseId: id }, { toWarehouseId: id }] },
    });
    if (onTheWay) throw Errors.conflict('GOODS_IN_TRANSIT', 'Goods are still on the way from or to this warehouse. Receive or close the transfer first.');
    const updated = await this.tenant.db.warehouse.update({ where: { id }, data: { isActive: false } });
    await this.audit.log({ action: 'warehouse.deactivate', entityType: 'Warehouse', entityId: id });
    return updated;
  }

  private async ensureExists(id: string) {
    const wh = await this.tenant.db.warehouse.findUnique({ where: { id } });
    if (!wh) throw Errors.notFound('Warehouse');
    return wh;
  }
}
