import { Injectable, NotFoundException, ConflictException, type OnModuleInit } from '@nestjs/common';
import { AuditService } from '../../../core/audit/audit.service.js';
import { PlanLimitService } from '../../../core/limits/plan-limit.service.js';
import { TenantPrismaService, currentOrganizationId } from '../../../core/tenancy/tenant-prisma.service.js';
import type { CreateWarehouseInput, UpdateWarehouseInput } from './warehouses.controller.js';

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
    if (!wh) throw new NotFoundException('Warehouse not found.');
    return wh;
  }

  async create(input: CreateWarehouseInput) {
    const organizationId = currentOrganizationId();
    const existing = await this.tenant.db.warehouse.findUnique({
      where: { organizationId_code: { organizationId, code: input.code } },
    });
    if (existing) throw new ConflictException(`Warehouse code "${input.code}" is already in use.`);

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
      if (clash) throw new ConflictException(`Warehouse code "${input.code}" is already in use.`);
    }
    return this.tenant.db.warehouse.update({
      where: { id },
      data: {
        ...(input.name !== undefined && { name: input.name }),
        ...(input.code !== undefined && { code: input.code }),
        ...(input.address !== undefined && { address: input.address }),
      },
    });
  }

  async deactivate(id: string) {
    await this.ensureExists(id);

    // Block deactivation if any available stock remains
    const hasStock = await this.tenant.db.stockBalance.findFirst({
      where: { warehouseId: id, quality: 'AVAILABLE', quantity: { gt: 0 } },
    });
    if (hasStock) {
      throw new ConflictException(
        'This warehouse still has available stock. Transfer it out before deactivating.',
      );
    }

    const hasAnyStock = await this.tenant.db.stockBalance.findFirst({
      where: { warehouseId: id, quality: 'RESERVED', quantity: { gt: 0 } },
    });
    if (hasAnyStock) throw new ConflictException('This warehouse has reserved stock for open sales orders.');
    const updated = await this.tenant.db.warehouse.update({ where: { id }, data: { isActive: false } });
    await this.audit.log({ action: 'warehouse.deactivate', entityType: 'Warehouse', entityId: id });
    return updated;
  }

  private async ensureExists(id: string) {
    const wh = await this.tenant.db.warehouse.findUnique({ where: { id } });
    if (!wh) throw new NotFoundException('Warehouse not found.');
    return wh;
  }
}
