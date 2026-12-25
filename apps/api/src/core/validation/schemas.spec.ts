import { loginSchema, passwordSchema, registerSchema } from '@stocklayer/shared';
import { ZodValidationPipe } from './zod-validation.pipe.js';
import { AppError } from '../errors/app-error.js';

const valid = {
  organization: { name: 'Acme', email: 'Acme@Example.Test ', businessType: 'RETAILER' },
  owner: { name: 'Owner', email: 'owner@example.test', password: 'Strong-pass-1' },
  settings: {
    currency: 'BDT', timezone: 'Asia/Dhaka', dateFormat: 'DD/MM/YYYY', taxEnabled: false,
    taxRatePercent: 0, pricesIncludeTax: false, defaultUnit: 'pcs',
  },
};

describe('password rules (boundary values)', () => {
  it.each([
    ['9 characters', 'abcdefgh1', false],
    ['10 characters', 'abcdefghi1', true],
    ['128 characters', 'a1'.repeat(64), true],
    ['129 characters', 'a1'.repeat(64) + 'x', false],
    ['no number', 'abcdefghijk', false],
    ['no letter', '12345678901', false],
  ])('%s', (_label, password, ok) => {
    expect(passwordSchema.safeParse(password).success).toBe(ok);
  });
});

describe('registerSchema', () => {
  it('accepts valid input and normalises emails (trim + lower case)', () => {
    const parsed = registerSchema.parse(valid);
    expect(parsed.organization.email).toBe('acme@example.test');
  });

  it('requires a tax rate above 0 when tax is on', () => {
    const r = registerSchema.safeParse({ ...valid, settings: { ...valid.settings, taxEnabled: true, taxRatePercent: 0 } });
    expect(r.success).toBe(false);
    expect(r.error!.issues[0].path).toEqual(['settings', 'taxRatePercent']);
  });

  it.each([
    ['unknown business type', { organization: { ...valid.organization, businessType: 'PIRATE' } }],
    ['unsupported currency', { settings: { ...valid.settings, currency: 'XYZ' } }],
    ['tax rate over 100', { settings: { ...valid.settings, taxEnabled: true, taxRatePercent: 100.01 } }],
    ['negative tax rate', { settings: { ...valid.settings, taxRatePercent: -1 } }],
    ['one-letter organization name', { organization: { ...valid.organization, name: 'A' } }],
  ])('rejects %s', (_label, patch) => {
    expect(registerSchema.safeParse({ ...valid, ...patch }).success).toBe(false);
  });

  it('drops unknown fields (no mass assignment)', () => {
    const parsed = registerSchema.parse({ ...valid, owner: { ...valid.owner, isSuperAdmin: true }, organizationId: 'x' });
    expect(parsed.owner).not.toHaveProperty('isSuperAdmin');
    expect(parsed).not.toHaveProperty('organizationId');
  });
});

describe('ZodValidationPipe', () => {
  it('returns cleaned data or throws VALIDATION_FAILED with field messages', () => {
    const pipe = new ZodValidationPipe(loginSchema);
    expect(pipe.transform({ email: ' A@B.test ', password: 'x' })).toEqual({ email: 'a@b.test', password: 'x' });
    try {
      pipe.transform({ email: 'nope', password: '' });
      throw new Error('should have thrown');
    } catch (err) {
      expect(err).toBeInstanceOf(AppError);
      expect((err as AppError).fields).toMatchObject({ email: 'Enter a valid email address.', password: 'Password is required.' });
    }
  });
});
