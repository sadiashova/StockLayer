import type { AuditService } from '../../../core/audit/audit.service.js';
import { RequestContext } from '../../../core/context/request-context.js';
import type { PlanLimitService } from '../../../core/limits/plan-limit.service.js';
import { memoryDb } from '../../../../test/support/memory-db.js';
import { authContext, store } from '../../../../test/support/unit.js';
import { WarehousesService } from './warehouses.service.js';

const run = <T>(work: () => Promise<T>) => RequestContext.run(store(authContext()), work);

function setup(seed: Parameters<typeof memoryDb>[0] = {}) {
  const db = memoryDb({ warehouse: [{ id: 'w', name: 'Main', code: 'W' }, { id: 'x', name: 'Other', code: 'X' }], ...seed });
  const log = vi.fn(async () => undefined);
  const limits = { createWithinLimit: (_r: string, work: (tx: unknown) => unknown) => work(db.tenant.db) } as unknown as PlanLimitService;
  return { db, log, service: new WarehousesService(db.tenant, limits, { log } as unknown as AuditService) };
}
const active = (t: ReturnType<typeof setup>) => t.db.rows('warehouse').find((w) => w.id === 'w')!.isActive;

describe('WarehousesService', () => {
  it('changes only the given fields, writes the audit log, and refuses a used code', () => run(async () => {
    const t = setup();
    await t.service.update('w', { name: 'Main 2', code: 'W' });
    expect(t.db.rows('warehouse')[0]).toMatchObject({ name: 'Main 2', code: 'W' });
    expect(t.log).toHaveBeenCalledWith(expect.objectContaining({ action: 'warehouse.update' }));
    await expect(t.service.update('w', { code: 'X' })).rejects.toMatchObject({ code: 'WAREHOUSE_CODE_TAKEN' });
    await expect(t.service.update('nope', { name: 'A' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  }));
  it('refuses a used code when creating', () => run(async () => {
    const t = setup();
    await expect(t.service.create({ name: 'B', code: 'X' })).rejects.toMatchObject({ code: 'WAREHOUSE_CODE_TAKEN' });
    expect(await t.service.create({ name: 'B', code: 'B' })).toMatchObject({ code: 'B' });
  }));
  it.each(['AVAILABLE', 'RESERVED'])('cannot be closed with %s stock', (quality) => run(async () => {
    const t = setup({ stockBalance: [{ productId: 'p', warehouseId: 'w', quality, quantity: 1 }] });
    await expect(t.service.deactivate('w')).rejects.toMatchObject({ code: 'WAREHOUSE_HAS_STOCK' });
    expect(active(t)).toBe(true);
  }));
  it('cannot be closed while goods are on the way to it', () => run(async () => {
    const t = setup({ stockTransfer: [{ id: 't', fromWarehouseId: 'x', toWarehouseId: 'w', status: 'DISPATCHED' }] });
    await expect(t.service.deactivate('w')).rejects.toMatchObject({ code: 'GOODS_IN_TRANSIT' });
  }));
  it('closes when it is empty', () => run(async () => {
    const t = setup({ stockBalance: [{ productId: 'p', warehouseId: 'w', quality: 'AVAILABLE', quantity: 0 }] });
    await t.service.deactivate('w');
    expect(active(t)).toBe(false);
    expect(t.log).toHaveBeenCalledWith(expect.objectContaining({ action: 'warehouse.deactivate' }));
  }));
});
