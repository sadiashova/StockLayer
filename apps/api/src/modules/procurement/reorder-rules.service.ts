import { Injectable } from '@nestjs/common';
import { AuditService } from '../../core/audit/audit.service.js';
import { Errors } from '../../core/errors/app-error.js';
import { TenantPrismaService, currentOrganizationId } from '../../core/tenancy/tenant-prisma.service.js';
import { requireProducts, requireWarehouse } from '../inventory/stock/refs.js';
import type { ReorderRuleInput } from './procurement.schemas.js';

/** Minimum and maximum stock per product AND warehouse. Without a rule the product's own limits count. */
@Injectable()
export class ReorderRulesService {
  constructor(
    private readonly tenant: TenantPrismaService,
    private readonly audit: AuditService,
  ) {}

  async list() {
    const items = await this.tenant.db.reorderRule.findMany({
      where: { warehouse: { isActive: true } },
      include: {
        product: { select: { id: true, sku: true, name: true, unitLabel: true } },
        warehouse: { select: { id: true, name: true, code: true } },
      },
      orderBy: [{ product: { name: 'asc' } }, { warehouse: { name: 'asc' } }],
    });
    return { items };
  }

  async save(input: ReorderRuleInput) {
    const organizationId = currentOrganizationId();
    const { productId, warehouseId, minStock, maxStock } = input;
    await requireProducts(this.tenant.db, [productId]);
    await requireWarehouse(this.tenant.db, warehouseId);
    return this.audit.track({ action: 'reorder_rule.save', entityType: 'Product', entityId: productId, metadata: { warehouseId, minStock, maxStock } }, () =>
      this.tenant.db.reorderRule.upsert({
        where: { organizationId_productId_warehouseId: { organizationId, productId, warehouseId } },
        create: { organizationId, productId, warehouseId, minStock, maxStock },
        update: { minStock, maxStock },
      }),
    );
  }

  async remove(id: string) {
    const rule = await this.tenant.db.reorderRule.findUnique({ where: { id } });
    if (!rule) throw Errors.notFound('Reorder limit');
    await this.audit.track({ action: 'reorder_rule.delete', entityType: 'Product', entityId: rule.productId, metadata: { warehouseId: rule.warehouseId } }, () =>
      this.tenant.db.reorderRule.delete({ where: { id } }),
    );
  }
}
