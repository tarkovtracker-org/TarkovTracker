// Effect phrases worth bolding, per catalog language. The patterns are bounded alternations of
// literals plus number branches. A number branch that needs a unit after the digits can fail
// after consuming a long digit run, and a search that restarts inside that run would be
// quadratic, so those branches may only start at the beginning of a run: `(?<!\d)` sits after
// the optional sign so a signed number still starts at its sign.
const english =
  /(?:\blevel \d+|[+−-]?(?<!\d)\d+(?:\.\d+)?(?:%| health regeneration| arm and leg stamina points| kg| seconds?| days?| Fence reputation)(?: (?:faster|slower|more slowly|more|less|later|each))?|twice as fast|solo play|without inspecting|\bheavy bleed\b|Found in Raid status|\bFresh Wound\b)/gi;
const gap = '[ \\u00a0\\u202f]';
const german = new RegExp(
  [
    '\\bStufe \\d+',
    `[+\\u2212-]?(?<!\\d)\\d+(?:,\\d+)?(?:${gap}?%|${gap}(?:Gesundheitsregeneration|(?:zusätzliche )?Ausdauerpunkte(?: in Armen und Beinen)?|kg|Sekunden?|Tag(?:e|en)?)(?!\\p{L}))(?:${gap}(?:schneller|langsamer|mehr|weniger|später|früher)(?!\\p{L}))?`,
    '(?<![\\p{L}\\p{N}])[+\\u2212-]\\d+(?:,\\d+)?',
    'doppelt so schnell',
    '\\bSolospiel(?!\\p{L})',
    'ohne sie vorher zu untersuchen',
    '\\bschwer(?:e[nmrs]?)? Blutung(?:en)?(?!\\p{L})',
    '\\bFrisch(?:e[nmrs]?)? Wunde(?:n)?(?!\\p{L})',
    'In einem Raid gefunden',
  ].join('|'),
  'giu'
);
const neutral = new RegExp(`[+\\u2212-]?\\d+(?:[.,]\\d+)?(?:${gap}?%)?`, 'g');
const patterns: Record<string, RegExp> = { en: english, de: german };
export function highlightEffect(text: string, language: string): string {
  const pattern = Object.hasOwn(patterns, language) ? patterns[language]! : neutral;
  return text.replace(pattern, '**$&**');
}
