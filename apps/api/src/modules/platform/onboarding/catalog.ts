import { ALL_PERMISSIONS, PERMISSION_DESCRIPTIONS, PLANS } from '@stocklayer/shared';
import type { Tx } from '../../../core/prisma/types.js';

/**
 * Makes the global catalogue (permission keys and plans) in the database match
 * packages/shared. Safe to run many times (upsert). Used by the seed and tests.
 */
export async function syncCatalog(db: Tx): Promise<void> {
  for (const key of ALL_PERMISSIONS) {
    await db.permission.upsert({
      where: { key },
      update: { description: PERMISSION_DESCRIPTIONS[key] },
      create: { key, description: PERMISSION_DESCRIPTIONS[key] },
    });
  }
  for (const plan of PLANS) {
    const data = {
      name: plan.name,
      priceMonthlyBdt: plan.priceMonthlyBdt,
      maxUsers: plan.limits.users,
      maxWarehouses: plan.limits.warehouses,
      maxProducts: plan.limits.products,
      features: plan.features,
      sortOrder: plan.sortOrder,
      isActive: true,
    };
    await db.plan.upsert({ where: { code: plan.code }, update: data, create: { code: plan.code, ...data } });
  }
}
