import { z } from 'zod';
import { listQuerySchema } from './management.js';
import { emailSchema, passwordSchema } from './schemas.js';
import type { AuditLogEntry } from './audit-subscription.js';

// Phase 6: Super Admin, account security, password reset, approvals, reports.

// ---------- Super Admin ----------
export const adminOrgListQuerySchema = listQuerySchema(['createdAt', 'name'] as const).extend({
  status: z.enum(['ACTIVE', 'SUSPENDED']).optional(),
  dir: z.enum(['asc', 'desc']).default('desc'),
});
export type AdminOrgListQuery = z.infer<typeof adminOrgListQuerySchema>;

export const suspendOrgSchema = z.object({
  reason: z.string({ error: 'Give a reason.' }).trim().min(5, 'Give a reason of at least 5 characters.').max(300, 'Use at most 300 characters.'),
});
export type SuspendOrgInput = z.infer<typeof suspendOrgSchema>;

export interface AdminOrganizationRow {
  id: string;
  name: string;
  email: string;
  status: 'ACTIVE' | 'SUSPENDED';
  suspendedReason: string | null;
  createdAt: string;
  planName: string | null;
  subscriptionStatus: 'TRIALING' | 'ACTIVE' | 'EXPIRED' | null;
  userCount: number;
}

export interface AdminOverview {
  organizations: { total: number; active: number; suspended: number; newLast7Days: number };
  subscriptions: { TRIALING: number; ACTIVE: number; EXPIRED: number };
  users: { total: number; active: number };
  failedLogins24h: number;
  lockedAccounts: number;
  recentAdminActions: AuditLogEntry[];
}

export interface FailedLoginGroup {
  email: string;
  failures: number;
  lastAttemptAt: string;
  lastIp: string | null;
  reasons: string[];
  locked: boolean;
}

// ---------- Password reset, verification, account ----------
export const passwordResetRequestSchema = z.object({ email: emailSchema });
export const passwordResetConfirmSchema = z.object({ token: z.string().min(20).max(200), password: passwordSchema });
export const verifyEmailConfirmSchema = z.object({ token: z.string().min(20).max(200) });
export const changePasswordSchema = z
  .object({
    currentPassword: z.string({ error: 'Enter your current password.' }).min(1, 'Enter your current password.').max(128),
    newPassword: passwordSchema,
  })
  .refine((v) => v.currentPassword !== v.newPassword, { path: ['newPassword'], message: 'Choose a password different from the current one.' });
export type PasswordResetRequestInput = z.infer<typeof passwordResetRequestSchema>;
export type PasswordResetConfirmInput = z.infer<typeof passwordResetConfirmSchema>;
export type VerifyEmailConfirmInput = z.infer<typeof verifyEmailConfirmSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

export interface LoginHistoryEntry {
  at: string;
  success: boolean;
  reason: string | null;
  ip: string | null;
}

export interface AccountActivity {
  status: 'INVITED' | 'ACTIVE' | 'DEACTIVATED';
  emailVerified: boolean;
  lastLoginAt: string | null;
  failedLoginCount: number;
  lockedUntil: string | null;
  activeSessions: number;
  logins: LoginHistoryEntry[];
  actions: AuditLogEntry[];
}

export interface OrgFailedLoginUser {
  userId: string;
  name: string;
  email: string;
  failures7d: number;
  lastFailureAt: string | null;
  lockedUntil: string | null;
}

// ---------- Approvals ----------
export const APPROVAL_STATUSES = ['PENDING', 'APPROVED', 'DENIED', 'CANCELLED'] as const;
export type ApprovalStatus = (typeof APPROVAL_STATUSES)[number];

export const createApprovalSchema = z.object({
  type: z.string().trim().min(3).max(60),
  payload: z.record(z.string(), z.unknown()),
  reason: z.string().trim().min(5, 'Explain the request in at least 5 characters.').max(500, 'Use at most 500 characters.'),
});
export type CreateApprovalInput = z.infer<typeof createApprovalSchema>;

export const decideApprovalSchema = z.object({
  decision: z.enum(['APPROVE', 'DENY'], { error: 'Choose approve or deny.' }),
  note: z.string().trim().max(500, 'Use at most 500 characters.').optional(),
});
export type DecideApprovalInput = z.infer<typeof decideApprovalSchema>;

export const approvalListQuerySchema = listQuerySchema(['createdAt'] as const).extend({
  status: z.enum(APPROVAL_STATUSES).optional(),
  mine: z.enum(['true', 'false']).optional(),
  dir: z.enum(['asc', 'desc']).default('desc'),
});
export type ApprovalListQuery = z.infer<typeof approvalListQuerySchema>;

export interface ApprovalSummary {
  id: string;
  type: string;
  typeLabel: string;
  /** Human-readable description of what will happen, e.g. "Change Tanvir Sales's role to Inventory Manager". */
  summary: string;
  payload: unknown;
  reason: string;
  status: ApprovalStatus;
  requestedBy: { id: string; name: string };
  decidedBy: { id: string; name: string } | null;
  decidedAt: string | null;
  decisionNote: string | null;
  executionError: string | null;
  createdAt: string;
  /** True when the logged-in user may decide it (has approvals.decide and is not the requester). */
  canDecide: boolean;
  canCancel: boolean;
}

// ---------- Reports ----------
export const reportRangeSchema = z
  .object({
    from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD.'),
    to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD.'),
  })
  .refine((q) => q.from <= q.to, { path: ['to'], message: '"To" must be on or after "From".' });
export type ReportRange = z.infer<typeof reportRangeSchema>;

export interface UserActivityRow {
  userId: string;
  name: string;
  email: string;
  role: string | null;
  status: string;
  logins: number;
  failedLogins: number;
  actions: number;
  lastActiveAt: string | null;
}

export interface SubscriptionUsageReport {
  planName: string;
  status: string;
  rows: { resource: string; used: number | null; limit: number; percent: number | null }[];
  planChanges: { at: string; action: string; detail: string }[];
}

/** GET /approvals/types/user.role.change/options: choices for the request form. */
export interface RoleChangeOptions {
  users: { id: string; name: string; roleName: string | null }[];
  roles: { id: string; name: string }[];
}
