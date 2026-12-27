// Allowed values for organization onboarding and settings.

export const BUSINESS_TYPES = ['RETAILER', 'DISTRIBUTOR', 'WHOLESALER', 'MANUFACTURER', 'OTHER'] as const;
export type BusinessType = (typeof BUSINESS_TYPES)[number];

export const CURRENCIES = ['BDT', 'USD', 'EUR', 'GBP', 'INR'] as const;
export const DATE_FORMATS = ['DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD'] as const;
export const DEFAULT_UNITS = ['pcs', 'box', 'carton', 'kg', 'litre'] as const;
export const TIMEZONES = [
  'Asia/Dhaka',
  'Asia/Kolkata',
  'Asia/Dubai',
  'Asia/Singapore',
  'Europe/London',
  'UTC',
] as const;

/** Defaults for a new organization (team decision). */
export const ORG_DEFAULTS = {
  currency: 'BDT',
  timezone: 'Asia/Dhaka',
  dateFormat: 'DD/MM/YYYY',
  defaultUnit: 'pcs',
  taxEnabled: false,
  taxRatePercent: 0,
  pricesIncludeTax: false,
} as const;
