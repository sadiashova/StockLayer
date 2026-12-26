import { Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import { TenantPrismaService, currentOrganizationId } from '../../../core/tenancy/tenant-prisma.service.js';
import { Errors } from '../../../core/errors/app-error.js';
import type { CreateProductInput, UpdateProductInput, ProductListQuery } from './products.controller.js';

@Injectable()
export class ProductsService {
  constructor(private readonly tenant: TenantPrismaService) {}

  async list(query: ProductListQuery) {
    const { search, categoryId, status, page, pageSize } = query;
    const skip = (page - 1) * pageSize;

    const where = {
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: 'insensitive' as const } },
              { sku: { contains: search, mode: 'insensitive' as const } },
              { barcode: { contains: search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
      ...(categoryId ? { categoryId } : {}),
      ...(status ? { status } : {}),
    };

    const [items, total] = await Promise.all([
      this.tenant.db.product.findMany({
        where,
        skip,
        take: pageSize,
        orderBy: { name: 'asc' },
        include: {
          category: { select: { id: true, name: true } },
          stockBalances: {
            select: { warehouseId: true, quality: true, quantity: true },
          },
        },
      }),
      this.tenant.db.product.count({ where }),
    ]);

    return { items, total, page, pageSize, totalPages: Math.ceil(total / pageSize) };
  }

  async get(id: string) {
    const product = await this.tenant.db.product.findUnique({
      where: { id },
      include: {
        category: { select: { id: true, name: true } },
        stockBalances: {
          include: { warehouse: { select: { id: true, name: true, code: true } } },
        },
        batches: { orderBy: { expiresAt: 'asc' } },
      },
    });
    if (!product) throw new NotFoundException('Product not found.');
    return product;
  }

  async create(input: CreateProductInput) {
    const organizationId = currentOrganizationId();

    // SKU must be unique within the organization
    const existing = await this.tenant.db.product.findUnique({
      where: { organizationId_sku: { organizationId, sku: input.sku } },
    });
    if (existing) throw new ConflictException(`SKU "${input.sku}" is already in use.`);

    return this.tenant.db.product.create({
      data: {
        organizationId,
        sku: input.sku,
        name: input.name,
        description: input.description ?? '',
        categoryId: input.categoryId,
        unitLabel: input.unitLabel ?? 'pcs',
        unitFactor: input.unitFactor ?? 1,
        barcode: input.barcode,
        imageUrl: input.imageUrl,
        minStockLevel: input.minStockLevel ?? 0,
        maxStockLevel: input.maxStockLevel ?? 0,
        hasExpiry: input.hasExpiry ?? false,
        hasBatch: input.hasBatch ?? false,
      },
    });
  }

  async update(id: string, input: UpdateProductInput) {
    await this.ensureExists(id);

    if (input.sku) {
      const organizationId = currentOrganizationId();
      const conflict = await this.tenant.db.product.findFirst({
        where: {
          organizationId,
          sku: input.sku,
          NOT: { id },
        },
      });
      if (conflict) throw new ConflictException(`SKU "${input.sku}" is already in use.`);
    }

    return this.tenant.db.product.update({
      where: { id },
      data: {
        ...(input.sku !== undefined && { sku: input.sku }),
        ...(input.name !== undefined && { name: input.name }),
        ...(input.description !== undefined && { description: input.description }),
        ...(input.categoryId !== undefined && { categoryId: input.categoryId }),
        ...(input.unitLabel !== undefined && { unitLabel: input.unitLabel }),
        ...(input.unitFactor !== undefined && { unitFactor: input.unitFactor }),
        ...(input.barcode !== undefined && { barcode: input.barcode }),
        ...(input.imageUrl !== undefined && { imageUrl: input.imageUrl }),
        ...(input.minStockLevel !== undefined && { minStockLevel: input.minStockLevel }),
        ...(input.maxStockLevel !== undefined && { maxStockLevel: input.maxStockLevel }),
        ...(input.hasExpiry !== undefined && { hasExpiry: input.hasExpiry }),
        ...(input.hasBatch !== undefined && { hasBatch: input.hasBatch }),
      },
    });
  }

  async setStatus(id: string, status: 'ACTIVE' | 'INACTIVE' | 'DISCONTINUED') {
    await this.ensureExists(id);
    return this.tenant.db.product.update({ where: { id }, data: { status } });
  }

  async remove(id: string) {
    await this.ensureExists(id);

    const hasMovements = await this.tenant.db.stockMovement.findFirst({
      where: { productId: id },
    });
    if (hasMovements) {
      throw Errors.conflict('Cannot delete a product that has stock movements. Set it to DISCONTINUED instead.');
    }

    await this.tenant.db.product.delete({ where: { id } });
  }

  private async ensureExists(id: string) {
    const product = await this.tenant.db.product.findUnique({ where: { id } });
    if (!product) throw new NotFoundException('Product not found.');
    return product;
  }
}
