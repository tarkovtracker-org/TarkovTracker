import type { GridCell } from '@tarkovtracker/rateye-ts';
export const SCAN_LIMITS = {
  fileBytes: 32 * 1024 * 1024,
  pixels: 16_777_216,
  axis: 16_384,
  cells: 512,
  shardBytes: 24 * 1024 * 1024,
  decodedShardBytes: 48 * 1024 * 1024,
  quantity: 1_000_000,
} as const;
export type ScanRect = GridCell;
export interface ScanItem {
  id: string;
  name: string;
  shortName: string;
  width: number;
  height: number;
  maxStack: number;
  /** Original Tarkov.dev item-category IDs, not inferred from names. */
  categoryIds?: string[];
  /** Original upstream icon background tint. */
  backgroundColor?: string;
}
/** Item pictures from the live item data, for showing the player what a match looks like. */
export interface ScanItemImages {
  /** The item as drawn in a stash grid, at its in-game size. */
  grid?: string;
  /** The square icon. */
  icon?: string;
}
export interface ScanShard {
  file: string;
  sha256: string;
  bytes: number;
  decodedBytes: number;
}
export interface ScanCatalog {
  version: 1;
  featureVersion: number;
  builtAt: string;
  items: ScanItem[];
  missing: string[];
  shards: Record<string, ScanShard>;
  /** Short-name templates of resizable items, fetched only for unresolved cells. */
  labels?: ScanShard;
}
export interface ScanCandidate {
  itemId: string;
  score: number;
  /** Icon art and short-name similarity behind `score`. */
  artScore: number;
  textScore: number;
}
export interface ScanCell extends ScanRect {
  key: number;
  empty: boolean;
  candidates: ScanCandidate[];
  margin: number;
  backgroundColor?: 'blue';
  backgroundReranked?: true;
  /** A striped padlock was corrected for before matching. Says nothing about identity. */
  lockOverlay?: true;
  /** Candidates come from the visible short name alone. Require manual review when true. */
  labelOnly?: 'unique' | 'shared';
  /** A clear found-in-raid checkmark was seen on the item. */
  fir: boolean;
  /**
   * The stack count printed on the item: 1 when the corner shows no count, as the game does
   * for a single item, or null when the corner could not be read.
   */
  stack: number | null;
}
export interface ScanResult {
  width: number;
  height: number;
  sourceHash: string;
  cells: ScanCell[];
  catalog: ScanCatalog;
  preview: Blob;
}
export type RaidStatus = 'unknown' | 'fir' | 'non_fir';
export interface ReviewedCell {
  cell: ScanCell;
  itemId: string;
  quantity: number | null;
  raidStatus: RaidStatus;
  reviewed: boolean;
  excluded: boolean;
  /** Unconfirmed, but nothing this could be is required. Derived; never counted. */
  omitted?: boolean;
  /** The player picked the item, so the row is never omitted again. */
  chosen?: boolean;
}
export type ScanCommand =
  { op: 'scan'; file: File; rects?: ScanRect[] } | { op: 'rects'; rects: ScanRect[] };
export type ScanReply =
  | { type: 'progress'; stage: 'decode' | 'catalog' | 'match'; done: number; total: number }
  | { type: 'result'; result: ScanResult }
  | { type: 'error'; error: string };
export const scanError = (code: string): Error => new Error(`stash_import.errors.${code}`);
