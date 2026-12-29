import { describe, it, expect } from 'vitest';
import { fuzzyMatch, fuzzyMatchScore } from '@/utils/fuzzySearch';
describe('fuzzySearch', () => {
  it.each([
    ['5.45x39', '5.45×39'],
    ['5.45×39', '5.45X39'],
  ])('matches %s and %s as the same caliber', (name, query) => {
    expect(fuzzyMatch(`${name}mm BP gs`, `${query} BP`)).toBe(true);
    expect(fuzzyMatchScore(name, query)).toBe(1);
    expect(fuzzyMatch('7.62x39mm BP', query)).toBe(false);
  });
  describe('fuzzyMatch', () => {
    it('returns true for exact match', () => {
      expect(fuzzyMatch('Hello World', 'Hello')).toBe(true);
    });
    it('returns true for case-insensitive match', () => {
      expect(fuzzyMatch('Hello World', 'hello')).toBe(true);
    });
    it('returns true for multi-word match (AND logic)', () => {
      expect(fuzzyMatch('AK-74M assault rifle', 'ak 74m')).toBe(true);
    });
    it('returns true for subsequence match', () => {
      expect(fuzzyMatch('Salewa First Aid Kit', 'salewa')).toBe(true);
      expect(fuzzyMatch('Salewa First Aid Kit', 'sfak')).toBe(true);
      expect(fuzzyMatch('Salewa', 'slea')).toBe(true);
    });
    it('returns false when words are missing', () => {
      expect(fuzzyMatch('AK-74M', 'ak 47')).toBe(false);
    });
    it('handles empty query', () => {
      expect(fuzzyMatch('Anything', '')).toBe(true);
    });
    it('handles empty text', () => {
      expect(fuzzyMatch('', 'query')).toBe(false);
    });
    it('handles diacritics', () => {
      expect(fuzzyMatch('café', 'cafe')).toBe(true);
      expect(fuzzyMatch('Crème Brûlée', 'creme brulee')).toBe(true);
    });
    it('rejects widely scattered subsequence matches', () => {
      expect(fuzzyMatch('Kill 7 scavs on Interchange from over 40 meters', '7n40')).toBe(false);
      expect(
        fuzzyMatch(
          'Secure keycard is buried in dorms inside the old Interchange loot extraction tunnel',
          'skibiditoilet'
        )
      ).toBe(false);
    });
  });
  describe('fuzzyMatchScore', () => {
    it('scores exact match highest', () => {
      expect(fuzzyMatchScore('test', 'test')).toBe(1);
    });
    it('scores startsWith high', () => {
      expect(fuzzyMatchScore('testing', 'test')).toBe(0.9);
    });
    it('scores includes high', () => {
      expect(fuzzyMatchScore('my testing', 'test')).toBe(0.8);
    });
    it('requires every word in a multi-word query', () => {
      expect(fuzzyMatchScore('AK-74', 'ak 47')).toBe(0);
      expect(fuzzyMatchScore('AK-74M assault rifle', 'ak 74m')).toBe(0.7);
    });
    it('scores initialisms while rejecting scattered subsequences', () => {
      expect(fuzzyMatchScore('Salewa First Aid Kit', 'sfak')).toBe(0.7);
      expect(fuzzyMatchScore('Kill 7 scavs on Interchange from over 40 meters', '7n40')).toBe(0);
    });
    it('keeps subsequence scores strictly below the initialism tier', () => {
      const score = fuzzyMatchScore('Salewa', 'slea');
      expect(score).toBeGreaterThan(0);
      expect(score).toBeLessThan(0.7);
      expect(score).toBeLessThanOrEqual(0.65);
    });
  });
  describe('subsequence scoring', () => {
    const score = (length: number, gap: number, run: number) =>
      0.3 + (length / (length + gap)) * 0.175 + (run / length) * 0.175;
    it.each<[name: string, text: string, query: string, expected: number]>([
      ['the smallest gap over an earlier match', 'axbxcyyabxc', 'abc', score(3, 1, 2)],
      ['the longest run among equal gaps', 'abxcdzaxbcd', 'abcd', score(4, 1, 3)],
      ['an earlier longer run among equal gaps', 'axbcdzabxcd', 'abcd', score(4, 1, 3)],
      ['a smaller gap over a longer run', 'abcdxxezabxcde', 'abcde', score(5, 1, 3)],
      ['a complete match when a later start is incomplete', 'axbxca', 'abc', score(3, 2, 1)],
      ['a gap at the limit for long queries', 'abcdxxxxefgh', 'abcdefgh', score(8, 4, 4)],
      ['UTF-16 code units', '\u{1F600}x\u{1F600}', '\u{1F600}\u{1F600}', score(4, 1, 2)],
      ['zero when the gap exceeds the minimum limit', 'axxxbc', 'abc', 0],
      ['zero when the gap exceeds a long query limit', 'abcdxxxxxefgh', 'abcdefgh', 0],
      ['zero without the first character', 'xyz', 'ab', 0],
      ['zero without the remaining characters', 'bxa', 'ab', 0],
    ])('scores %s', (_name, text, query, expected) => {
      expect(fuzzyMatchScore(text, query)).toBe(expected);
      expect(fuzzyMatch(text, query)).toBe(expected > 0);
    });
  });
});
