import { z } from 'zod';
import { BUSINESS_TYPES, CURRENCIES, DATE_FORMATS, DEFAULT_UNITS, TIMEZONES } from './org-options.js';

// Input rules shared by the API (validation pipe) and the web app (form checks).
// The API is the real check; the web app uses the same rules to show errors early.

export const emailSchema = z
  .string({ error: 'Email is required.' })
  .trim()
  .toLowerCase()
  .max(254, 'Email is too long.')
  .pipe(z.email({ error: 'Enter a valid email address.' }));

export const passwordSchema = z
  .string({ error: 'Password is required.' })
  .min(10, 'Use at least 10 characters.')
  .max(128, 'Use at most 128 characters.')
  .regex(/[A-Za-z]/, 'Include at least one letter.')
  .regex(/\d/, 'Include at least one number.');

export const personNameSchema = z
  .string({ error: 'Name is required.' })
  .trim()
  .min(2, 'Use at least 2 characters.')
  .max(100, 'Use at most 100 characters.');

export const organizationSettingsSchema = z
  .object({
    currency: z.enum(CURRENCIES, { error: 'Choose a currency from the list.' }),
    timezone: z.enum(TIMEZONES, { error: 'Choose a timezone from the list.' }),
    dateFormat: z.enum(DATE_FORMATS, { error: 'Choose a date format from the list.' }),
    taxEnabled: z.boolean(),
    taxRatePercent: z.number({ error: 'Enter a number.' }).min(0, 'Cannot be negative.').max(100, 'Cannot be more than 100.'),
    pricesIncludeTax: z.boolean(),
    taxRegistrationNo: z.string().trim().max(50, 'Use at most 50 characters.').nullish(),
    defaultUnit: z.enum(DEFAULT_UNITS, { error: 'Choose a unit from the list.' }),
  })
  .refine((s) => !s.taxEnabled || s.taxRatePercent > 0, {
    path: ['taxRatePercent'],
    message: 'Enter a tax rate above 0, or turn tax off.',
  });

export const registerSchema = z.object({
  organization: z.object({
    name: z.string({ error: 'Organization name is required.' }).trim().min(2, 'Use at least 2 characters.').max(120, 'Use at most 120 characters.'),
    email: emailSchema,
    businessType: z.enum(BUSINESS_TYPES, { error: 'Choose a business type.' }),
  }),
  owner: z.object({
    name: personNameSchema,
    email: emailSchema,
    password: passwordSchema,
  }),
  settings: organizationSettingsSchema,
});

export const loginSchema = z.object({
  email: emailSchema,
  // No strength rules on login: just "not empty" (old passwords must still work).
  password: z.string({ error: 'Password is required.' }).min(1, 'Password is required.').max(128),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type OrganizationSettingsInput = z.infer<typeof organizationSettingsSchema>;

/** Turns Zod issues into { "owner.email": "Enter a valid email address." }. */
export function zodFieldErrors(error: z.ZodError): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join('.') || '_';
    fields[key] ??= issue.message;
  }
  return fields;
}
