import type { GameMode } from '@/utils/constants';
export interface LeaderboardManifest {
  schema: number;
  version: string;
  published: number;
  totals: Record<GameMode, { ingested: number; indexed: number }>;
  pages: Record<string, number>;
}
export interface LeaderboardRanking {
  id: number;
  name: string;
  rank: number;
  updated: number;
  value: number;
}
