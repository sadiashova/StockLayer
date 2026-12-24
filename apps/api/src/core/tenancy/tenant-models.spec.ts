import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { GLOBAL_READ_ONLY_MODELS, PLATFORM_ONLY_MODELS, TENANT_MODELS } from './tenant-models.js';

const schemaDir = join(dirname(fileURLToPath(import.meta.url)), '../../../prisma/schema');

/** Reads every *.prisma file and returns { modelName: hasOrganizationIdField }. */
function modelsInSchema(): Map<string, boolean> {
  const out = new Map<string, boolean>();
  for (const file of readdirSync(schemaDir).filter((f) => f.endsWith('.prisma'))) {
    const text = readFileSync(join(schemaDir, file), 'utf8').replace(/\/\/.*$/gm, '');
    for (const m of text.matchAll(/model\s+(\w+)\s*\{([^}]*)\}/g)) {
      out.set(m[1]!, /^\s*organizationId\s+String/m.test(m[2]!));
    }
  }
  return out;
}

describe('tenant model registry', () => {
  const models = modelsInSchema();

  it('finds the platform models (the parser works)', () => {
    expect(models.get('User')).toBe(true);
    expect(models.get('Plan')).toBe(false);
  });

  it('every model with organizationId is registered as a tenant model', () => {
    const missing = [...models].filter(([name, hasOrg]) => hasOrg && !TENANT_MODELS.has(name)).map(([n]) => n);
    expect(missing, 'Add these models to src/core/tenancy/tenant-models.ts').toEqual([]);
  });

  it('every model is classified (tenant, Organization, global catalogue or platform-only)', () => {
    const unclassified = [...models.keys()].filter(
      (n) => n !== 'Organization' && !TENANT_MODELS.has(n) && !GLOBAL_READ_ONLY_MODELS.has(n) && !PLATFORM_ONLY_MODELS.has(n),
    );
    expect(unclassified).toEqual([]);
  });

  it('every registered tenant model exists in the schema and really has organizationId', () => {
    for (const name of TENANT_MODELS) expect(models.get(name), name).toBe(true);
  });
});
