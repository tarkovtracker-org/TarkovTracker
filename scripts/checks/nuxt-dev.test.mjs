// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
const { scripts } = JSON.parse(readFileSync('package.json', 'utf8'));
describe('package scripts', () => {
  it('never use POSIX-only inline environment variables, which fail on Windows', () => {
    const inline = Object.entries(scripts).filter(([, command]) =>
      /(?:^|&&\s*)[A-Z_][A-Z0-9_]*=/.test(command)
    );
    expect(inline).toEqual([]);
  });
});
