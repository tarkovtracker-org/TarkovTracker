/** What the player does at an objective's map location; each action has one glyph. */
export type MapObjectiveGlyphKind =
  'visit' | 'find' | 'plant' | 'mark' | 'shoot' | 'use' | 'extract' | 'other';
/** Legend tab order: the most common objective locations first. */
export const MAP_OBJECTIVE_GLYPH_LEGEND_KINDS = [
  'visit',
  'plant',
  'find',
  'mark',
  'shoot',
  'use',
  'extract',
  'other',
] as const satisfies readonly MapObjectiveGlyphKind[];
