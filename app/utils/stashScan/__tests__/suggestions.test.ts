import { describe, expect, it } from 'vitest';
import { suggestedCandidates } from '@/utils/stashScan/suggestions';
import type { ScanCell, ScanItem } from '@/utils/stashScan/types';
const items = new Map<string, ScanItem>(
  (['blue', 'yellow', 'default'] as const).map((backgroundColor) => [
    backgroundColor,
    {
      id: backgroundColor,
      name: backgroundColor,
      shortName: backgroundColor,
      width: 1,
      height: 1,
      maxStack: 1,
      backgroundColor,
    },
  ])
);
const candidate = (itemId: string, artScore: number, textScore: number) => ({
  itemId,
  artScore,
  textScore,
  score: (artScore + textScore) / 2,
});
const offered = (candidates: ScanCell['candidates'], extra: Partial<ScanCell> = {}) =>
  suggestedCandidates({ candidates, ...extra } as ScanCell, items).map(({ itemId }) => itemId);
const best = candidate('best', 0.65, 0.76);
describe('stash suggestions', () => {
  it('drops a candidate only when it is clearly worse on both art and label', () => {
    expect(offered([best, candidate('noise', 0.58, 0.67)])).toEqual(['best']);
    expect(offered([best, candidate('sameArt', 0.65, 0.66)])).toEqual(['best', 'sameArt']);
    expect(offered([best, candidate('sameLabel', 0.58, 0.76)])).toEqual(['best', 'sameLabel']);
    expect(offered([best, candidate('close', 0.61, 0.72)])).toEqual(['best', 'close']);
  });
  it('keeps the measured correct bandage trailing 0.054 in art and 0.090 in label', () => {
    // Measured on a shifted bandage cell of a second inventory capture.
    const reading = [candidate('top', 0.727, 0.546), candidate('correct', 0.673, 0.456)];
    expect(offered(reading.map((c) => ({ ...c, score: 0.6 })))).toEqual(['top', 'correct']);
  });
  it('retains a candidate trailing 0.054 on both signals', () => {
    const reading = [candidate('top', 0.727, 0.546), candidate('correct', 0.673, 0.492)];
    expect(offered(reading.map((c) => ({ ...c, score: 0.6 })))).toEqual(['top', 'correct']);
  });
  it('keeps exact ties, including label-only readings with no art score', () => {
    expect(offered([best, candidate('twin', 0.65, 0.76)])).toEqual(['best', 'twin']);
    const labels = [candidate('preset', 0, 0.93), candidate('base', 0, 0.9)];
    expect(offered(labels.map((c) => ({ ...c, score: c.textScore })))).toEqual(['preset', 'base']);
  });
  it('still requires the score window, the floor and a compatible observed tint', () => {
    expect(offered([best, candidate('far', 0.9, 0.3)])).toEqual(['best']);
    expect(offered([candidate('weak', 0.4, 0.5)])).toEqual([]);
    expect(offered([])).toEqual([]);
    const tinted = [
      candidate('blue', 0.99, 0.4),
      candidate('yellow', 0.99, 0.45),
      candidate('default', 0.7, 0.69),
    ];
    const observed = { backgroundColor: 'blue', backgroundReranked: true } as const;
    expect(offered(tinted, observed)).toEqual(['blue']);
    expect(offered(tinted)).toEqual(['blue', 'yellow', 'default']);
  });
});
