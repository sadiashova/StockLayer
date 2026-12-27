import { Injectable, type OnModuleInit } from '@nestjs/common';
import { TenantPrismaService, currentOrganizationId } from '../../../core/tenancy/tenant-prisma.service.js';
import { AuditService } from '../../../core/audit/audit.service.js';
import { Errors } from '../../../core/errors/app-error.js';
import { PlanLimitService } from '../../../core/limits/plan-limit.service.js';
import { lockProducts } from '../stock/locks.js';
import { generateSku } from './sku.js';
import type { CreateCategoryInput, CreateProductInput, ProductListQuery, ProductUnitsInput, UpdateProductInput } from './products.controller.js';

const skuTaken = (sku: string) => Errors.conflict('SKU_TAKEN', `SKU "${sku}" is already in use.`, { sku: 'Already in use.' });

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
    const { search, categoryId, status, sort, dir, page, pageSize } = query;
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
        orderBy: [{ [sort]: dir }, { id: 'asc' }],
        include: {
          category: { select: { id: true, name: true } },
          units: { select: { name: true, factor: true }, orderBy: { factor: 'asc' } },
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
        units: { select: { name: true, factor: true }, orderBy: { factor: 'asc' } },
        batches: { orderBy: { expiresAt: 'asc' } },
      },
    });
    if (!product) throw Errors.notFound('Product');
    return product;
  }

  async create(input: CreateProductInput) {
    const organizationId = currentOrganizationId();

    const category = input.categoryId ? await this.ensureCategory(input.categoryId) : null;

    // createWithinLimit holds the organization row lock: creates run one after another,
    // so the check and the generated SKU cannot be overtaken by a second create.
    const created = await this.limits.createWithinLimit('products', async (tx) => {
      if (input.sku && (await tx.product.findFirst({ where: { sku: input.sku } }))) throw skuTaken(input.sku);
      const sku = input.sku || (await generateSku(tx, input.name, category?.name));
      return tx.product.create({ data: {
        organizationId,
        sku,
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
      } });
    });
    await this.audit.log({ action: 'product.create', entityType: 'Product', entityId: created.id, metadata: { sku: created.sku } });
    return created;
  }

  async update(id: string, input: UpdateProductInput) {
    const current = await this.ensureExists(id);

    if (input.sku) {
      const organizationId = currentOrganizationId();
      const conflict = await this.tenant.db.product.findFirst({
        where: {
          organizationId,
          sku: input.sku,
          NOT: { id },
        },
      });
      if (conflict) throw skuTaken(input.sku);
    }
    if (input.categoryId) await this.ensureCategory(input.categoryId);
    if (input.unitLabel && input.unitLabel !== current.unitLabel) await this.ensureBaseUnitFree(id, input.unitLabel);

    const updated = await this.tenant.db.product.update({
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
    await this.audit.log({ action: 'product.update', entityType: 'Product', entityId: id, metadata: { fields: Object.keys(input) } });
    return updated;
  }

  /**
   * Replaces the bigger units (box, carton). Old documents do not change:
   * they were already saved in base units when they were typed.
   */
  async setUnits(id: string, input: ProductUnitsInput) {
    const organizationId = currentOrganizationId();
    const names = input.units.map((u) => u.name.toLowerCase());
    if (new Set(names).size !== names.length) throw Errors.validation({ units: 'The same unit is listed more than once.' });
    await this.audit.track(
      { action: 'product.units', entityType: 'Product', entityId: id, metadata: { units: input.units } },
      () =>
        this.tenant.db.$transaction(async (tx) => {
          await lockProducts(tx, [id]);
          const product = await tx.product.findUnique({ where: { id } });
          if (!product) throw Errors.notFound('Product');
          if (names.includes(product.unitLabel.toLowerCase())) throw Errors.validation({ units: `"${product.unitLabel}" is already the base unit.` });
          await tx.productUnit.deleteMany({ where: { productId: id } });
          await tx.productUnit.createMany({ data: input.units.map((u) => ({ organizationId, productId: id, name: u.name, factor: u.factor })) });
        }),
    );
    return this.get(id);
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
    return category;
  }

  /** After the first movement the base unit is fixed: "10 pcs" must not silently become "10 carton". */
  private async ensureBaseUnitFree(id: string, unitLabel: string) {
    const used = await this.tenant.db.stockMovement.findFirst({ where: { productId: id } });
    if (used) {
      throw Errors.conflict('BASE_UNIT_IN_USE', 'This product already has stock history in its base unit. Add a bigger unit instead.', {
        unitLabel: 'Cannot be changed any more.',
      });
    }
    const units = await this.tenant.db.productUnit.findMany({ where: { productId: id } });
    if (units.some((u) => u.name.toLowerCase() === unitLabel.toLowerCase())) {
      throw Errors.validation({ unitLabel: 'This name is already used for a bigger unit.' });
    }
  }

  private async ensureExists(id: string) {
    const product = await this.tenant.db.product.findUnique({ where: { id } });
    if (!product) throw Errors.notFound('Product');
    return product;
  }
}
