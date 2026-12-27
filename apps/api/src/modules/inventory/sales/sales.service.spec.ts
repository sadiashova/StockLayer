import type { AuditService } from '../../../core/audit/audit.service.js';
import { RequestContext } from '../../../core/context/request-context.js';
import { memoryDb } from '../../../../test/support/memory-db.js';
import { authContext, store } from '../../../../test/support/unit.js';
import { StockService } from '../stock/stock.service.js';
import { SalesService } from './sales.service.js';

const DAY = 86_400_000;
const ago = (d: number) => new Date(Date.now() - d * DAY);
const audit = { track: (_e: unknown, work: () => unknown) => work(), log: async () => undefined } as unknown as AuditService;
const run = <T>(work: () => Promise<T>) => RequestContext.run(store(authContext()), work);

/** Rice: 60 @ 100 and 40 @ 120 (100 available). Milk: 5 expired + 5 fresh (10 available). */
function setup() {
  const db = memoryDb({
    warehouse: [{ id: 'w', name: 'Main' }],
    product: [{ id: 'rice', name: 'Rice', sku: 'R', avgCostPerUnit: 108 }, { id: 'milk', name: 'Milk', sku: 'M', avgCostPerUnit: 90 }],
    stockBalance: [
      { productId: 'rice', warehouseId: 'w', quality: 'AVAILABLE', quantity: 100 },
      { productId: 'milk', warehouseId: 'w', quality: 'AVAILABLE', quantity: 10 },
    ],
    costLayer: [
      { id: 'new', productId: 'rice', warehouseId: 'w', remainingQty: 40, unitCost: 120, receivedAt: ago(5), expiresAt: null },
      { id: 'old', productId: 'rice', warehouseId: 'w', remainingQty: 60, unitCost: 100, receivedAt: ago(20), expiresAt: null },
      { id: 'expired', productId: 'milk', warehouseId: 'w', remainingQty: 5, unitCost: 80, receivedAt: ago(40), expiresAt: ago(1) },
      { id: 'fresh', productId: 'milk', warehouseId: 'w', remainingQty: 5, unitCost: 100, receivedAt: ago(3), expiresAt: ago(-30) },
    ],
  });
  const stock = new StockService(db.tenant, audit);
  const sales = new SalesService(db.tenant, stock, audit);
  const qty = (productId: string, quality: string) =>
    Number(db.rows('stockBalance').find((b) => b.productId === productId && b.quality === quality)?.quantity ?? 0);
  const layer = (id: string) => Number(db.rows('costLayer').find((l) => l.id === id)!.remainingQty);
  const order = (productId: string, quantityOrdered: number, allowBackorder = false) =>
    sales.create({ warehouseId: 'w', items: [{ productId, quantityOrdered, unitPrice: 200 }], allowBackorder }, 'u') as Promise<any>;
  const invariant = () => {
    for (const p of ['rice', 'milk']) {
      const layers = db.rows('costLayer').filter((l) => l.productId === p).reduce((s, l) => s + Number(l.remainingQty), 0);
      expect(layers).toBeCloseTo(qty(p, 'AVAILABLE') + qty(p, 'RESERVED'), 4);
    }
  };
  return { db, sales, stock, qty, layer, order, invariant };
}

describe('tax on a sales order', () => {
  it('saves rate and amount; a later setting, and dispatch, change neither the order nor revenue and cost', () => run(async () => {
    const t = setup();
    const settings = t.db.rows('organizationSettings');
    settings.push({ id: 's', taxEnabled: true, taxRatePercent: 15 });
    const so = await t.order('rice', 70);
    expect(so).toMatchObject({ subtotal: 14_000, taxRatePercent: 15, taxAmount: 2100, total: 16_100 });
    settings[0]!.taxRatePercent = 5;
    await t.sales.fulfill(so.id, { items: [{ salesOrderItemId: so.items[0].id, quantityDispatched: 70 }] }, 'u');
    expect(await t.sales.get(so.id)).toMatchObject({ taxRatePercent: 15, taxAmount: 2100, total: 16_100 });
    // 60 x 100 + 10 x 120, and revenue without tax.
    expect(t.db.rows('cogsEntry')[0]).toMatchObject({ revenue: 14_000, fifoCost: 7200, wacCost: 7560 });
    expect(await t.order('rice', 1)).toMatchObject({ taxRatePercent: 5, taxAmount: 10, total: 210 });
  }));
  it('is zero when tax is off, also when a rate is still saved', () => run(async () => {
    const t = setup();
    t.db.rows('organizationSettings').push({ id: 's', taxEnabled: false, taxRatePercent: 15 });
    expect(await t.order('rice', 1)).toMatchObject({ subtotal: 200, taxRatePercent: 0, taxAmount: 0, total: 200 });
  }));
});

describe('stock reservation', () => {
  it('moves units from available to reserved and leaves the cost layers alone', () => run(async () => {
    const t = setup();
    const so = await t.order('rice', 30);
    expect([t.qty('rice', 'AVAILABLE'), t.qty('rice', 'RESERVED')]).toEqual([70, 30]);
    expect([t.layer('old'), t.layer('new')]).toEqual([60, 40]);
    expect(so.items[0]).toMatchObject({ quantityReserved: 30, quantityBackordered: 0 });
    t.invariant();
  }));
  it('refuses more than there is, counting what other orders already hold', () => run(async () => {
    const t = setup();
    await t.order('rice', 70);
    await expect(t.order('rice', 31)).rejects.toMatchObject({ code: 'INSUFFICIENT_STOCK' });
    expect(t.qty('rice', 'RESERVED')).toBe(70);
    await t.order('rice', 30);
    expect(t.qty('rice', 'AVAILABLE')).toBe(0);
  }));
  it('with a backorder reserves what is there and keeps the rest open', () => run(async () => {
    const t = setup();
    const so = await t.order('rice', 130, true);
    expect(so.items[0]).toMatchObject({ quantityReserved: 100, quantityBackordered: 30 });
    t.invariant();
  }));
  it('cancelling gives the reservation back; a second cancel is refused', () => run(async () => {
    const t = setup();
    const so = await t.order('rice', 25);
    await t.sales.cancel(so.id);
    expect([t.qty('rice', 'AVAILABLE'), t.qty('rice', 'RESERVED')]).toEqual([100, 0]);
    await expect(t.sales.cancel(so.id)).rejects.toMatchObject({ code: 'INVALID_STATUS' });
  }));
});

describe('order fulfilment', () => {
  it('uses the oldest layer first and writes revenue, FIFO and WAC cost', () => run(async () => {
    const t = setup();
    const so = await t.order('rice', 80);
    const done: any = await t.sales.fulfill(so.id, { items: [{ salesOrderItemId: so.items[0].id, quantityDispatched: 80 }] }, 'u');
    expect(done.status).toBe('FULFILLED');
    expect([t.layer('old'), t.layer('new')]).toEqual([0, 20]);
    expect(t.db.rows('cogsEntry')[0]).toMatchObject({ kind: 'SALE', quantity: 80, revenue: 16_000, fifoCost: 60 * 100 + 20 * 120, wacCost: 80 * 108 });
    t.invariant();
  }));
  it('a partial dispatch stays open and only the rest can follow', () => run(async () => {
    const t = setup();
    const so = await t.order('rice', 10);
    const line = so.items[0].id;
    const part: any = await t.sales.fulfill(so.id, { items: [{ salesOrderItemId: line, quantityDispatched: 4 }] }, 'u');
    expect(part.status).toBe('PARTIALLY_FULFILLED');
    await expect(t.sales.fulfill(so.id, { items: [{ salesOrderItemId: line, quantityDispatched: 7 }] }, 'u')).rejects.toMatchObject({ code: 'OVER_DISPATCH' });
    const done: any = await t.sales.fulfill(so.id, { items: [{ salesOrderItemId: line, quantityDispatched: 6 }] }, 'u');
    expect(done.status).toBe('FULFILLED');
    expect(t.qty('rice', 'RESERVED')).toBe(0);
  }));
  it('backordered units cannot be dispatched before stock arrives', () => run(async () => {
    const t = setup();
    const so = await t.order('rice', 101, true);
    await expect(t.sales.fulfill(so.id, { items: [{ salesOrderItemId: so.items[0].id, quantityDispatched: 101 }] }, 'u')).rejects.toMatchObject({ code: 'OVER_DISPATCH' });
  }));
});

describe('expired stock', () => {
  it('cannot be reserved: only the fresh units count', () => run(async () => {
    const t = setup();
    await expect(t.order('milk', 6)).rejects.toMatchObject({ code: 'INSUFFICIENT_STOCK' });
    const so = await t.order('milk', 5);
    await t.sales.fulfill(so.id, { items: [{ salesOrderItemId: so.items[0].id, quantityDispatched: 5 }] }, 'u');
    // The older but expired layer is skipped.
    expect([t.layer('expired'), t.layer('fresh')]).toEqual([5, 0]);
  }));
  it('expiring after the reservation blocks the dispatch', () => run(async () => {
    const t = setup();
    const so = await t.order('milk', 5);
    t.db.rows('costLayer').find((l) => l.id === 'fresh')!.expiresAt = ago(0.1);
    await expect(t.sales.fulfill(so.id, { items: [{ salesOrderItemId: so.items[0].id, quantityDispatched: 5 }] }, 'u')).rejects.toMatchObject({ code: 'EXPIRED_STOCK' });
    expect(t.qty('milk', 'RESERVED')).toBe(5);
  }));
  it('can be written off with an adjustment', () => run(async () => {
    const t = setup();
    await t.stock.adjust({ productId: 'milk', warehouseId: 'w', quantityChange: -5, note: 'expired' }, 'u');
    expect(t.layer('expired')).toBe(0);
    t.invariant();
  }));
});

describe('all or nothing', () => {
  it('when the second line fails, the order, the first reservation and the number are not kept', () => run(async () => {
    const t = setup();
    const before = t.db.snapshot();
    const input = { warehouseId: 'w', items: [{ productId: 'rice', quantityOrdered: 10, unitPrice: 1 }, { productId: 'milk', quantityOrdered: 6, unitPrice: 1 }] };
    await expect(t.sales.create(input, 'u')).rejects.toMatchObject({ code: 'INSUFFICIENT_STOCK' });
    expect(t.db.rows('salesOrder')).toEqual([]);
    expect(t.db.snapshot().stockBalance).toEqual(before.stockBalance);
  }));
});
