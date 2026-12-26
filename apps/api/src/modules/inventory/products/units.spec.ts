import { describeInUnits, toBaseQuantity } from '@stocklayer/shared';
import { memoryDb } from '../../../../test/support/memory-db.js';
import { toBaseQuantities } from './units.js';

const units = [{ name: 'box', factor: 10 }, { name: 'carton', factor: 120 }];

describe('units of measurement', () => {
  const db = () =>
    memoryDb({
      product: [{ id: 'p', name: 'Soap', unitLabel: 'pcs' }, { id: 'q', name: 'Rice', unitLabel: 'kg' }],
      productUnit: [{ productId: 'p', name: 'box', factor: 10 }, { productId: 'p', name: 'carton', factor: 120 }],
    }).tenant.db;

  it('converts each line to base units and keeps the order', async () => {
    const lines = [
      { productId: 'p', quantity: 2, unit: 'Carton' },
      { productId: 'q', quantity: 3.5 },
      { productId: 'p', quantity: 0.5, unit: 'box' },
      { productId: 'p', quantity: 7, unit: 'pcs' },
      { productId: 'p', quantity: -1, unit: 'box' },
    ];
    expect(await toBaseQuantities(db(), lines, 'items')).toEqual([240, 3.5, 5, 7, -10]);
  });
  it('refuses a unit the product does not have', async () => {
    await expect(toBaseQuantities(db(), [{ productId: 'q', quantity: 1, unit: 'carton' }], 'items')).rejects.toMatchObject({
      code: 'VALIDATION_FAILED', fields: { items: 'Rice has no unit "carton".' },
    });
  });
  it('refuses a result that is too large or rounds to zero', async () => {
    await expect(toBaseQuantities(db(), [{ productId: 'p', quantity: 9_000_000, unit: 'carton' }], 'items')).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await expect(toBaseQuantities(db(), [{ productId: 'p', quantity: 0.00001 }], 'items')).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
  });
  it('rounds to 4 decimals', () => expect(toBaseQuantity(0.1, 3)).toBe(0.3));
  it('writes a quantity in the biggest units first', () => {
    expect(describeInUnits(253, 'pcs', units)).toBe('2 carton + 1 box + 3 pcs');
    expect(describeInUnits(120, 'pcs', units)).toBe('1 carton');
    expect(describeInUnits(0, 'pcs', units)).toBe('0 pcs');
    expect(describeInUnits(-15, 'pcs', units)).toBe('-1 box + 5 pcs');
    expect(describeInUnits(5, 'kg', [])).toBe('5 kg');
  });
});
