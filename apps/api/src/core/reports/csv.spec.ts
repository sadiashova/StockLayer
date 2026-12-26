import type { ReportTable } from '@stocklayer/shared';
import { csvCell, neutralizeFormula, toCsv } from './csv.js';
import { dhakaRange } from './report.service.js';

const report: ReportTable = {
  key: 'x', title: 'Stock balances', organization: '=HYPERLINK("http://evil")', currency: 'BDT',
  generatedAt: '2026-12-27T20:30:00.000Z', filters: [{ label: 'Warehouse', value: 'Tejgaon, Main' }], notes: [],
  columns: [{ key: 'name', label: 'Product', type: 'text' }, { key: 'qty', label: 'Qty', type: 'number' }, { key: 'at', label: 'When', type: 'date' }],
  rows: [{ name: "=cmd|'/C calc'!A0", qty: -5, at: '2026-12-27T20:30:00.000Z' }, { name: 'চাল "25 kg"', qty: 2.5, at: null }],
  totals: { qty: -2.5 },
};

describe('CSV export', () => {
  it.each(['=1+1', '+1', '-1', '@SUM(A1)', '\t=1', '\r=1', '\n=1', '  =1', '＝1'])('makes %j safe for spreadsheets', (text) => {
    expect(neutralizeFormula(text)).toBe(`'${text}`);
  });
  it('leaves normal text alone', () => {
    for (const t of ['RICE-25', 'a=b', 'info@x.test', '', '25 kg']) expect(neutralizeFormula(t)).toBe(t);
  });
  it('a formula hidden behind quotes and separators stays inside one cell', () => {
    expect(csvCell('x",=1+1')).toBe('"x"",=1+1"');
    expect(csvCell('a\n=1+1')).toBe('"a\n=1+1"');
    expect(csvCell('a;=1+1')).toBe('"a;=1+1"');
  });
  it('keeps negative numbers as numbers', () => {
    expect(csvCell(-12.5)).toBe('-12.5');
    expect(csvCell(null)).toBe('');
    expect(csvCell(Number.NaN)).toBe('');
  });
  it('writes the time (Asia/Dhaka), the filters, the header, the rows and the totals', () => {
    const lines = toCsv(report).split('\r\n');
    expect(lines[0]).toBe('\uFEFFReport,Stock balances');
    expect(lines[1]).toBe(`Organization,"'=HYPERLINK(""http://evil"")"`);
    expect(lines[2]).toBe('Generated at (Asia/Dhaka),2026-12-28 02:30:00');
    expect(lines).toContain('Filter: Warehouse,"Tejgaon, Main"');
    expect(lines).toContain('Product,Qty,When');
    expect(lines).toContain("'=cmd|'/C calc'!A0,-5,2026-12-28");
    expect(lines).toContain('"চাল ""25 kg""",2.5,');
    expect(lines).toContain('Total,-2.5,');
  });
  it('says so when no filter was used', () => {
    expect(toCsv({ ...report, filters: [] })).toContain('Filters,none');
  });
});

describe('dhakaRange', () => {
  it('covers whole days in Asia/Dhaka', () => {
    expect(dhakaRange('2026-12-01', '2026-12-01')).toEqual({ gte: new Date('2026-11-30T18:00:00Z'), lt: new Date('2026-12-01T18:00:00Z') });
    expect(dhakaRange()).toBeUndefined();
    expect(dhakaRange(undefined, '2026-12-01')).toEqual({ lt: new Date('2026-12-01T18:00:00Z') });
  });
});
