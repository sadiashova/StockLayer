import { dashboardQuerySchema } from '@stocklayer/shared';
import { chartBuckets, resolvePeriod, startOfDay } from './dashboard-period.js';

const at = (range: string, timezone: string, now: string, extra: object = {}) =>
  resolvePeriod(dashboardQuerySchema.parse({ range, ...extra }), timezone, new Date(now));

describe('dashboard period', () => {
  // 19:30 UTC on 28 February is already 1 March in Dhaka.
  const now = '2026-02-28T19:30:00Z';
  it('"today" is the calendar day of the organization, not of the server', () => {
    expect(at('today', 'Asia/Dhaka', now)).toEqual({
      period: { range: 'today', from: '2026-03-01', to: '2026-03-01', timezone: 'Asia/Dhaka' },
      createdAt: { gte: new Date('2026-02-28T18:00:00Z'), lt: new Date('2026-03-01T18:00:00Z') },
    });
    expect(at('today', 'UTC', now).period.from).toBe('2026-02-28');
  });
  it('7 and 30 days include today; the month starts on day 1', () => {
    expect(at('7d', 'Asia/Dhaka', now).period).toMatchObject({ from: '2026-02-23', to: '2026-03-01' });
    expect(at('30d', 'Asia/Dhaka', now).period).toMatchObject({ from: '2026-01-31', to: '2026-03-01' });
    expect(at('month', 'Asia/Dhaka', now).period).toMatchObject({ from: '2026-03-01', to: '2026-03-01' });
    expect(at('month', 'UTC', now).period).toMatchObject({ from: '2026-02-01', to: '2026-02-28' });
  });
  it('a custom range includes both days completely', () => {
    const { createdAt } = at('custom', 'Asia/Kolkata', now, { from: '2025-12-31', to: '2026-01-01' });
    expect(createdAt).toEqual({ gte: new Date('2025-12-30T18:30:00Z'), lt: new Date('2026-01-01T18:30:00Z') });
  });
  it('days are right when the clocks change (London: 23 and 25 hours)', () => {
    const hours = (day: string, next: string) => (startOfDay(next, 'Europe/London').getTime() - startOfDay(day, 'Europe/London').getTime()) / 3_600_000;
    expect(hours('2026-03-29', '2026-03-30')).toBe(23);
    expect(hours('2026-10-25', '2026-10-26')).toBe(25);
    expect(startOfDay('2026-07-01', 'Europe/London')).toEqual(new Date('2026-06-30T23:00:00Z'));
  });
  it('the chart has a bar per day up to 31 days, then per month, also over New Year', () => {
    expect(chartBuckets({ from: '2026-01-01', to: '2026-01-31' })).toMatchObject({ bucket: 'day', bars: { length: 31, 0: { label: '1 Jan' } } });
    const long = chartBuckets({ from: '2025-11-30', to: '2026-01-01' });
    expect(long.bars.map((b) => b.label)).toEqual(['Nov 2025', 'Dec 2025', 'Jan 2026']);
    expect(long.keyOf('2025-12-09')).toBe('2025-12');
  });
  it('accepts exactly 366 days, not more', () => {
    expect(dashboardQuerySchema.safeParse({ range: 'custom', from: '2024-01-01', to: '2024-12-31' }).success).toBe(true);
    expect(dashboardQuerySchema.safeParse({ range: 'custom', from: '2024-01-01', to: '2025-01-01' }).success).toBe(false);
  });
});
