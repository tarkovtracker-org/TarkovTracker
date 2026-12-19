import { DAY_MS, type ProfileTranslate } from '@/features/profile/profileProgressionHelpers';
import type { TimelineEvent } from '@/features/profile/profileTypes';
import type { Achievement } from '@/types/achievement';
import type { TraderProgress, UserProgressData } from '@/types/progress';
import type { Trader } from '@/types/tarkov';
export type AchievementRarityTier = 'mythic' | 'legendary' | 'rare' | 'common';
export interface ShowcaseAchievement {
  entry: Achievement;
  pinned: boolean;
  rarity: AchievementRarityTier;
  percentLabel: string;
}
export interface HeatmapCell {
  dateKey: string;
  count: number;
  level: 0 | 1 | 2 | 3 | 4;
}
export interface TraderStanding {
  id: string;
  name: string;
  imageLink?: string;
  level: number;
  maxLevel: number;
  reputation: number;
  isMax: boolean;
}
const ONE_HOUR_MS = 60 * 60 * 1000;
const PERCENT_DIVISOR = 100;
const RARITY_STYLES: Record<AchievementRarityTier, { border: string; badge: string }> = {
  mythic: {
    border: 'border-kappa-500/40 bg-kappa-950/30 light:bg-kappa-50',
    badge: 'border-kappa-500/40 bg-kappa-700/25 text-kappa-200 light:text-kappa-800',
  },
  legendary: {
    border: 'border-lightkeeper-500/40 bg-lightkeeper-950/25 light:bg-lightkeeper-50',
    badge:
      'border-lightkeeper-500/40 bg-lightkeeper-700/25 text-lightkeeper-200 light:text-lightkeeper-800',
  },
  rare: {
    border: 'border-info-500/35 bg-info-950/20 light:bg-info-50',
    badge: 'border-info-500/35 bg-info-700/25 text-info-200 light:text-info-800',
  },
  common: {
    border: 'border-line bg-surface-900/70',
    badge: 'border-line bg-surface-800 text-surface-300',
  },
};
export const showcaseRarityStyles = (tier: AchievementRarityTier) => RARITY_STYLES[tier];
export const classifyAchievementRarity = (percent: number | undefined): AchievementRarityTier => {
  if (percent === undefined || percent >= 15) return 'common';
  if (percent < 1) return 'mythic';
  if (percent < 5) return 'legendary';
  return 'rare';
};
const formatRarityPercent = (percent: number | undefined, locale: string): string =>
  percent === undefined
    ? ''
    : (percent / PERCENT_DIVISOR).toLocaleString(locale, {
        style: 'percent',
        maximumFractionDigits: 1,
      });
const compareRarity = (a: Achievement, b: Achievement): number =>
  (a.adjustedPlayersCompletedPercent ?? 100) - (b.adjustedPlayersCompletedPercent ?? 100);
const toShowcaseItem = (
  entry: Achievement,
  pinned: boolean,
  locale: string
): ShowcaseAchievement => ({
  entry,
  pinned,
  rarity: classifyAchievementRarity(entry.adjustedPlayersCompletedPercent),
  percentLabel: formatRarityPercent(entry.adjustedPlayersCompletedPercent, locale),
});
/**
 * Pinned earned achievements appear first; empty slots are filled with the rarest earned
 * achievements (lowest global completion percentage).
 */
export const selectShowcaseAchievements = (
  achievements: readonly Achievement[],
  progress: UserProgressData['achievements'],
  pinnedIds: readonly string[],
  locale = 'en',
  limit = 4
): ShowcaseAchievement[] => {
  const earned = achievements.filter((entry) => progress?.[entry.id]?.complete === true);
  const byId = new Map(earned.map((entry) => [entry.id, entry]));
  const pinned = pinnedIds
    .map((id) => byId.get(id))
    .filter((entry): entry is Achievement => Boolean(entry));
  const pinnedSet = new Set(pinned.map((entry) => entry.id));
  const auto = earned
    .filter((entry) => !pinnedSet.has(entry.id))
    .sort(compareRarity)
    .slice(0, Math.max(0, limit - pinned.length));
  return [
    ...pinned.map((entry) => toShowcaseItem(entry, true, locale)),
    ...auto.map((entry) => toShowcaseItem(entry, false, locale)),
  ].slice(0, limit);
};
const startOfUtcDay = (timestamp: number): number => {
  const date = new Date(timestamp);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
};
const toDateKey = (utcDayMs: number): string => new Date(utcDayMs).toISOString().slice(0, 10);
const countByDay = (timestamps: readonly number[]): Map<number, number> => {
  const counts = new Map<number, number>();
  for (const ts of timestamps) {
    if (!Number.isFinite(ts) || ts <= 0) continue;
    const day = startOfUtcDay(ts);
    counts.set(day, (counts.get(day) ?? 0) + 1);
  }
  return counts;
};
const intensityLevel = (count: number): 0 | 1 | 2 | 3 | 4 => {
  if (count <= 0) return 0;
  if (count === 1) return 1;
  if (count <= 3) return 2;
  if (count <= 6) return 3;
  return 4;
};
/**
 * Builds `weeks` columns of 7 UTC days ending today, ready to render as a wipe activity grid.
 */
export const buildActivityHeatmap = (
  timestamps: readonly number[],
  weeks = 12,
  now = Date.now()
): HeatmapCell[][] => {
  const counts = countByDay(timestamps);
  const today = startOfUtcDay(now);
  const totalDays = Math.max(1, weeks) * 7;
  const startDay = today - (totalDays - 1) * DAY_MS;
  const columns: HeatmapCell[][] = [];
  for (let week = 0; week < weeks; week++) {
    const column: HeatmapCell[] = [];
    for (let dayOffset = 0; dayOffset < 7; dayOffset++) {
      const dayMs = startDay + (week * 7 + dayOffset) * DAY_MS;
      const count = counts.get(dayMs) ?? 0;
      column.push({ dateKey: toDateKey(dayMs), count, level: intensityLevel(count) });
    }
    columns.push(column);
  }
  return columns;
};
const resolveTraderMaxLevel = (trader: Trader): number =>
  Math.max(1, ...(trader.levels ?? []).map((entry) => entry.level));
const toTraderStanding = (trader: Trader, progress: TraderProgress | undefined): TraderStanding => {
  const maxLevel = resolveTraderMaxLevel(trader);
  const level = Math.max(1, Math.min(maxLevel, progress?.level ?? 1));
  return {
    id: trader.id,
    name: trader.name,
    imageLink: trader.imageLink,
    level,
    maxLevel,
    reputation: progress?.reputation ?? 0,
    isMax: level >= maxLevel,
  };
};
/** Normalizes catalog traders (excluding those with no loyalty tiers) against tracked progress. */
export const buildTraderStandings = (
  traders: readonly Trader[],
  progress: Readonly<Record<string, TraderProgress>> | undefined
): TraderStanding[] =>
  traders
    .filter((trader) => (trader.levels?.length ?? 0) > 0)
    .map((trader) => toTraderStanding(trader, progress?.[trader.id]));
const isHideoutPartEvent = (event: TimelineEvent): boolean => event.key.startsWith('hideout-part:');
const sameDeliveryWindow = (a: TimelineEvent, b: TimelineEvent): boolean =>
  Math.abs(a.timestamp - b.timestamp) <= ONE_HOUR_MS;
interface DeliveryGroup {
  events: TimelineEvent[];
}
const flushDeliveryGroup = (group: DeliveryGroup, t: ProfileTranslate): TimelineEvent => {
  const first = group.events[0]!;
  if (group.events.length === 1) return first;
  return {
    ...first,
    key: `hideout-part-group:${first.timestamp}:${group.events.length}`,
    title: t('page.profile.timeline_hideout_items_grouped', {
      count: String(group.events.length),
    }),
  };
};
const canExtendGroup = (group: DeliveryGroup | null, event: TimelineEvent): boolean =>
  Boolean(group && isHideoutPartEvent(event) && sameDeliveryWindow(group.events[0]!, event));
const flushIfPresent = (
  group: DeliveryGroup | null,
  grouped: TimelineEvent[],
  t: ProfileTranslate
): void => {
  if (group) grouped.push(flushDeliveryGroup(group, t));
};
/**
 * Collapses adjacent hideout material deliveries within an hour so bulk turn-ins do not bury
 * completed tasks or station upgrades.
 */
export const groupTimelineEvents = (
  events: readonly TimelineEvent[],
  t: ProfileTranslate
): TimelineEvent[] => {
  const grouped: TimelineEvent[] = [];
  let activeGroup: DeliveryGroup | null = null;
  for (const event of events) {
    if (canExtendGroup(activeGroup, event)) {
      activeGroup!.events.push(event);
      continue;
    }
    flushIfPresent(activeGroup, grouped, t);
    activeGroup = isHideoutPartEvent(event) ? { events: [event] } : null;
    if (!activeGroup) grouped.push(event);
  }
  flushIfPresent(activeGroup, grouped, t);
  return grouped;
};
export interface OperatorSummaryContext {
  faction: string;
  modeLabel: string;
  completedTasks: number;
  totalTasks: number;
  completedKappa: number;
  totalKappa: number;
}
/** Honest single-line fallback shown when the player has not set a custom bio. */
export const buildOperatorSummaryLine = (
  context: OperatorSummaryContext,
  t: ProfileTranslate
): string => {
  if (context.completedTasks <= 0) {
    return t('page.profile.operator_summary_fresh', {
      faction: context.faction,
      mode: context.modeLabel,
    });
  }
  if (context.totalKappa > 0 && context.completedKappa >= context.totalKappa) {
    return t('page.profile.operator_summary_kappa_done', {
      faction: context.faction,
      mode: context.modeLabel,
    });
  }
  if (context.totalKappa > 0) {
    return t('page.profile.operator_summary_kappa', {
      completed: String(context.completedKappa),
      faction: context.faction,
      mode: context.modeLabel,
      total: String(context.totalKappa),
    });
  }
  return t('page.profile.operator_summary_tasks', {
    completed: String(context.completedTasks),
    faction: context.faction,
    mode: context.modeLabel,
    total: String(context.totalTasks),
  });
};
