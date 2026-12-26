import { z } from 'zod';
import { listQuerySchema } from './management.js';
import type { LimitedResource } from './plans.js';
import type { SubscriptionSummary } from './api-types.js';

// Audit log and subscription shapes (Phase 4).

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD.');

export const auditListQuerySchema = listQuerySchema(['createdAt', 'action'] as const)
  .extend({
    action: z.string().trim().max(100).optional().transform((v) => (v ? v : undefined)),
    outcome: z.enum(['SUCCESS', 'FAILURE']).optional(),
    entityType: z.string().trim().max(60).optional().transform((v) => (v ? v : undefined)),
    actorUserId: z.uuid().optional(),
    from: isoDate.optional(),
    to: isoDate.optional(),
    dir: z.enum(['asc', 'desc']).default('desc'),
  })
  .refine((q) => !q.from || !q.to || q.from <= q.to, { path: ['to'], message: '"To" must be on or after "From".' });
export type AuditListQuery = z.infer<typeof auditListQuerySchema>;

export interface AuditLogEntry {
  id: string;
  action: string;
  outcome: 'SUCCESS' | 'FAILURE';
  entityType: string | null;
  entityId: string | null;
  errorMessage: string | null;
  metadata: unknown;
  actor: { id: string; name: string; email: string } | null;
  ip: string | null;
  requestId: string | null;
  createdAt: string;
}

export interface PlanInfo {
  code: string;
  name: string;
  priceMonthlyBdt: number;
  limits: Record<LimitedResource, number>;
  features: string[];
}

export interface SubscriptionOverview {
  subscription: SubscriptionSummary;
  /** `used` is null when the module that owns the resource has not registered a counter yet. */
  usage: Record<LimitedResource, { used: number | null; limit: number }>;
  plans: PlanInfo[];
}

/** GET /dashboard (Phase 5). */
export interface DashboardSummary {
  users: { active: number; invited: number; deactivated: number };
  usage: SubscriptionOverview['usage'];
  pendingApprovals: number;
  /** Latest audit entries; null when the user may not read the audit log. */
  recentActivity: AuditLogEntry[] | null;
  gettingStarted: { key: string; label: string; done: boolean; href: string }[];
  /** Live widgets from the inventory, procurement and finance modules; null when the user may not read that area. */
  widgets: DashboardWidgets;
}

export interface DashboardWidgets {
  /** Needs inventory.read. */
  inventory: {
    lowStockCount: number;
    /** Up to 5 products at or below their minimum level, lowest first. */
    lowStock: { productId: string; sku: string; name: string; unitLabel: string; available: number; minStockLevel: number }[];
    /** Value of the remaining FIFO cost layers per warehouse. */
    stockValueByWarehouse: { warehouseId: string; label: string; value: number }[];
    openTransfers: number;
  } | null;
  /** Needs procurement.read. */
  procurement: { draft: number; waitingDelivery: number; openValue: number } | null;
  /** Needs finance.read. Gross profit (FIFO) of the last 6 months, oldest first. */
  finance: { profitByMonth: { label: string; value: number }[]; revenue30Days: number; grossProfit30Days: number } | null;
}

export const choosePlanSchema = z.object({
  planCode: z.enum(['STARTER', 'GROWTH', 'BUSINESS'], { error: 'Choose a plan.' }),
});
export type ChoosePlanInput = z.infer<typeof choosePlanSchema>;
