import { calculateOrderTotals, roundMoney, type OrderTotals } from '@stocklayer/shared';
import type { TenantClient, TenantTx } from '../tenancy/tenant-prisma.service.js';

/** The tax rate for a NEW order: the saved organization setting, 0 when tax is off (decision D95). */
export async function currentTaxRate(db: TenantClient | TenantTx): Promise<number> {
  const settings = await db.organizationSettings.findFirst({ select: { taxEnabled: true, taxRatePercent: true } });
  return settings?.taxEnabled ? Number(settings.taxRatePercent) : 0;
}

/** Totals of a SAVED order: the lines and the tax that was stored with the order, never the current setting. */
export function savedOrderTotals(
  order: { taxRatePercent: unknown; taxAmount: unknown },
  lines: readonly { quantity: number; unitPrice: number }[],
): OrderTotals {
  const { subtotal } = calculateOrderTotals(lines, 0);
  const taxAmount = Number(order.taxAmount);
  return { subtotal, taxRatePercent: Number(order.taxRatePercent), taxAmount, total: roundMoney(subtotal + taxAmount) };
}
