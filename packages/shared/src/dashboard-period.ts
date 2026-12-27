import { z } from 'zod';

// Date filter of the dashboard (decision D96). Days are calendar days in the organization's timezone.

export const DASHBOARD_RANGES = ['today', '7d', '30d', 'month', 'custom'] as const;
export type DashboardRange = (typeof DASHBOARD_RANGES)[number];
export const MAX_DASHBOARD_DAYS = 366;

const DAY = 86_400_000;
/** Days from `from` to `to`, both included. */
export const countDays = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY) + 1;

export const dashboardQuerySchema = z
  .object({ range: z.enum(DASHBOARD_RANGES).default('30d'), from: z.iso.date().optional(), to: z.iso.date().optional() })
  .superRefine((q, ctx) => {
    if (q.range !== 'custom') return;
    if (!q.from) ctx.addIssue({ code: 'custom', path: ['from'], message: 'Choose a start date.' });
    if (!q.to) ctx.addIssue({ code: 'custom', path: ['to'], message: 'Choose an end date.' });
    if (!q.from || !q.to) return;
    if (q.from > q.to) ctx.addIssue({ code: 'custom', path: ['to'], message: '"To" must be on or after "From".' });
    else if (countDays(q.from, q.to) > MAX_DASHBOARD_DAYS) ctx.addIssue({ code: 'custom', path: ['to'], message: `Choose at most ${MAX_DASHBOARD_DAYS} days.` });
  });
export type DashboardQuery = z.infer<typeof dashboardQuerySchema>;

export interface DashboardPeriod {
  range: DashboardRange;
  /** First and last day, both included, e.g. "2026-12-01". */
  from: string;
  to: string;
  timezone: string;
}
