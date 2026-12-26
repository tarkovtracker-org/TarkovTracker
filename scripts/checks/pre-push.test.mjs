// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { pushedCommits, skipReason } from './pre-push.mjs';
const sha = 'a'.repeat(40);
const zero = '0'.repeat(40);
const update = `refs/heads/topic ${sha} refs/heads/topic ${zero}\n`;
const deletion = `(delete) ${zero} refs/heads/topic ${sha}\n`;
const ready = {
  input: update,
  ci: false,
  prepared: true,
  launches: true,
  head: sha,
  changes: { paths: ['app/stores/tarkov.ts'] },
};
describe('pre-push Fallow gate', () => {
  it('audits a push that contains code', () => {
    expect(skipReason(ready)).toBeNull();
  });
  it('distinguishes commits from branch deletions and empty pushes', () => {
    expect(pushedCommits(update)).toEqual([sha]);
    expect(pushedCommits(deletion + update)).toEqual([sha]);
    expect(pushedCommits(deletion)).toEqual([]);
    expect(pushedCommits('')).toEqual([]);
  });
  it.each([
    ['CI', { ci: true }, /CI runs/],
    ['branch deletions', { input: deletion }, /no commits/],
    ['unprepared checkouts', { prepared: false }, /pnpm install/],
    ['a launcher that cannot start', { launches: false }, /does not start/],
    [
      'a commit that is not checked out',
      { head: 'b'.repeat(40) },
      /aaaaaaaa is not the checked-out/,
    ],
    ['a missing base', { changes: { paths: [], error: 'no base' } }, /git fetch/],
    ['documentation', { changes: { paths: ['docs/topic.md'] } }, /documentation/],
  ])('skips %s', (_name, override, reason) => {
    expect(skipReason({ ...ready, ...override })).toMatch(reason);
  });
});
