// @vitest-environment node
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
const require = createRequire(import.meta.url);
const eslint = createRequire(require.resolve('eslint/package.json'));
const ajv = createRequire(eslint.resolve('ajv/package.json'));
const Ajv = eslint('ajv');
const BASE = 'https://example.test/schemas/rule.json';
const definitions = { level: { enum: ['off', 'warn', 'error'] } };
const cases = [
  { name: 'a local pointer', ref: '#/definitions/level' },
  { name: 'an absolute URI', ref: 'https://example.test/schemas/shared.json#/definitions/level' },
  { name: 'a relative URI', ref: 'shared.json#/definitions/level' },
  { name: 'a parent-relative URI', ref: '../schemas/shared.json#/definitions/level' },
];
describe('uri-js replacement in the ESLint dependency graph', () => {
  it('resolves the maintained fast-uri package from ajv 6', () => {
    expect(ajv('ajv/package.json').version).toMatch(/^6\./);
    expect(ajv('uri-js/package.json').name).toBe('fast-uri');
  });
  it.each(cases)('validates a rule schema that references $name', ({ ref }) => {
    const validator = new Ajv();
    validator.addSchema({ $id: 'https://example.test/schemas/shared.json', definitions });
    const validate = validator.compile({ $id: BASE, definitions, items: { $ref: ref } });
    expect(validate(['warn'])).toBe(true);
    expect(validate(['loud'])).toBe(false);
  });
  it('rejects a reference that no schema defines', () => {
    const schema = { $id: BASE, $ref: 'missing.json#/definitions/level' };
    expect(() => new Ajv().compile(schema)).toThrow(/can't resolve reference/);
  });
});
