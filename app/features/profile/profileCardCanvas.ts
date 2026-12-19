import type { ProfileAccentTheme } from '@/features/profile/profileCustomization';
export interface OperatorCardPayload {
  displayName: string;
  handle: string | null;
  modeLabel: string;
  faction: string;
  level: number;
  prestigeLevel: number;
  supporterLabel: string | null;
  bio: string;
  accent: ProfileAccentTheme;
  stats: Array<{ label: string; value: string; sub: string; percent: number }>;
  footerUrl: string;
}
const CARD_WIDTH = 1200;
const CARD_HEIGHT = 630;
const ACCENT_TOKEN: Record<ProfileAccentTheme, string> = {
  mode: '--color-primary-400',
  usec: '--color-pve-400',
  bear: '--color-error-400',
  labs: '--color-secondary-400',
  kappa: '--color-kappa-400',
  supporter: '--color-supporter-400',
};
const readCssToken = (styles: CSSStyleDeclaration | null, token: string, fallback: string) =>
  styles?.getPropertyValue(token).trim() || fallback;
const resolvePalette = (accent: ProfileAccentTheme) => {
  const styles =
    typeof window !== 'undefined' ? window.getComputedStyle(document.documentElement) : null;
  return {
    bg: readCssToken(styles, '--color-surface-950', 'rgb(10, 10, 10)'),
    panel: readCssToken(styles, '--color-surface-900', 'rgb(23, 23, 23)'),
    raised: readCssToken(styles, '--color-surface-800', 'rgb(38, 38, 38)'),
    text: readCssToken(styles, '--color-surface-50', 'rgb(250, 250, 250)'),
    muted: readCssToken(styles, '--color-surface-400', 'rgb(163, 163, 163)'),
    border: readCssToken(styles, '--color-surface-700', 'rgb(64, 64, 64)'),
    accent: readCssToken(styles, ACCENT_TOKEN[accent], 'rgb(198, 145, 89)'),
  };
};
type Palette = ReturnType<typeof resolvePalette>;
const drawRoundedRect = (
  ctx: CanvasRenderingContext2D,
  rect: { x: number; y: number; w: number; h: number; r: number }
) => {
  ctx.beginPath();
  ctx.roundRect(rect.x, rect.y, rect.w, rect.h, rect.r);
};
const drawBadge = (
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  palette: Palette
): number => {
  ctx.font = '600 18px ui-monospace, SFMono-Regular, monospace';
  const width = Math.ceil(ctx.measureText(text).width) + 28;
  drawRoundedRect(ctx, { x, y, w: width, h: 36, r: 8 });
  ctx.fillStyle = palette.raised;
  ctx.fill();
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = palette.text;
  ctx.fillText(text, x + 14, y + 24);
  return x + width + 12;
};
const drawBadges = (ctx: CanvasRenderingContext2D, data: OperatorCardPayload, palette: Palette) => {
  let cursorX = 64;
  cursorX = drawBadge(ctx, data.modeLabel, cursorX, 170, palette);
  cursorX = drawBadge(ctx, data.faction, cursorX, 170, palette);
  if (data.prestigeLevel > 0) {
    cursorX = drawBadge(ctx, `PRESTIGE ${data.prestigeLevel}`, cursorX, 170, palette);
  }
  if (data.supporterLabel) drawBadge(ctx, data.supporterLabel, cursorX, 170, palette);
};
const drawStatCard = (
  ctx: CanvasRenderingContext2D,
  stat: OperatorCardPayload['stats'][number],
  index: number,
  palette: Palette
) => {
  const x = 64 + index * 364;
  const y = 320;
  const w = 344;
  const h = 196;
  drawRoundedRect(ctx, { x, y, w, h, r: 16 });
  ctx.fillStyle = palette.raised;
  ctx.fill();
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = palette.muted;
  ctx.font = '600 16px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText(stat.label.toUpperCase(), x + 28, y + 44);
  ctx.fillStyle = palette.text;
  ctx.font = '700 44px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText(stat.value, x + 28, y + 102);
  ctx.fillStyle = palette.muted;
  ctx.font = '400 18px ui-sans-serif, system-ui, sans-serif';
  ctx.fillText(stat.sub, x + 28, y + 136);
  drawRoundedRect(ctx, { x: x + 28, y: y + 160, w: w - 56, h: 8, r: 4 });
  ctx.fillStyle = palette.panel;
  ctx.fill();
  const fillWidth = Math.max(8, ((w - 56) * Math.min(100, Math.max(0, stat.percent))) / 100);
  drawRoundedRect(ctx, { x: x + 28, y: y + 160, w: fillWidth, h: 8, r: 4 });
  ctx.fillStyle = palette.accent;
  ctx.fill();
};
const drawLevelBlock = (ctx: CanvasRenderingContext2D, level: number, palette: Palette) => {
  drawRoundedRect(ctx, { x: 956, y: 64, w: 180, h: 142, r: 16 });
  ctx.fillStyle = palette.raised;
  ctx.fill();
  ctx.strokeStyle = palette.accent;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = palette.muted;
  ctx.font = '600 16px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText('LEVEL', 984, 102);
  ctx.fillStyle = palette.text;
  ctx.font = '700 62px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText(String(level), 984, 174);
};
const fitText = (ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string => {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let end = text.length;
  while (end > 1 && ctx.measureText(`${text.slice(0, end)}…`).width > maxWidth) end -= 1;
  return `${text.slice(0, end)}…`;
};
const drawCard = (ctx: CanvasRenderingContext2D, data: OperatorCardPayload, palette: Palette) => {
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);
  drawRoundedRect(ctx, { x: 24, y: 24, w: CARD_WIDTH - 48, h: CARD_HEIGHT - 48, r: 22 });
  ctx.fillStyle = palette.panel;
  ctx.fill();
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = palette.accent;
  ctx.fillRect(24, 24, CARD_WIDTH - 48, 6);
  ctx.fillStyle = palette.text;
  ctx.font = '700 52px ui-sans-serif, system-ui, sans-serif';
  ctx.fillText(fitText(ctx, data.displayName, 860), 64, 114);
  if (data.handle) {
    ctx.fillStyle = palette.muted;
    ctx.font = '500 22px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(fitText(ctx, `@${data.handle}`, 860), 64, 148);
  }
  drawLevelBlock(ctx, data.level, palette);
  drawBadges(ctx, data, palette);
  ctx.fillStyle = palette.muted;
  ctx.font = '400 24px ui-sans-serif, system-ui, sans-serif';
  ctx.fillText(fitText(ctx, data.bio, CARD_WIDTH - 128), 64, 266);
  data.stats.slice(0, 3).forEach((stat, index) => drawStatCard(ctx, stat, index, palette));
  ctx.fillStyle = palette.muted;
  ctx.font = '500 18px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText(fitText(ctx, data.footerUrl || 'tarkovtracker.org', CARD_WIDTH - 128), 64, 568);
};
/** Renders a 1200x630 operator showcase PNG suitable for Discord or social sharing. */
export const renderOperatorCardBlob = (data: OperatorCardPayload): Promise<Blob | null> => {
  if (typeof document === 'undefined') return Promise.resolve(null);
  const canvas = document.createElement('canvas');
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) return Promise.resolve(null);
  drawCard(ctx, data, resolvePalette(data.accent));
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
};
export const downloadOperatorCard = (blob: Blob, filename: string): void => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
};
export const copyOperatorCardImage = async (blob: Blob): Promise<'copied' | 'downloaded'> => {
  if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      return 'copied';
    } catch {
      // Clipboard image permission denied or unsupported; download cleanly instead.
    }
  }
  downloadOperatorCard(blob, 'tarkovtracker-operator.png');
  return 'downloaded';
};
