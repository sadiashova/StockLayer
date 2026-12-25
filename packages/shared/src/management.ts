import { z } from 'zod';
import { emailSchema, organizationSettingsSchema, passwordSchema, personNameSchema } from './schemas.js';

// Inputs and response shapes for organization, user and role management (Phase 3).

const idSchema = z.uuid({ error: 'Invalid id.' });

/** Query string for list endpoints: ?q=&page=&pageSize=&sort=&dir= */
export function listQuerySchema<const S extends readonly [string, ...string[]]>(sortFields: S) {
  return z.object({
    q: z.string().trim().max(100).optional().transform((v) => (v ? v : undefined)),
    page: z.coerce.number().int().min(1).max(100_000).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(20),
    sort: z.enum(sortFields).default(sortFields[0]),
    dir: z.enum(['asc', 'desc']).default('asc'),
  });
}

export const USER_STATUSES = ['INVITED', 'ACTIVE', 'DEACTIVATED'] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export const userListQuerySchema = listQuerySchema(['name', 'email', 'createdAt', 'lastLoginAt'] as const).extend({
  status: z.enum(USER_STATUSES).optional(),
  roleKey: z.string().trim().max(50).optional(),
});
export type UserListQuery = z.infer<typeof userListQuerySchema>;

export const createUserSchema = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('invite'), name: personNameSchema, email: emailSchema, roleId: idSchema }),
  z.object({ mode: z.literal('password'), name: personNameSchema, email: emailSchema, roleId: idSchema, password: passwordSchema }),
], { error: 'Choose how to add the user.' });
export type CreateUserInput = z.infer<typeof createUserSchema>;

export const updateUserSchema = z.object({ name: personNameSchema });
export type UpdateUserInput = z.infer<typeof updateUserSchema>;

export const changeRoleSchema = z.object({ roleId: idSchema });
export type ChangeRoleInput = z.infer<typeof changeRoleSchema>;

export const setUserStatusSchema = z.object({
  status: z.enum(['ACTIVE', 'DEACTIVATED'], { error: 'Choose Active or Deactivated.' }),
});
export type SetUserStatusInput = z.infer<typeof setUserStatusSchema>;

export const acceptInviteSchema = z.object({
  token: z.string().min(20).max(200),
  password: passwordSchema,
});
export type AcceptInviteInput = z.infer<typeof acceptInviteSchema>;

export const updateOrganizationSchema = z.object({
  name: z.string().trim().min(2, 'Use at least 2 characters.').max(120, 'Use at most 120 characters.'),
  settings: organizationSettingsSchema,
});
export type UpdateOrganizationInput = z.infer<typeof updateOrganizationSchema>;

export interface RoleRef {
  id: string;
  key: string;
  name: string;
  rank: number;
}

export interface UserSummary {
  id: string;
  name: string;
  email: string;
  status: UserStatus;
  role: RoleRef | null;
  emailVerified: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface RoleSummary extends RoleRef {
  description: string;
  isSystem: boolean;
  permissions: string[];
  userCount: number;
  /** True when the logged-in user may give this role to someone (rank and permission rules). */
  assignable: boolean;
}

export interface PermissionInfo {
  key: string;
  description: string;
}

export interface RolesResponse {
  roles: RoleSummary[];
  permissions: PermissionInfo[];
}

export interface OrganizationResponse {
  id: string;
  name: string;
  email: string;
  businessType: string;
  status: 'ACTIVE' | 'SUSPENDED';
  createdAt: string;
  settings: {
    currency: string;
    timezone: string;
    dateFormat: string;
    taxEnabled: boolean;
    taxRatePercent: number;
    pricesIncludeTax: boolean;
    taxRegistrationNo: string | null;
    defaultUnit: string;
  };
}
