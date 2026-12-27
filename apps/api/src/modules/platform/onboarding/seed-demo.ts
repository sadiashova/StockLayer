import { BILLING_PERIOD_DAYS, ORG_DEFAULTS, type RoleKey } from '@stocklayer/shared';
import type { PrismaClient } from '../../../generated/prisma/client.js';
import { hashPassword } from '../../../core/auth/password.js';
import { syncCatalog } from './catalog.js';
import { provisionOrganization } from './provision.js';

/**
 * DEMO DATA ONLY. These accounts are for the classroom demo and tests.
 * The password is public on purpose (the brief asks for demo credentials).
 * Never reuse it for a real account.
 */
export const DEMO_PASSWORD = 'Demo@StockLayer1';

export const DEMO_SUPER_ADMIN = { email: 'superadmin@stocklayer.test', name: 'Platform Super Admin' };

interface DemoOrg {
  name: string;
  email: string;
  businessType: 'DISTRIBUTOR' | 'WHOLESALER' | 'RETAILER';
  /**
   * 'paid' = active Growth plan; 'trial-ending' = trial that ends in 2 days (shows the reminder);
   * 'starter-full' = active Starter plan with all 3 user seats used (plan-limit demo, BB-09).
   */
  subscription: 'paid' | 'trial-ending' | 'starter-full';
  users: { email: string; name: string; role: RoleKey }[];
}

export const DEMO_ORGS: DemoOrg[] = [
  {
    name: 'Dhaka Traders Ltd',
    email: 'info@dhakatraders.test',
    businessType: 'DISTRIBUTOR',
    subscription: 'paid',
    users: [
      { email: 'owner@dhakatraders.test', name: 'Rahim Owner', role: 'OWNER' },
      { email: 'admin@dhakatraders.test', name: 'Nadia Admin', role: 'ORG_ADMIN' },
      { email: 'inventory@dhakatraders.test', name: 'Karim Inventory', role: 'INVENTORY_MANAGER' },
      { email: 'warehouse@dhakatraders.test', name: 'Sumon Warehouse', role: 'WAREHOUSE_MANAGER' },
      { email: 'procurement@dhakatraders.test', name: 'Farhana Procurement', role: 'PROCUREMENT_OFFICER' },
      { email: 'sales@dhakatraders.test', name: 'Tanvir Sales', role: 'SALES_MANAGER' },
      { email: 'finance@dhakatraders.test', name: 'Ayesha Finance', role: 'FINANCE_OFFICER' },
      { email: 'auditor@dhakatraders.test', name: 'Imran Auditor', role: 'VIEWER_AUDITOR' },
    ],
  },
  {
    name: 'Chattogram Wholesale',
    email: 'info@ctgwholesale.test',
    businessType: 'WHOLESALER',
    subscription: 'trial-ending',
    users: [
      { email: 'owner@ctgwholesale.test', name: 'Shila Owner', role: 'OWNER' },
      { email: 'admin@ctgwholesale.test', name: 'Babul Admin', role: 'ORG_ADMIN' },
      { email: 'viewer@ctgwholesale.test', name: 'Mitu Viewer', role: 'VIEWER_AUDITOR' },
    ],
  },
  {
    name: 'Rajshahi Mini Mart',
    email: 'info@rajshahimart.test',
    businessType: 'RETAILER',
    subscription: 'starter-full',
    users: [
      { email: 'owner@rajshahimart.test', name: 'Jamal Owner', role: 'OWNER' },
      { email: 'admin@rajshahimart.test', name: 'Rina Admin', role: 'ORG_ADMIN' },
      { email: 'sales@rajshahimart.test', name: 'Hasan Sales', role: 'SALES_MANAGER' },
    ],
  },
];

const DAY = 24 * 60 * 60 * 1000;

export interface SeedSummary {
  createdOrganizations: string[];
  skippedOrganizations: string[];
  superAdminCreated: boolean;
}

/**
 * Idempotent: running it again never deletes or overwrites data.
 * Existing demo organizations are left as they are.
 */
export async function seedDemo(prisma: PrismaClient, now = new Date()): Promise<SeedSummary> {
  const summary: SeedSummary = { createdOrganizations: [], skippedOrganizations: [], superAdminCreated: false };
  const passwordHash = await hashPassword(DEMO_PASSWORD);

  await prisma.$transaction((tx) => syncCatalog(tx));

  const existingAdmin = await prisma.user.findUnique({ where: { email: DEMO_SUPER_ADMIN.email } });
  if (!existingAdmin) {
    await prisma.user.create({
      data: {
        email: DEMO_SUPER_ADMIN.email,
        name: DEMO_SUPER_ADMIN.name,
        passwordHash,
        isSuperAdmin: true,
        status: 'ACTIVE',
        emailVerifiedAt: now,
      },
    });
    summary.superAdminCreated = true;
  }

  for (const demo of DEMO_ORGS) {
    const exists = await prisma.organization.findUnique({ where: { email: demo.email } });
    if (exists) {
      summary.skippedOrganizations.push(demo.name);
      continue;
    }
    await prisma.$transaction(async (tx) => {
      const owner = demo.users.find((u) => u.role === 'OWNER')!;
      const result = await provisionOrganization(tx, {
        organization: { name: demo.name, email: demo.email, businessType: demo.businessType },
        settings: { ...ORG_DEFAULTS, taxEnabled: true, taxRatePercent: 15 },
        owner: { name: owner.name, email: owner.email, passwordHash, emailVerified: true },
        now,
      });

      for (const user of demo.users.filter((u) => u.role !== 'OWNER')) {
        await tx.user.create({
          data: {
            organizationId: result.organizationId,
            email: user.email,
            name: user.name,
            passwordHash,
            roleId: result.roleIdsByKey[user.role],
            status: 'ACTIVE',
            emailVerifiedAt: now,
          },
        });
      }

      if (demo.subscription === 'paid' || demo.subscription === 'starter-full') {
        const starter = demo.subscription === 'starter-full' ? await tx.plan.findUniqueOrThrow({ where: { code: 'STARTER' } }) : null;
        await tx.subscription.update({
          where: { organizationId: result.organizationId },
          data: {
            ...(starter ? { planId: starter.id } : {}),
            status: 'ACTIVE',
            trialEndsAt: null,
            currentPeriodStart: now,
            currentPeriodEnd: new Date(now.getTime() + BILLING_PERIOD_DAYS * DAY),
          },
        });
      } else {
        await tx.subscription.update({
          where: { organizationId: result.organizationId },
          data: { trialEndsAt: new Date(now.getTime() + 2 * DAY) },
        });
      }
    });
    summary.createdOrganizations.push(demo.name);
  }

  return summary;
}
