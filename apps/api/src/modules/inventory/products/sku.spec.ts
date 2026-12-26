import { nextSku, skuPart, skuPrefix } from './sku.js';

describe('automatic SKU', () => {
  it('uses three letters of the category and of the name', () => {
    expect(skuPrefix('Miniket rice 25 kg', 'Grocery')).toBe('GRO-MIN-');
    expect(skuPrefix('7 Up', 'Soft drinks')).toBe('SOF-7UP-');
  });
  it('has a readable fallback without a category or Latin letters', () => {
    expect(skuPrefix('চাল', null)).toBe('GEN-ITM-');
    expect(skuPart('é-1', 'X')).toBe('E1');
  });
  it('takes the number after the highest one and never reuses a gap', () => {
    expect(nextSku('GRO-MIN-', [])).toBe('GRO-MIN-0001');
    expect(nextSku('GRO-MIN-', ['GRO-MIN-0001', 'GRO-MIN-0007'])).toBe('GRO-MIN-0008');
    expect(nextSku('GRO-MIN-', ['GRO-MIN-9999'])).toBe('GRO-MIN-10000');
  });
  it('ignores SKUs that were typed by hand with another ending', () => {
    expect(nextSku('GRO-MIN-', ['GRO-MIN-BIG', 'GRO-MIN-0002-X', 'OTHER-0050'])).toBe('GRO-MIN-0001');
  });
});
