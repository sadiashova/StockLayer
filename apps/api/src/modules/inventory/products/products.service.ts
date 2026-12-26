import { Injectable, NotFoundException, ConflictException, type OnModuleInit } from '@nestjs/common';
import { TenantPrismaService, currentOrganizationId } from '../../../core/tenancy/tenant-prisma.service.js';
import { AuditService } from '../../../core/audit/audit.service.js';
import { Errors } from '../../../core/errors/app-error.js';
import { PlanLimitService } from '../../../core/limits/plan-limit.service.js';
import type { CreateCategoryInput, CreateProductInput, UpdateProductInput, ProductListQuery } from './products.controller.js';

@Injectable()
export class ProductsService implements OnModuleInit {
  constructor(
    private readonly tenant: TenantPrismaService,
    private readonly limits: PlanLimitService,
    private readonly audit: AuditService,
  ) {}

  /** Plan limit "products": every product that is not discontinued uses a place. */
  onModuleInit() {
    this.limits.registerCounter('products', (tx) => tx.product.count({ where: { status: { not: 'DISCONTINUED' } } }));
  }

  async categories() {
    const items = await this.tenant.db.category.findMany({
      orderBy: { name: 'asc' },
      select: { id: true, name: true, description: true, parentId: true },
    });
    return { items };
  }

  async createCategory(input: CreateCategoryInput) {
    const organizationId = currentOrganizationId();
    if (input.parentId) {
      const parent = await this.tenant.db.category.findUnique({ where: { id: input.parentId } });
      if (!parent) throw Errors.notFound('Parent category');
    }
    const clash = await this.tenant.db.category.findFirst({ where: { name: input.name, parentId: input.parentId ?? null } });
    if (clash) throw Errors.conflict('CATEGORY_EXISTS', `Category "${input.name}" already exists.`, { name: 'Already exists.' });
    return this.tenant.db.category.create({
      data: { organizationId, name: input.name, description: input.description ?? '', parentId: input.parentId ?? null },
    });
  }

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
    if (input.categoryId) await this.ensureCategory(input.categoryId);

    const created = await this.limits.createWithinLimit('products', (tx) => tx.product.create({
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
    }));
    await this.audit.log({ action: 'product.create', entityType: 'Product', entityId: created.id, metadata: { sku: created.sku } });
    return created;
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
    if (input.categoryId) await this.ensureCategory(input.categoryId);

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
    const product = await this.ensureExists(id);
    // Bringing a discontinued product back takes a plan place again.
    const updated =
      product.status === 'DISCONTINUED' && status !== 'DISCONTINUED'
        ? await this.limits.createWithinLimit('products', (tx) => tx.product.update({ where: { id }, data: { status } }))
        : await this.tenant.db.product.update({ where: { id }, data: { status } });
    await this.audit.log({ action: 'product.status', entityType: 'Product', entityId: id, metadata: { from: product.status, to: status } });
    return updated;
  }

  async remove(id: string) {
    await this.ensureExists(id);

    const hasMovements = await this.tenant.db.stockMovement.findFirst({
      where: { productId: id },
    });
    if (hasMovements) {
      throw Errors.conflict('PRODUCT_IN_USE', 'Cannot delete a product that has stock movements. Set it to DISCONTINUED instead.');
    }

    await this.tenant.db.product.delete({ where: { id } });
    await this.audit.log({ action: 'product.delete', entityType: 'Product', entityId: id });
  }

  private async ensureCategory(id: string) {
    const category = await this.tenant.db.category.findUnique({ where: { id } });
    if (!category) throw Errors.notFound('Category');
  }

  private async ensureExists(id: string) {
    const product = await this.tenant.db.product.findUnique({ where: { id } });
    if (!product) throw new NotFoundException('Product not found.');
    return product;
  }
}
