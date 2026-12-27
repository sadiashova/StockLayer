import { ROLE_TEMPLATES, TRIAL_DAYS, TRIAL_PLAN_CODE, type BusinessType } from '@stocklayer/shared';
import type { Tx } from '../../../core/prisma/types.js';

export interface ProvisionInput {
  organization: { name: string; email: string; businessType: BusinessType };
  settings: {
    currency: string;
    timezone: string;
    dateFormat: string;
    taxEnabled: boolean;
    taxRatePercent: number;
    pricesIncludeTax: boolean;
    taxRegistrationNo?: string | null;
    defaultUnit: string;
  };
  owner: { name: string; email: string; passwordHash: string; emailVerified?: boolean };
  now?: Date;
}

export interface ProvisionResult {
  organizationId: string;
  ownerId: string;
  roleIdsByKey: Record<string, string>;
}

/**
 * Creates a complete new tenant in ONE transaction: organization, settings,
 * the 8 organization roles with their permissions, the Owner user, and a
 * 14-day trial subscription with Growth limits.
 * Used by POST /auth/register and by the seed script, so both behave the same.
 * Must be called with a transaction client so a failure leaves nothing behind.
 */
export async function provisionOrganization(tx: Tx, input: ProvisionInput): Promise<ProvisionResult> {
  const now = input.now ?? new Date();

  const org = await tx.organization.create({
    data: {
      name: input.organization.name,
      email: input.organization.email,
      businessType: input.organization.businessType,
      settings: { create: { ...input.settings, taxRegistrationNo: input.settings.taxRegistrationNo ?? null } },
    },
  });

  const permissions = await tx.permission.findMany({ select: { id: true, key: true } });
  const permissionIdByKey = new Map(permissions.map((p) => [p.key, p.id]));

  const roleIdsByKey: Record<string, string> = {};
  for (const template of ROLE_TEMPLATES) {
    const missing = template.permissions.filter((key) => !permissionIdByKey.has(key));
    if (missing.length > 0) {
      throw new Error(`Permission catalogue is out of date (missing ${missing.join(', ')}). Run the seed.`);
    }
    const role = await tx.role.create({
      data: {
        organizationId: org.id,
        key: template.key,
        name: template.name,
        description: template.description,
        rank: template.rank,
        isSystem: true,
        permissions: {
          create: template.permissions.map((key) => ({ permissionId: permissionIdByKey.get(key)! })),
        },
      },
    });
    roleIdsByKey[template.key] = role.id;
  }

  const owner = await tx.user.create({
    data: {
      organizationId: org.id,
      email: input.owner.email,
      name: input.owner.name,
      passwordHash: input.owner.passwordHash,
      roleId: roleIdsByKey.OWNER,
      status: 'ACTIVE',
      emailVerifiedAt: input.owner.emailVerified ? now : null,
    },
  });

  const trialPlan = await tx.plan.findUnique({ where: { code: TRIAL_PLAN_CODE } });
  if (!trialPlan) throw new Error(`Plan ${TRIAL_PLAN_CODE} not found. Run the seed.`);

  await tx.subscription.create({
    data: {
      organizationId: org.id,
      planId: trialPlan.id,
      status: 'TRIALING',
      trialEndsAt: new Date(now.getTime() + TRIAL_DAYS * 24 * 60 * 60 * 1000),
    },
  });

  return { organizationId: org.id, ownerId: owner.id, roleIdsByKey };
}
