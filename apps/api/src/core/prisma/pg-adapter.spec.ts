import { createPgAdapter } from './pg-adapter.js';

describe('createPgAdapter', () => {
  it('accepts no schema, public, and a simple schema name', () => {
    for (const q of ['', '?schema=public', '?schema=t1']) expect(() => createPgAdapter(`postgresql://u:p@localhost:5432/x_test${q}`)).not.toThrow();
  });
  it('refuses a schema name that could change the connection options', () => {
    expect(() => createPgAdapter('postgresql://u:p@localhost:5432/x_test?schema=a%20-c%20role%3Dadmin')).toThrow(/Unsafe schema/);
  });
});
