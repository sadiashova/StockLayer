// Shared between apps/api and apps/web, so the backend guard and the frontend
// use exactly the same permission names, role names, plan limits and input rules.

export const APP_NAME = 'StockLayer';

/** Every backend route starts with this prefix. */
export const API_PREFIX = '/api/v1';

export * from './permissions.js';
export * from './roles.js';
export * from './plans.js';
export * from './org-options.js';
export * from './schemas.js';
export * from './api-types.js';
export * from './management.js';
export * from './audit-subscription.js';
export * from './admin-account.js';
export * from './reports.js';
export * from './units.js';
export * from './tax.js';
export * from './dashboard-period.js';
