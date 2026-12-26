import { Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import { TenantPrismaService, currentOrganizationId } from '../../../core/tenancy/tenant-prisma.service.js';
import type { CreateWarehouseInput, UpdateWarehouseInput } from './warehouses.controller.js';

@Injectable()
export class WarehousesService {
  constructor(private readonly tenant: TenantPrismaService) {}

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

    return this.tenant.db.warehouse.create({
      data: {
        organizationId,
        name: input.name,
        code: input.code,
        address: input.address ?? '',
      },
    });
  }

  async update(id: string, input: UpdateWarehouseInput) {
    await this.ensureExists(id);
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

    return this.tenant.db.warehouse.update({ where: { id }, data: { isActive: false } });
  }

  private async ensureExists(id: string) {
    const wh = await this.tenant.db.warehouse.findUnique({ where: { id } });
    if (!wh) throw new NotFoundException('Warehouse not found.');
    return wh;
  }
}
