import { randomUUID } from 'node:crypto';
import type { TenantPrismaService } from '../../src/core/tenancy/tenant-prisma.service.js';

/**
 * A very small in-memory stand-in for the tenant client, for UNIT tests of the stock
 * services (no PostgreSQL). It knows only the calls those services make. A failed
 * $transaction restores the state before it, like a real rollback; row locks and races
 * are NOT simulated: those are proven in the e2e tests with PostgreSQL.
 */
type Row = Record<string, any>;

/** relation name -> [table, field here, field there, is a list] */
const RELATIONS: Record<string, Record<string, [string, string, string, boolean]>> = {
  salesOrder: { items: ['salesOrderItem', 'id', 'salesOrderId', true], warehouse: ['warehouse', 'warehouseId', 'id', false] },
  salesOrderItem: { product: ['product', 'productId', 'id', false] },
  costLayerConsumption: { costLayer: ['costLayer', 'costLayerId', 'id', false] },
  product: { units: ['productUnit', 'id', 'productId', true] },
};
const DEFAULTS: Record<string, Row> = {
  salesOrderItem: { quantityReserved: 0, quantityDispatched: 0, quantityBackordered: 0, status: 'PENDING' },
  costLayerConsumption: { restoredQty: 0 },
  product: { status: 'ACTIVE', avgCostPerUnit: 0, unitLabel: 'pcs' },
  warehouse: { isActive: true },
};

const time = (v: unknown) => (v instanceof Date ? v.getTime() : v);

function matches(row: Row, where: Row = {}): boolean {
  return Object.entries(where).every(([key, cond]) => {
    if (cond === undefined) return true;
    if (key === 'OR') return (cond as Row[]).some((c) => matches(row, c));
    if (key === 'NOT') return !matches(row, cond as Row);
    if (key.includes('_')) return matches(row, cond as Row); // compound unique key
    const value = row[key] ?? null;
    if (cond === null || typeof cond !== 'object' || cond instanceof Date) return time(value) === time(cond);
    const known = ['in', 'gt', 'gte', 'lt', 'lte', 'not', 'startsWith'];
    const unknown = Object.keys(cond).filter((op) => !known.includes(op));
    if (unknown.length) throw new Error(`memory-db: filter ${key}.${unknown.join(',')} is not supported`);
    const c = cond as Row;
    return (
      (c.in === undefined || c.in.includes(value)) &&
      (c.gt === undefined || Number(time(value)) > Number(time(c.gt))) &&
      (c.gte === undefined || Number(time(value)) >= Number(time(c.gte))) &&
      (c.lt === undefined || Number(time(value)) < Number(time(c.lt))) &&
      (c.lte === undefined || Number(time(value)) <= Number(time(c.lte))) &&
      (c.not === undefined || value !== c.not) &&
      (c.startsWith === undefined || String(value).startsWith(c.startsWith))
    );
  });
}

export function memoryDb(seed: Record<string, Row[]> = {}) {
  let tables: Record<string, Row[]> = {};
  const table = (name: string) => (tables[name] ??= []);
  const insert = (name: string, data: Row) => {
    const row = { id: randomUUID(), organizationId: 'org-a', createdAt: new Date(), ...DEFAULTS[name], ...Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined)) };
    table(name).push(row);
    return row;
  };
  for (const [name, rows] of Object.entries(seed)) for (const r of rows) insert(name, r);

  const load = (name: string, row: Row, include: Row = {}): Row => {
    const out = { ...row };
    for (const [key, opts] of Object.entries(include)) {
      const rel = RELATIONS[name]?.[key];
      if (!rel || !opts) continue;
      const [target, here, there, list] = rel;
      const found = table(target).filter((r) => r[there] === row[here]).map((r) => load(target, r, opts.include));
      out[key] = list ? found : (found[0] ?? null);
    }
    return out;
  };
  const patch = (row: Row, data: Row) => {
    for (const [k, v] of Object.entries(data)) {
      if (v === undefined) continue;
      if (v?.increment !== undefined) row[k] = Number(row[k]) + Number(v.increment);
      else if (v?.decrement !== undefined) row[k] = Number(row[k]) - Number(v.decrement);
      else row[k] = v;
    }
    return row;
  };

  const model = (name: string) => {
    const find = (args: Row = {}) => {
      const rows = table(name).filter((r) => matches(r, args.where));
      const orders = [args.orderBy ?? []].flat().flatMap((o: Row) => Object.entries(o)).filter(([, dir]) => typeof dir === 'string');
      rows.sort((a, b) => {
        for (const [k, dir] of orders) {
          const [x, y] = [time(a[k]) as any, time(b[k]) as any];
          if (x !== y) return (x < y ? -1 : 1) * (dir === 'desc' ? -1 : 1);
        }
        return 0;
      });
      return rows.map((r) => load(name, r, { ...args.include, ...args.select }));
    };
    const one = (args: Row) => {
      const row = table(name).find((r) => matches(r, args.where));
      if (!row) throw new Error(`memory-db: no ${name} row for update`);
      return row;
    };
    return {
      findMany: async (args?: Row) => find(args),
      findFirst: async (args?: Row) => find(args)[0] ?? null,
      findUnique: async (args?: Row) => find(args)[0] ?? null,
      findUniqueOrThrow: async (args?: Row) => {
        const row = find(args)[0];
        if (!row) throw new Error(`memory-db: ${name} not found`);
        return row;
      },
      count: async (args?: Row) => find(args).length,
      create: async ({ data }: Row) => ({ ...insert(name, data) }),
      createMany: async ({ data }: Row) => ({ count: (data as Row[]).map((d) => insert(name, d)).length }),
      update: async (args: Row) => ({ ...patch(one(args), args.data) }),
    };
  };

  const client: Row = new Proxy({} as Row, {
    get(_t, name: string) {
      if (name === '$queryRaw') {
        // FOR UPDATE locks: "found" = the ids that exist. Advisory lock: the result is not used.
        return async (sql: { values: unknown[] }) => {
          const ids = new Set(Object.values(tables).flat().map((r) => r.id));
          return sql.values.slice(1).filter((id) => ids.has(id as string)).map((id) => ({ id }));
        };
      }
      if (name === '$transaction') {
        return async (work: (tx: unknown) => Promise<unknown>) => {
          const before = structuredClone(tables);
          try {
            return await work(client);
          } catch (err) {
            tables = before;
            throw err;
          }
        };
      }
      return name === 'then' ? undefined : model(name);
    },
  });

  return {
    tenant: { db: client } as unknown as TenantPrismaService,
    rows: (name: string) => table(name),
    snapshot: () => structuredClone(tables),
  };
}
