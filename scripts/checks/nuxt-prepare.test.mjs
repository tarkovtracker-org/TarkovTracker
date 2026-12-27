// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { findWarnings } from './nuxt-prepare.mjs';
const duplicate = 'Duplicated imports "UserProgressData", the one from "a.ts" has been ignored';
describe('findWarnings', () => {
  it('finds terminal and CI warning formats', () => {
    const output = `\u001B[43m\u001B[30m WARN \u001B[39m\u001B[49m ${duplicate}\r\n[warn] ${duplicate}\n`;
    expect(findWarnings(output)).toEqual([`WARN  ${duplicate}`, `[warn] ${duplicate}`]);
  });
  it('ignores progress output that only mentions warnings', () => {
    expect(findWarnings('ℹ Checked 3 files for warnings\n◆ Types generated in .nuxt.')).toEqual([]);
  });
});
