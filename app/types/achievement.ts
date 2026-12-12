export interface Achievement {
  id: string;
  name: string;
  description: string;
  hidden: boolean;
  rarity: string;
  adjustedPlayersCompletedPercent?: number;
  imageLink?: string;
  wikiLink?: string;
  devLink?: string;
}
