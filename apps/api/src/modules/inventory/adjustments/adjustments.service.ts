import { Injectable, type OnModuleInit } from '@nestjs/common';
import { isLargeAdjustment, LARGE_ADJUSTMENT } from '@stocklayer/shared';
import type { AuthContext } from '../../../core/context/request-context.js';
import { Errors } from '../../../core/errors/app-error.js';
import { TenantPrismaService } from '../../../core/tenancy/tenant-prisma.service.js';
import { ApprovalsService } from '../../platform/approvals/approvals.service.js';
import { toBaseQuantities } from '../products/units.js';
import { adjustStockSchema, type AdjustStockBody, type AdjustStockInput } from '../stock/stock.schemas.js';
import { StockService } from '../stock/stock.service.js';

export const LARGE_ADJUSTMENT_TYPE = 'stock.adjust.large';

/**
 * Manual stock adjustments with a second pair of eyes for the large ones (D83):
 * small change -> applied at once; large change -> approval request, and the stock
 * changes only when ANOTHER person approves it (rule in the approvals module).
 */
@Injectable()
export class AdjustmentsService implements OnModuleInit {
  constructor(
    private readonly tenant: TenantPrismaService,
    private readonly stock: StockService,
    private readonly approvals: ApprovalsService,
  ) {}

  onModuleInit(): void {
    this.approvals.registerExecutor<AdjustStockInput>({
      type: LARGE_ADJUSTMENT_TYPE,
      label: 'Large stock adjustment',
      decidePermission: 'stock.adjust',
      schema: adjustStockSchema,
      validate: async (p, requester) => {
        // POST /approvals can also create this type, so check the permission here too.
        if (!requester.permissions.has('stock.adjust')) throw Errors.forbidden();
        await this.check(p);
      },
      describe: async (p) => {
        const [product, warehouse] = await Promise.all([
          this.tenant.db.product.findUnique({ where: { id: p.productId } }),
          this.tenant.db.warehouse.findUnique({ where: { id: p.warehouseId } }),
        ]);
        const verb = p.quantityChange > 0 ? 'Add' : 'Remove';
        const unit = product?.unitLabel ?? 'units';
        return `${verb} ${Math.abs(p.quantityChange)} ${unit} of ${product?.name ?? 'a removed product'} ${p.quantityChange > 0 ? 'to' : 'from'} ${warehouse?.name ?? 'a removed warehouse'}`;
      },
      // Stock is checked again under the row lock: it can have changed since the request.
      execute: async (p, decider) => {
        await this.stock.adjust(p, decider.userId);
      },
    });
  }

  async adjust(auth: AuthContext, body: AdjustStockBody) {
    const { unit, ...rest } = body;
    const [quantityChange] = await toBaseQuantities(this.tenant.db, [{ productId: body.productId, quantity: body.quantityChange, unit }], 'quantityChange');
    const input: AdjustStockInput = { ...rest, quantityChange: quantityChange! };
    const { product } = await this.check(input);
    // The higher cost counts, so typing a low cost cannot avoid the value limit.
    const unitCost = Math.max(input.unitCost ?? 0, Number(product.avgCostPerUnit));
    if (!isLargeAdjustment(input.quantityChange, unitCost)) {
      return { status: 'APPLIED' as const, ...(await this.stock.adjust(input, auth.userId)) };
    }
    const reason = input.note?.trim() ?? '';
    if (reason.length < 5) {
      throw Errors.validation({
        note: `Above ${LARGE_ADJUSTMENT.units} units or ${LARGE_ADJUSTMENT.value.toLocaleString('en-US')} in value another person must approve. Write the reason (at least 5 characters).`,
      });
    }
    const approval = await this.approvals.create(auth, { type: LARGE_ADJUSTMENT_TYPE, payload: { ...input }, reason });
    return { status: 'PENDING_APPROVAL' as const, approvalId: approval.id, summary: approval.summary };
  }

  /** The records exist in this organization, and a removal is possible right now. */
  private async check(p: AdjustStockInput) {
    const [product, warehouse] = await Promise.all([
      this.tenant.db.product.findUnique({ where: { id: p.productId } }),
      this.tenant.db.warehouse.findUnique({ where: { id: p.warehouseId } }),
    ]);
    if (!product) throw Errors.notFound('Product');
    if (!warehouse || !warehouse.isActive) throw Errors.notFound('Warehouse');
    if (p.quantityChange < 0) {
      const balance = await this.tenant.db.stockBalance.findFirst({ where: { productId: p.productId, warehouseId: p.warehouseId, quality: 'AVAILABLE' } });
      const available = Number(balance?.quantity ?? 0);
      if (available < -p.quantityChange) {
        throw Errors.conflict('INSUFFICIENT_STOCK', `Not enough available stock: ${available} left, ${-p.quantityChange} needed.`);
      }
    }
    return { product, warehouse };
  }
}
