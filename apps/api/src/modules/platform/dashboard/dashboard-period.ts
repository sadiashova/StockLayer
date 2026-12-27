import { countDays, type DashboardPeriod, type DashboardQuery } from '@stocklayer/shared';

const DAY = 86_400_000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const formatters = new Map<string, Intl.DateTimeFormat>();
function parts(at: Date, timezone: string) {
  let f = formatters.get(timezone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
    });
    formatters.set(timezone, f);
  }
  const p = Object.fromEntries(f.formatToParts(at).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, clock: `${p.hour}:${p.minute}:${p.second}` };
}

/** Calendar day in the timezone, e.g. "2026-12-27". */
export const dayIn = (at: Date, timezone: string) => parts(at, timezone).day;

/** The moment a calendar day starts in the timezone (also right on days when the clocks change). */
export function startOfDay(day: string, timezone: string): Date {
  const utc = Date.parse(`${day}T00:00:00Z`);
  const offset = (at: number) => {
    const local = parts(new Date(at), timezone);
    return Date.parse(`${local.day}T${local.clock}Z`) - at;
  };
  const first = utc - offset(utc);
  return new Date(utc - offset(first));
}

export const addDays = (day: string, n: number) => new Date(Date.parse(day) + n * DAY).toISOString().slice(0, 10);

/** Turns the filter into days, and into a half-open time range for the database. */
export function resolvePeriod(q: DashboardQuery, timezone: string, now = new Date()): { period: DashboardPeriod; createdAt: { gte: Date; lt: Date } } {
  const today = dayIn(now, timezone);
  const [from, to] = {
    today: [today, today],
    '7d': [addDays(today, -6), today],
    '30d': [addDays(today, -29), today],
    month: [`${today.slice(0, 7)}-01`, today],
    custom: [q.from ?? today, q.to ?? today],
  }[q.range] as [string, string];
  return {
    period: { range: q.range, from, to, timezone },
    createdAt: { gte: startOfDay(from, timezone), lt: startOfDay(addDays(to, 1), timezone) },
  };
}

/** Empty chart bars for the period: per day up to 31 days, otherwise per month. */
export function chartBuckets(period: Pick<DashboardPeriod, 'from' | 'to'>) {
  const bucket = countDays(period.from, period.to) <= 31 ? ('day' as const) : ('month' as const);
  const bars: { key: string; label: string; value: number }[] = [];
  if (bucket === 'day') {
    for (let d = period.from; d <= period.to; d = addDays(d, 1)) bars.push({ key: d, label: `${Number(d.slice(8))} ${MONTHS[Number(d.slice(5, 7)) - 1]}`, value: 0 });
  } else {
    let [year, month] = period.from.split('-').map(Number) as [number, number];
    for (let key = period.from.slice(0, 7); key <= period.to.slice(0, 7); ) {
      bars.push({ key, label: `${MONTHS[month - 1]} ${year}`, value: 0 });
      month += 1;
      if (month > 12) [year, month] = [year + 1, 1];
      key = `${year}-${String(month).padStart(2, '0')}`;
    }
  }
  return { bucket, bars, keyOf: (day: string) => (bucket === 'day' ? day : day.slice(0, 7)) };
}
