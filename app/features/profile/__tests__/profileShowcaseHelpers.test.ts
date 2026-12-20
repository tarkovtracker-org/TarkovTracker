import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PROFILE_CUSTOMIZATION,
  sanitizeProfileCustomization,
} from '@/features/profile/profileCustomization';
import {
  buildActivityHeatmap,
  buildOperatorSummaryLine,
  buildTraderStandings,
  classifyAchievementRarity,
  groupTimelineEvents,
  selectShowcaseAchievements,
} from '@/features/profile/profileShowcaseHelpers';
import type { TimelineEvent } from '@/features/profile/profileTypes';
import type { Achievement } from '@/types/achievement';
import type { Trader } from '@/types/tarkov';
const t = (key: string, paramsOrFallback?: string | Record<string, string>) =>
  typeof paramsOrFallback === 'string'
    ? paramsOrFallback
    : `${key}:${JSON.stringify(paramsOrFallback ?? {})}`;
const makeAchievement = (id: string, pct: number | undefined): Achievement => ({
  id,
  name: id,
  description: `Desc ${id}`,
  rarity: 'Common',
  adjustedPlayersCompletedPercent: pct,
});
describe('profileShowcaseHelpers', () => {
  it('prioritizes pinned achievements and backfills with the rarest earned ones', () => {
    const achievements = [
      makeAchievement('common', 45),
      makeAchievement('mythic', 0.4),
      makeAchievement('rare', 7.2),
      makeAchievement('unearned', 0.1),
      makeAchievement('legendary', 3.1),
    ];
    const progress = {
      common: { complete: true, timestamp: 1 },
      mythic: { complete: true, timestamp: 2 },
      rare: { complete: true, timestamp: 3 },
      legendary: { complete: true, timestamp: 4 },
    };
    const showcase = selectShowcaseAchievements(achievements, progress, ['common'], 'en', 3);
    expect(showcase.map((item) => [item.entry.id, item.pinned, item.rarity])).toEqual([
      ['common', true, 'common'],
      ['mythic', false, 'mythic'],
      ['legendary', false, 'legendary'],
    ]);
    expect(classifyAchievementRarity(undefined)).toBe('common');
    expect(classifyAchievementRarity(10)).toBe('rare');
  });
  it('builds a fixed-width UTC heatmap with intensity buckets', () => {
    const now = Date.UTC(2026, 11, 17, 12, 0, 0);
    const day = 86_400_000;
    const timestamps = [
      now,
      now,
      now - day,
      now - 2 * day,
      now - 2 * day,
      now - 2 * day,
      now - 2 * day,
    ];
    const grid = buildActivityHeatmap(timestamps, 4, now);
    expect(grid).toHaveLength(4);
    expect(grid.every((week) => week.length === 7)).toBe(true);
    const flat = grid.flat();
    expect(flat.at(-1)?.level).toBe(2);
    expect(flat.at(-2)?.level).toBe(1);
    expect(flat.at(-3)?.level).toBe(3);
  });
  it('merges trader standings and skips vendors without loyalty upgrades', () => {
    const traders: Trader[] = [
      {
        id: 'prapor',
        name: 'Prapor',
        levels: [
          { id: '1', level: 1, requiredPlayerLevel: 1, requiredReputation: 0, requiredCommerce: 0 },
          {
            id: '4',
            level: 4,
            requiredPlayerLevel: 36,
            requiredReputation: 0.5,
            requiredCommerce: 0,
          },
        ],
      },
      { id: 'empty', name: 'Ref', levels: [] },
      {
        id: 'lightkeeper',
        name: 'Lightkeeper',
        levels: [
          { id: '1', level: 1, requiredPlayerLevel: 1, requiredReputation: 0, requiredCommerce: 0 },
        ],
      },
    ];
    const standings = buildTraderStandings(traders, { prapor: { level: 4, reputation: 0.72 } });
    expect(standings).toEqual([
      {
        id: 'prapor',
        name: 'Prapor',
        imageLink: undefined,
        level: 4,
        maxLevel: 4,
        reputation: 0.72,
        isMax: true,
      },
    ]);
  });
  it('groups adjacent hideout-part deliveries without collapsing tasks or modules', () => {
    const base = 1_800_000_000_000;
    const events: TimelineEvent[] = [
      {
        key: 'task:1',
        icon: 'i',
        subtitle: 'Prapor',
        timestamp: base,
        title: 'Debut',
        tone: 'success',
      },
      {
        key: 'hideout-part:a',
        icon: 'i',
        subtitle: 's',
        timestamp: base - 1000,
        title: 'Bolts',
        tone: 'primary',
      },
      {
        key: 'hideout-part:b',
        icon: 'i',
        subtitle: 's',
        timestamp: base - 2000,
        title: 'Nuts',
        tone: 'primary',
      },
      {
        key: 'hideout-module:m1',
        icon: 'i',
        subtitle: 's',
        timestamp: base - 3000,
        title: 'Medstation',
        tone: 'primary',
      },
      {
        key: 'hideout-part:c',
        icon: 'i',
        subtitle: 's',
        timestamp: base - 4000,
        title: 'Wires',
        tone: 'primary',
      },
    ];
    const grouped = groupTimelineEvents(events, t);
    expect(grouped).toHaveLength(4);
    expect(grouped[1]?.title).toContain('"count":"2"');
    expect(grouped[2]?.key).toBe('hideout-module:m1');
    expect(grouped[3]?.title).toBe('Wires');
  });
  it('sanitizes profile customization fields safely', () => {
    const clean = sanitizeProfileCustomization({
      accent: 'invalid',
      banner: 'the_labyrinth',
      bio: '  Labs enjoyer  ',
      avatarMode: 'achievement',
      avatarAchievementId: 'ach-1',
      tags: ['solo', 'solo', 'invalid', 'chad', 'rat', 'sherpa'],
      pinnedAchievementIds: ['a', 'a', 'b', 'c', 'd', 'e'],
      hiddenModules: ['activity', 'unknown'],
    });
    expect(clean).toEqual({
      ...DEFAULT_PROFILE_CUSTOMIZATION,
      accent: 'mode',
      banner: 'the_labyrinth',
      bio: 'Labs enjoyer',
      avatarMode: 'achievement',
      avatarAchievementId: 'ach-1',
      tags: ['solo', 'chad', 'rat'],
      pinnedAchievementIds: ['a', 'b', 'c', 'd'],
      hiddenModules: ['activity'],
    });
  });
  it('uses the game mode for legacy faction emblems', () => {
    expect(sanitizeProfileCustomization({ avatarMode: 'faction' }).avatarMode).toBe('mode');
  });
  it('builds honest operator summary lines across progression states', () => {
    expect(
      buildOperatorSummaryLine(
        {
          completedTasks: 0,
          totalTasks: 100,
          completedKappa: 0,
          totalKappa: 20,
        },
        t
      )
    ).toContain('operator_summary_fresh');
    expect(
      buildOperatorSummaryLine(
        {
          completedTasks: 50,
          totalTasks: 100,
          completedKappa: 20,
          totalKappa: 20,
        },
        t
      )
    ).toContain('operator_summary_kappa_done');
    expect(
      buildOperatorSummaryLine(
        { completedTasks: 5, totalTasks: 100, completedKappa: 2, totalKappa: 20 },
        t
      )
    ).toBe('page.profile.operator_summary_kappa:{"completed":"2","total":"20"}');
  });
});
