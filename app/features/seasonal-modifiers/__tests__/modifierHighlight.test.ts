// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { highlightEffect } from '@/features/seasonal-modifiers/modifierHighlight';
// Unit-bearing number branches must not restart inside a long digit run (quadratic backtracking).
// Quadratic code needs seconds for this input; linear code needs well under a millisecond.
const RUN = 60_000;
const BOUND_MS = 400;
const hostile = {
  'digits then letter': '9'.repeat(RUN) + 'x',
  'digits then space and letter': '9'.repeat(RUN) + ' zz',
  'signed digits': '-' + '9'.repeat(RUN) + 'x',
  'decimal point digits': '1.' + '9'.repeat(RUN) + 'x',
  'decimal comma digits': '1,' + '9'.repeat(RUN) + 'x',
  'many numbers': '1 '.repeat(RUN / 2) + 'x',
};
describe('effect highlighting stays linear on hostile input', () => {
  for (const language of ['en', 'de', 'fr', '__proto__']) {
    for (const [label, input] of Object.entries(hostile)) {
      it(`${language}: ${label}`, () => {
        const start = performance.now();
        const output = highlightEffect(input, language);
        expect(performance.now() - start).toBeLessThan(BOUND_MS);
        expect(output.replaceAll('**', '')).toBe(input);
      });
    }
  }
  it('still starts a signed number at its sign and takes the whole digit run', () => {
    expect(highlightEffect('1-5 kg and 12345 kg', 'en')).toBe('1**-5 kg** and **12345 kg**');
    expect(highlightEffect('1-5 kg und 12345 kg', 'de')).toBe('1**-5 kg** und **12345 kg**');
    expect(highlightEffect('+12,5 % mehr', 'de')).toBe('**+12,5 % mehr**');
    expect(highlightEffect('12.5 days later', 'en')).toBe('**12.5 days later**');
  });
});
describe('effect highlight phrases', () => {
  it.each([
    [
      'heavy bleeding, Fresh Wounds, heavy bleed, Fresh Wound',
      'heavy bleeding, Fresh Wounds, **heavy bleed**, **Fresh Wound**',
    ],
    ['+2%,-5%,\u221210%', '**+2%**,**-5%**,**\u221210%**'],
  ])('highlights whole English terms in %s', (input, expected) => {
    expect(highlightEffect(input, 'en')).toBe(expected);
  });
  it.each([
    ['Stufe 40 und doppelt so schnell', '**Stufe 40** und **doppelt so schnell**'],
    [
      '25 % schneller, 25\u00a0% weniger, 5 kg später',
      '**25 % schneller**, **25\u00a0% weniger**, **5 kg später**',
    ],
    [
      '600 Sekunden lang +1 Gesundheitsregeneration',
      '**600 Sekunden** lang **+1 Gesundheitsregeneration**',
    ],
    ['Ansehen von \u22127,0 bei Fence', 'Ansehen von **\u22127,0** bei Fence'],
    [
      'im Solospiel; schweren Blutung; Frische Wunde',
      'im **Solospiel**; **schweren Blutung**; **Frische Wunde**',
    ],
    ['Status „In einem Raid gefunden“', 'Status „**In einem Raid gefunden**“'],
    [
      'Frische Wundversorgung, Solospielern, 30 Tageslicht',
      'Frische Wundversorgung, Solospielern, 30 Tageslicht',
    ],
  ])('highlights whole German terms in %s', (input, expected) => {
    expect(highlightEffect(input, 'de')).toBe(expected);
  });
  it('highlights only numbers in other languages', () => {
    expect(highlightEffect('Niveau 40, 25 % de plus, 3,5', 'fr')).toBe(
      'Niveau **40**, **25 %** de plus, **3,5**'
    );
  });
});
