export const UNTAR_CONTROL_PREVIEW_ID = 'preview:untar-control';
export const UNTAR_CONTROL_POSTER_URL = 'https://t.me/escapefromtarkovEN/7003';
export interface PreviewPerk<Points extends number | null = number | null> {
  id: string;
  name: string;
  description: string;
  points: Points;
  exclusiveToPerks: string[];
  imageLink: string | null;
}
export interface SeasonTexts {
  data: Record<string, string>;
}
// Optional translated tables keyed `season_<language>` (for example `season_de`) with the same
// keys as `season_en`; any key a table lacks falls back to English.
export type LocalizedSeasonTexts = { [table: `season_${string}`]: SeasonTexts | undefined };
export type SeasonPreview = SeasonPreviewBase & LocalizedSeasonTexts;
interface SeasonPreviewBase {
  provisional: true;
  source: string;
  season: {
    data: {
      id: string;
      name: string;
      start: null;
      end: null;
      perks: { common: PreviewPerk<null>[]; personal: PreviewPerk<number>[] };
    };
    translations: string[];
  };
  season_en: SeasonTexts;
}
