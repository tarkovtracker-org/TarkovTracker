import { describe, expect, it } from 'vitest';
import {
  changelogBulletKind,
  changelogBulletStats,
  changelogBulletText,
  sortByDateDesc,
  stripChangelogBulletVerb,
} from '@/utils/changelog';
describe('changelog bullet accessors', () => {
  it('reads text and stats from plain and detailed bullets', () => {
    const stats = { additions: 3, deletions: 1 };
    expect(changelogBulletText('Fixed maps.')).toBe('Fixed maps.');
    expect(changelogBulletText({ text: 'Added filters.', stats })).toBe('Added filters.');
    expect(changelogBulletStats('Fixed maps.')).toBeUndefined();
    expect(changelogBulletStats({ text: 'Added filters.' })).toBeUndefined();
    expect(changelogBulletStats({ text: 'Added filters.', stats })).toBe(stats);
  });
});
describe('sortByDateDesc', () => {
  it('orders newest days first without mutating the input and keeps same-day order', () => {
    const items = [
      { date: '2026-09-04', id: 'a' },
      { date: '2026-09-06', id: 'b' },
      { date: '2026-09-04', id: 'c' },
      { date: '2026-09-05', id: 'd' },
    ];
    expect(sortByDateDesc(items).map(({ id }) => id)).toEqual(['b', 'd', 'a', 'c']);
    expect(items.map(({ id }) => id)).toEqual(['a', 'b', 'c', 'd']);
  });
});
describe('changelogBulletKind', () => {
  it.each([
    ['Added map filters.', 'added'],
    ['FIXED stale totals.', 'fixed'],
    ['improved loading', 'improved'],
    ['Updatedwording', 'updated'],
    ['Changed the layout.', 'changed'],
    [' Added padding', 'changed'],
    ['', 'changed'],
  ])('classifies %j as %s', (text, kind) => {
    expect(changelogBulletKind(text)).toBe(kind);
  });
});
describe('stripChangelogBulletVerb', () => {
  it.each([
    ['Added map filters.', 'map filters'],
    ['fixed   stale totals', 'stale totals'],
    ['IMPROVED loading.', 'loading'],
    ['Updatedwording.', 'Updatedwording'],
    ['Improved', 'Improved'],
    ['Changed a.b.', 'Changed a.b'],
    ['Added dots..', 'dots.'],
  ])('shows %j as %j', (text, shown) => {
    expect(stripChangelogBulletVerb(text)).toBe(shown);
  });
});
