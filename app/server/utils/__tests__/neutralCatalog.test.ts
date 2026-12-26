import { createHash } from 'node:crypto';
import aliasFixture from '@tarkovtracker/progress-contracts/fixtures/task-id-aliases.json';
import { emptyTaskIdAliases } from '@tarkovtracker/progress-contracts/taskIdAliases';
import { describe, expect, it, vi } from 'vitest';
import bossSpawnPositions from '@/data/bossSpawnPositions.json';
import { testOverlayEditions } from '@/server/utils/__tests__/overlayFixtures';
import { buildCatalogStrings, buildNeutralCatalog } from '@/server/utils/neutralCatalog';
import { bindOverlayLocaleTargets, parseNeutralOverlay } from '@/server/utils/neutralOverlay';
import { fetchTarkovJsonEndpoint } from '@/server/utils/tarkov-json';
import * as tarkovJson from '@/server/utils/tarkov-json';
import {
  collectGameDataStrings,
  localizeGameData,
  overlayOverrideKey,
} from '@/utils/gameDataStrings';
import type { NeutralOverlaySnapshot } from '@/server/utils/neutralOverlay';
import type { TarkovJsonOptions } from '@/server/utils/tarkov-json';
const snapshot: NeutralOverlaySnapshot = {
  overlay: { editions: testOverlayEditions },
  meta: {
    status: 'fresh',
    sourceUrl: 'https://example.com/overlay-neutral.json',
    sha256: 'source',
  },
  strings: { en: { '@tt:overlay:/tasks/added/name': 'Added task' }, de: {} },
  localeTargets: {},
};
const upstream = (responses: Record<string, unknown>): TarkovJsonOptions => ({
  maxRetries: 1,
  deps: {
    fetcher: vi.fn(async (url) => {
      if (!(url in responses)) throw new Error(`Unexpected URL ${url}`);
      return responses[url];
    }) as NonNullable<TarkovJsonOptions['deps']>['fetcher'],
  },
});
describe('neutral catalogs', () => {
  it('publishes a mode-specific achievement catalogue with safe images and localized text', async () => {
    const id = '6512ea46f7a078264a4376e4';
    const secondId = '6512eb3ddfb0ae1ee75a0376';
    const raw = {
      id,
      name: 'achievement-name-key',
      description: 'achievement-description-key',
      imageLink: `https://assets.tarkov.dev/achievement-${id}-icon.webp`,
      hidden: true,
      normalizedRarity: 'rare',
      playersCompletedPercent: 2.13,
      adjustedPlayersCompletedPercent: 4.32,
    };
    const options = upstream({
      'https://json.tarkov.dev/pve/tasks': {
        data: {
          achievements: {
            [id]: raw,
            [secondId]: {
              ...raw,
              id: secondId,
              adjustedPlayersCompletedPercent: 101,
              imageLink: 'https://example.com/unsafe.webp',
            },
            invalid: raw,
          },
        },
        translations: ['$.data.achievements.*.name', '$.data.achievements.*.description'],
      },
      'https://json.tarkov.dev/pve/tasks_de': {
        data: { 'achievement-name-key': 'Localized title' },
      },
      'https://json.tarkov.dev/pve/tasks_en': {
        data: {
          'achievement-name-key': 'English title',
          'achievement-description-key': 'English description',
        },
      },
    });
    const neutral = await buildNeutralCatalog('achievements', 'pve', {
      snapshot,
      upstream: options,
    });
    const strings = await buildCatalogStrings('de', collectGameDataStrings(neutral), {
      snapshot,
      upstream: options,
    });
    const { data } = localizeGameData(neutral, strings.data.strings);
    expect(data.achievements).toEqual([
      {
        id,
        name: 'Localized title',
        description: 'English description',
        adjustedPlayersCompletedPercent: 4.32,
        imageLink: raw.imageLink,
        rarity: 'rare',
      },
      {
        id: secondId,
        name: 'Localized title',
        description: 'English description',
        rarity: 'rare',
      },
    ]);
  });
  it.each([undefined, emptyTaskIdAliases(), aliasFixture])(
    'carries the exact overlay alias ledger alongside task IDs',
    async (taskIdAliases) => {
      const taskId = taskIdAliases?.modes.regular.tasks.placeholder_honest_review ?? 'task';
      const options = upstream({
        'https://json.tarkov.dev/regular/tasks': {
          data: { tasks: [{ id: taskId, name: 'Task' }] },
        },
        'https://json.tarkov.dev/regular/traders': { data: [{ id: 'trader', name: 'Trader' }] },
        'https://json.tarkov.dev/regular/maps': {
          data: { maps: { map: { id: 'map', name: 'Map' } } },
        },
      });
      const core = await buildNeutralCatalog('tasks-core', 'regular', {
        snapshot: { ...snapshot, overlay: { ...snapshot.overlay, taskIdAliases } },
        upstream: options,
      });
      expect(core.dataOverlay?.sha256).toBe(snapshot.meta.sha256);
      expect(core.data.tasks).toEqual([expect.objectContaining({ id: taskId })]);
      expect(Object.hasOwn(core.data, 'taskIdAliases')).toBe(taskIdAliases !== undefined);
      expect(core.data.taskIdAliases).toEqual(taskIdAliases);
    }
  );
  it('rejects a populated task-core ledger when both task IDs still appear', async () => {
    const task = '0123456789abcdef01234567';
    const ledger = emptyTaskIdAliases();
    ledger.modes.regular.tasks.placeholder_task = task;
    const options = upstream({
      'https://json.tarkov.dev/regular/tasks': {
        data: { tasks: [{ id: task }, { id: 'placeholder_task' }] },
      },
      'https://json.tarkov.dev/regular/traders': { data: [{ id: 'trader' }] },
      'https://json.tarkov.dev/regular/maps': { data: { maps: { map: { id: 'map' } } } },
    });
    await expect(
      buildNeutralCatalog('tasks-core', 'regular', {
        snapshot: { ...snapshot, overlay: { ...snapshot.overlay, taskIdAliases: ledger } },
        upstream: options,
      })
    ).rejects.toThrow('Invalid task aliases for regular');
  });
  it('publishes localized boss entries without adding ordinary NPC waves or fabricated positions', async () => {
    const position = { x: 1, y: 2, z: 3 };
    const options = upstream({
      'https://json.tarkov.dev/pve/tasks': { data: { tasks: [{ id: 'task', name: 'Task' }] } },
      'https://json.tarkov.dev/pve/traders': { data: [{ id: 'trader', name: 'Trader' }] },
      'https://json.tarkov.dev/pve/maps': {
        data: {
          maps: {
            map: {
              id: 'map',
              name: 'Map',
              bosses: [
                {
                  mob: 'bossBully',
                  spawnChance: 0.6,
                  spawnLocations: [
                    { name: 'stronghold', chance: 0.33, positions: [position, { x: '4' }] },
                    { name: 'dorms', chance: 0.33, positions: [] },
                  ],
                },
                { mob: 'bossPartisan', spawnChance: 0, spawnLocations: [] },
                { mob: 'bossBully', spawnChance: 1.5 },
                { mob: 'PmcBot', spawnChance: 1 },
              ],
            },
          },
          mobs: {
            bossBully: { name: 'reshala' },
            bossPartisan: { name: 'partisan' },
            PmcBot: { name: 'raider' },
          },
        },
        translations: ['$.data.maps.*.bosses[*].spawnLocations[*].name', '$.data.mobs.*.name'],
      },
      'https://json.tarkov.dev/pve/maps_en': {
        data: {
          reshala: 'Reshala',
          partisan: 'Partisan',
          stronghold: 'Stronghold',
          dorms: 'Dorms',
        },
      },
      'https://json.tarkov.dev/pve/maps_de': {
        data: { stronghold: 'Festung', dorms: 'Wohnheim' },
      },
    });
    const core = await buildNeutralCatalog('tasks-core', 'pve', { snapshot, upstream: options });
    const strings = await buildCatalogStrings('de', collectGameDataStrings(core.data), {
      snapshot,
      upstream: options,
    });
    expect(localizeGameData(core, strings.data.strings).data).toMatchObject({
      maps: [
        {
          bossSpawns: [
            {
              name: 'Reshala',
              chance: 0.6,
              locations: [
                { name: 'Festung', chance: 0.33, positions: [position] },
                { name: 'Wohnheim', chance: 0.33, positions: [] },
              ],
            },
            { name: 'Partisan', chance: 0, locations: [] },
          ],
        },
      ],
    });
  });
  it.each(['regular', 'pve', 'pvp-season'] as const)(
    'fills only matching Icebreaker boss zones in the %s catalog',
    async (mode) => {
      const icebreaker = bossSpawnPositions['69af492a4819ea4ba10a69c5'];
      const knightZone = { name: 'BotZoneMash_t1', chance: 0.6, positions: [] };
      const upstreamPosition = { x: 8, y: 23.77, z: 35 };
      const knight = { mob: 'bossKnight', spawnChance: 0.7, spawnLocations: [knightZone] };
      const wedge = {
        mob: 'bossWedge',
        spawnChance: 1,
        spawnLocations: [
          { name: 'BotZoneRoomsThird', chance: 0.3, positions: [] },
          { name: 'BotZoneRoomsThirdKitchen', chance: 0.7, positions: [] },
          { name: 'BotZoneRoomsThirdKitchen', positions: [upstreamPosition, { x: 'bad' }] },
          knightZone,
          { name: 'constructor', positions: [] },
        ],
      };
      const options = upstream({
        [`https://json.tarkov.dev/${mode}/tasks`]: {
          data: { tasks: [{ id: 'task', name: 'Task' }] },
        },
        [`https://json.tarkov.dev/${mode}/traders`]: {
          data: [{ id: 'trader', name: 'Trader' }],
        },
        [`https://json.tarkov.dev/${mode}/maps`]: {
          data: {
            maps: {
              icebreaker: {
                id: '69af492a4819ea4ba10a69c5',
                name: 'Icebreaker',
                bosses: [knight, wedge],
              },
              another: { id: 'another', name: 'Another map', bosses: [knight] },
            },
            mobs: { bossKnight: { name: 'Knight' }, bossWedge: { name: 'The Wedge' } },
          },
          translations: ['$.data.maps.*.bosses[*].spawnLocations[*].name'],
        },
      });
      const catalog = await buildNeutralCatalog('tasks-core', mode, {
        snapshot,
        upstream: options,
      });
      expect(catalog.data).toMatchObject({
        maps: [
          {
            id: '69af492a4819ea4ba10a69c5',
            bossSpawns: [
              {
                name: 'Knight',
                chance: 0.7,
                locations: [
                  {
                    name: `@tt:${mode}:maps:BotZoneMash_t1`,
                    chance: 0.6,
                    positions: icebreaker.BotZoneMash_t1.positions,
                  },
                ],
              },
              {
                name: 'The Wedge',
                chance: 1,
                locations: [
                  { chance: 0.3, positions: icebreaker.BotZoneRoomsThird.positions },
                  {
                    chance: 0.7,
                    positions: icebreaker.BotZoneRoomsThirdKitchen.positions,
                  },
                  { positions: [upstreamPosition] },
                  { positions: [] },
                  { positions: [] },
                ],
              },
            ],
          },
          { id: 'another', bossSpawns: [{ locations: [{ positions: [] }] }] },
        ],
      });
    }
  );
  it('retains equipment lists and groups in the neutral objective snapshot', async () => {
    const payload = await buildNeutralCatalog('tasks-objectives', 'regular', {
      snapshot,
      upstream: upstream({
        'https://json.tarkov.dev/regular/tasks': {
          data: {
            tasks: [
              {
                id: 'task',
                objectives: [
                  {
                    id: 'elimination',
                    type: 'shoot',
                    usingWeapon: ['weapon-a', 'weapon-b'],
                    usingWeaponMods: [['mod-a', 'mod-b']],
                    wearing: [[{ id: 'gear', name: 'Gear' }], ['helmet']],
                    notWearing: [['excluded']],
                  },
                ],
              },
            ],
          },
        },
        'https://json.tarkov.dev/regular/hideout': { data: {} },
        'https://json.tarkov.dev/regular/traders': { data: {} },
      }),
    });
    expect(payload.data.tasks).toMatchObject([
      {
        id: 'task',
        objectives: [
          {
            id: 'elimination',
            usingWeapon: [{ id: 'weapon-a' }, { id: 'weapon-b' }],
            usingWeaponMods: [[{ id: 'mod-a' }, { id: 'mod-b' }]],
            wearing: [[{ id: 'gear', name: 'Gear' }], [{ id: 'helmet' }]],
            notWearing: [[{ id: 'excluded' }]],
          },
        ],
      },
    ]);
  });
  it('accepts signed name and objective-description targets while preserving both entity IDs', async () => {
    const name = '@tt:overlay:/tasks/task/name';
    const description = '@tt:overlay:/tasks/task/objectives/objective/description';
    const value = {
      schemaVersion: 1,
      editions: testOverlayEditions,
      $meta: { version: 'v1', generated: 'today' },
      $source: { version: 'v1', generated: 'today', sha256: 'source' },
      $strings: { en: { [name]: 'Corrected task', [description]: 'Corrected objective' } },
      $localeTargets: {
        [name]: ['tasks', 'task', 'name'],
        [description]: ['tasks', 'task', 'objectives', 'objective', 'description'],
      },
    };
    const sha256 = createHash('sha256')
      .update(JSON.stringify(value, null, 2))
      .digest('hex');
    const parsed = await parseNeutralOverlay({ ...value, $meta: { ...value.$meta, sha256 } });
    const original = {
      data: {
        tasks: [
          {
            id: 'task',
            name: 'Original task',
            objectives: [{ id: 'objective', description: 'Original objective' }],
          },
        ],
      },
    };
    const bound = bindOverlayLocaleTargets(original, parsed, 'regular');
    const table = await buildCatalogStrings('en', collectGameDataStrings(bound), {
      snapshot: parsed,
    });
    expect(localizeGameData(bound, table.data.strings)).toEqual({
      data: {
        tasks: [
          {
            id: 'task',
            name: 'Corrected task',
            objectives: [{ id: 'objective', description: 'Corrected objective' }],
          },
        ],
      },
    });
  });
  it.each([
    ['tasks', 'task', 'id'],
    ['tasks', 'task', 'type'],
    ['tasks', 'task', 'objectives', 'objective', 'count'],
    ['maps', 'map', 'extractsAdd', 'exit', 'name'],
    ['unknown', 'task', 'name'],
  ])(
    'rejects a signed locale target that rewrites identity or structural fields %j',
    async (...path) => {
      const key = `@tt:overlay:/${path.join('/')}`;
      const value = {
        schemaVersion: 1,
        editions: testOverlayEditions,
        $meta: { version: 'v1', generated: 'today' },
        $source: { version: 'v1', generated: 'today', sha256: 'source' },
        $strings: { en: { [key]: 'Changed' } },
        $localeTargets: { [key]: path },
      };
      const sha256 = createHash('sha256')
        .update(JSON.stringify(value, null, 2))
        .digest('hex');
      await expect(
        parseNeutralOverlay({ ...value, $meta: { ...value.$meta, sha256 } })
      ).rejects.toThrow('Invalid neutral overlay strings');
    }
  );
  it.each([
    ['de', 'Im Raid gefunden abgeben: Item'],
    ['fr', "Remise trouvée lors d'un raid: Item"],
    ['en', 'Hand over the found in raid item: Item'],
    ['tr', 'Hand over the found in raid item: Item'],
    ['hu', 'Hand over the found in raid item: Item'],
    ['__proto__', 'Hand over the found in raid item: Item'],
  ])(
    'localizes generated hand-over descriptions for %s with English fallback',
    async (language, expected) => {
      const token = '@tt:template:hand-over:Item';
      const result = await buildCatalogStrings(language!, new Set([token]), { snapshot });
      expect(result.data.strings[token]).toBe(expected);
    }
  );
  it('reports unsupported neutral translation paths without naming an unrelated endpoint', async () => {
    const options = upstream({
      'https://json.tarkov.dev/pve/tasks': {
        data: { tasks: [] },
        translations: ['$.data.tasks[0].name'],
      },
    });
    await expect(
      fetchTarkovJsonEndpoint('tasks', { ...options, gameMode: 'pve', neutral: true })
    ).rejects.toThrow('Unsupported json.tarkov.dev translation path');
  });
  it('uses English overlay corrections before the previous field when a locale has no override', async () => {
    const key = '@tt:overlay:/tasks/task/name';
    const token = overlayOverrideKey('pve', key, 'Previous upstream text');
    const local = {
      ...snapshot,
      strings: { en: { [key]: 'English correction' }, de: { [key]: 'Deutsche Korrektur' } },
    };
    const englishFallback = await buildCatalogStrings('fr', new Set([token]), { snapshot: local });
    const requested = await buildCatalogStrings('de', new Set([token]), { snapshot: local });
    expect(englishFallback.data.strings[token]).toBe('English correction');
    expect(requested.data.strings[token]).toBe('Deutsche Korrektur');
  });
  it('sanitizes adapted null skill rewards before applying overlay corrections', async () => {
    const factory = vi.spyOn(tarkovJson, 'createTarkovJsonTaskRewardsFetcher').mockReturnValue(
      async () =>
        ({
          data: {
            tasks: [
              {
                id: 'task',
                finishRewards: {
                  skillLevelReward: [
                    { skill: null, level: 1 },
                    { skill: { id: 'Endurance', name: 'Endurance' }, level: 2 },
                  ],
                },
              },
            ],
          },
        }) as Awaited<ReturnType<ReturnType<typeof tarkovJson.createTarkovJsonTaskRewardsFetcher>>>
    );
    try {
      const response = await buildNeutralCatalog('tasks-rewards', 'pve', { snapshot });
      expect(response.data.tasks).toEqual([
        expect.objectContaining({
          finishRewards: expect.objectContaining({
            skillLevelReward: [{ skill: { id: 'Endurance', name: 'Endurance' }, level: 2 }],
          }),
        }),
      ]);
    } finally {
      factory.mockRestore();
    }
  });
  it('keeps objective inference and expanded item descriptions independent of translation references', async () => {
    const description = '@tt:overlay:/tasks/task/objectivesAdd/synthetic/description';
    const first = '@tt:overlay:/items/a/name';
    const second = '@tt:overlay:/items/b/name';
    const corrected = {
      ...snapshot,
      strings: {
        en: {
          [description]: 'Hand over the found in raid items',
          [first]: 'First item',
          [second]: 'Second item',
        },
        de: { [first]: 'Erster Gegenstand', [second]: 'Zweiter Gegenstand' },
      },
      overlay: {
        ...snapshot.overlay,
        tasks: {
          task: {
            objectivesAdd: [
              {
                id: 'synthetic',
                description,
                items: [
                  { id: 'a', name: first },
                  { id: 'b', name: second },
                ],
              },
            ],
          },
        },
      },
    };
    const options = upstream({
      'https://json.tarkov.dev/pve/tasks': { data: { tasks: [{ id: 'task', objectives: [] }] } },
      'https://json.tarkov.dev/pve/hideout': { data: [] },
      'https://json.tarkov.dev/pve/traders': { data: [] },
    });
    const neutral = await buildNeutralCatalog('tasks-objectives', 'pve', {
      snapshot: corrected,
      upstream: options,
    });
    const table = await buildCatalogStrings('de', collectGameDataStrings(neutral.data), {
      snapshot: corrected,
      upstream: options,
    });
    const tasks = localizeGameData(neutral, table.data.strings).data.tasks;
    expect(tasks).toEqual([
      expect.objectContaining({
        objectives: [
          expect.objectContaining({
            id: 'synthetic:a',
            type: 'giveItem',
            foundInRaid: true,
            description: 'Im Raid gefunden abgeben: Erster Gegenstand',
          }),
          expect.objectContaining({
            id: 'synthetic:b',
            type: 'giveItem',
            foundInRaid: true,
            description: 'Im Raid gefunden abgeben: Zweiter Gegenstand',
          }),
        ],
      }),
    ]);
  });
  it('fails publication on a translation transport error and only falls back for an absent table', async () => {
    const refs = new Set(['@tt:pve:tasks:objective']);
    const failing = (status: number): TarkovJsonOptions => ({
      maxRetries: 1,
      deps: {
        fetcher: vi.fn(async (url: string) => {
          if (url.endsWith('_en')) return { data: { objective: 'English' } };
          throw Object.assign(new Error('translation unavailable'), { statusCode: status });
        }) as NonNullable<TarkovJsonOptions['deps']>['fetcher'],
      },
    });
    await expect(
      buildCatalogStrings('de', refs, { snapshot, upstream: failing(500) })
    ).rejects.toThrow('translation unavailable');
    const missing = await buildCatalogStrings('de', refs, { snapshot, upstream: failing(404) });
    expect(missing.data.strings['@tt:pve:tasks:objective']).toBe('English');
  });
  it('keeps a locale-only wiki link in its owning core projection with an empty English fallback', async () => {
    const key = '@tt:overlay:/tasks/task/wikiLink';
    const local = {
      ...snapshot,
      localeTargets: { [key]: ['tasks', 'task', 'wikiLink'] },
      strings: { en: {}, de: { [key]: 'https://escapefromtarkov.fandom.com/wiki/Test' } },
    };
    const options = upstream({
      'https://json.tarkov.dev/regular/tasks': {
        data: { tasks: [{ id: 'task', name: 'Task', objectives: [] }] },
      },
      'https://json.tarkov.dev/regular/maps': { data: { maps: [{ id: 'map', name: 'Map' }] } },
      'https://json.tarkov.dev/regular/traders': { data: [{ id: 'trader', name: 'Trader' }] },
      'https://json.tarkov.dev/regular/hideout': { data: [] },
    });
    const core = await buildNeutralCatalog('tasks-core', 'regular', {
      snapshot: local,
      upstream: options,
    });
    const refs = collectGameDataStrings(core.data);
    const english = await buildCatalogStrings('en', refs, { snapshot: local, upstream: options });
    const german = await buildCatalogStrings('de', refs, { snapshot: local, upstream: options });
    expect(localizeGameData(core, english.data.strings).data.tasks).toEqual([
      expect.objectContaining({ id: 'task', wikiLink: '' }),
    ]);
    expect(localizeGameData(core, german.data.strings).data.tasks).toEqual([
      expect.objectContaining({
        id: 'task',
        wikiLink: 'https://escapefromtarkov.fandom.com/wiki/Test',
      }),
    ]);
    const objectives = await buildNeutralCatalog('tasks-objectives', 'regular', {
      snapshot: local,
      upstream: options,
    });
    expect(objectives.data.tasks).toEqual([
      expect.not.objectContaining({ wikiLink: expect.anything() }),
    ]);
  });
  it.each(['regular', 'pve', 'pvp-season'] as const)(
    'publishes upstream and fallback crafts at their station and level in %s',
    async (mode) => {
      const source = { id: 'source', station: 'station', level: 2, duration: 123 };
      const options = upstream({
        [`https://json.tarkov.dev/${mode}/hideout`]: {
          data: [
            {
              id: 'station',
              name: 'station-name',
              levels: [{ level: 1 }, { level: 2, crafts: [{ id: 'source', duration: 1 }] }],
            },
          ],
          translations: ['$.data[*].name'],
        },
        [`https://json.tarkov.dev/${mode}/traders`]: { data: [] },
        [`https://json.tarkov.dev/${mode}/tasks`]: { data: { questItems: {} } },
        [`https://json.tarkov.dev/${mode}/crafts`]: {
          data: [
            {
              ...source,
              requiredItems: [{ item: 'tool', count: 1, attributes: { tool: true } }],
              requiredQuestItems: [{ item: 'consumed', count: 2, consumed: true }, { item: 'key' }],
              productItem: { item: 'result', count: 3 },
              taskUnlock:
                mode === 'pve' ? { id: 'task-id', name: 'Named prerequisite' } : 'task-id',
            },
          ],
        },
      });
      const result = await buildNeutralCatalog('hideout', mode, {
        snapshot: {
          ...snapshot,
          overlay: {
            ...snapshot.overlay,
            hideout: { station: { name: '@tt:overlay:/hideout/station/name' } },
            craftsAdd: {
              source: {
                ...source,
                duration: 999,
                requiredItems: [],
                productItem: { item: 'other', count: 1 },
              },
              fallback: {
                ...source,
                id: 'fallback',
                requiredItems: [],
                productItem: { item: 'fallback-result', count: 1 },
              },
            },
          },
        },
        upstream: options,
      });
      expect(result.data.hideoutStations).toEqual([
        expect.objectContaining({
          id: 'station',
          name: '@tt:overlay:/hideout/station/name',
          levels: [
            expect.objectContaining({ crafts: [] }),
            expect.objectContaining({
              crafts: [
                expect.objectContaining({
                  id: 'source',
                  duration: 123,
                  requiredItems: [
                    expect.objectContaining({
                      item: { id: 'tool' },
                      attributes: [{ type: 'tool', name: 'tool', value: 'true' }],
                    }),
                  ],
                  requiredQuestItems: [
                    expect.objectContaining({ item: { id: 'consumed' }, count: 2, consumed: true }),
                    expect.objectContaining({ item: { id: 'key' }, count: 1, consumed: false }),
                  ],
                  rewardItems: [expect.objectContaining({ item: { id: 'result' }, count: 3 })],
                  taskUnlock:
                    mode === 'pve'
                      ? { id: 'task-id', name: 'Named prerequisite' }
                      : { id: 'task-id' },
                  unlockState: 'task',
                }),
                expect.objectContaining({
                  id: 'fallback',
                  rewardItems: [
                    expect.objectContaining({ item: { id: 'fallback-result' }, count: 1 }),
                  ],
                }),
              ],
            }),
          ],
        }),
      ]);
      expect(result.dataOverlay?.sha256).toBe('source');
    }
  );
  it('localizes quest items in the Moreman and Sliderkey overlay recipes', async () => {
    const mode = 'pvp-season';
    const base = `https://json.tarkov.dev/${mode}`;
    const phone = '68d271fc17de6a40270d5657';
    const drive = '67ee77389fcc485cf10615f3';
    const decrypted = '68e7d1be6656898e78015bd9';
    const iconLink = 'https://assets.tarkov.dev/quest-item-icon.webp';
    const recipe = (tool: string, product: string) => ({
      station: 'station',
      level: 1,
      duration: 100,
      requiredItems: [{ item: tool, count: 1, attributes: { tool: true } }],
      productItem: { item: product, count: 1 },
    });
    const options = upstream({
      [`${base}/hideout`]: { data: [{ id: 'station', levels: [{ level: 1 }] }] },
      [`${base}/traders`]: { data: [] },
      [`${base}/crafts`]: {
        data: [
          {
            ...recipe(phone, 'ordinary-item'),
            id: 'upstream',
            requiredQuestItems: [{ item: drive, count: 2, consumed: true }],
          },
        ],
      },
      [`${base}/tasks`]: {
        data: {
          questItems: Object.fromEntries(
            [phone, drive, decrypted].map((id) => [id, { id, name: `${id} Name`, iconLink }])
          ),
        },
        translations: ['$.data.questItems.*.name'],
      },
      [`${base}/tasks_en`]: {
        data: {
          [`${phone} Name`]: "Moreman's phone",
          [`${drive} Name`]: 'Marked Sliderkey flash drive',
          [`${decrypted} Name`]: 'Decrypted Sliderkey flash drive',
        },
      },
      [`${base}/tasks_de`]: { data: { [`${phone} Name`]: 'Moremans Handy' } },
    });
    const local = {
      ...snapshot,
      overlay: {
        ...snapshot.overlay,
        craftsAdd: {
          '68dbdd31cbbef1fa710f5311': recipe(phone, 'tape-one'),
          '68dbddc362392833810125f7': recipe(phone, 'tape-two'),
          '690a8dac7c24a3e1eb052b5d': recipe(drive, decrypted),
        },
      },
    };
    const neutral = await buildNeutralCatalog('hideout', mode, {
      snapshot: local,
      upstream: options,
    });
    const strings = await buildCatalogStrings('de', collectGameDataStrings(neutral.data), {
      snapshot: local,
      upstream: options,
    });
    const result = localizeGameData(neutral, strings.data.strings);
    const withTool = (id: string, itemId: string, name: string) =>
      expect.objectContaining({
        id,
        requiredItems: [
          expect.objectContaining({
            item: expect.objectContaining({ id: itemId, name, iconLink }),
            attributes: [{ type: 'tool', name: 'tool', value: 'true' }],
            count: 1,
          }),
        ],
      });
    expect(result.data).toMatchObject({
      hideoutStations: [
        {
          levels: [
            {
              crafts: [
                withTool('upstream', phone, 'Moremans Handy'),
                withTool('68dbdd31cbbef1fa710f5311', phone, 'Moremans Handy'),
                withTool('68dbddc362392833810125f7', phone, 'Moremans Handy'),
                withTool('690a8dac7c24a3e1eb052b5d', drive, 'Marked Sliderkey flash drive'),
              ],
            },
          ],
        },
      ],
    });
    expect(result.data).toMatchObject({
      hideoutStations: [
        {
          levels: [
            {
              crafts: [
                {
                  requiredQuestItems: [
                    {
                      item: { id: drive, name: 'Marked Sliderkey flash drive', iconLink },
                      count: 2,
                      consumed: true,
                    },
                  ],
                  rewardItems: [{ item: { id: 'ordinary-item' } }],
                },
                { rewardItems: [{ item: { id: 'tape-one' } }] },
                { rewardItems: [{ item: { id: 'tape-two' } }] },
                {
                  rewardItems: [
                    { item: { id: decrypted, name: 'Decrypted Sliderkey flash drive', iconLink } },
                  ],
                },
              ],
            },
          ],
        },
      ],
    });
  });
  it('keeps hideout recipes available when the optional quest-item lookup fails', async () => {
    const root = 'https://json.tarkov.dev/pve';
    const options = upstream({
      [`${root}/hideout`]: { data: [{ id: 'station', levels: [{ level: 1 }] }] },
      [`${root}/traders`]: { data: [] },
      [`${root}/crafts`]: {
        data: [
          { id: 'recipe', station: 'station', level: 1, productItem: { item: 'result', count: 1 } },
        ],
      },
    });
    const result = await buildNeutralCatalog('hideout', 'pve', { snapshot, upstream: options });
    expect(options.deps?.fetcher).toHaveBeenCalledWith(`${root}/tasks`, expect.anything());
    expect(result.data).toMatchObject({
      hideoutStations: [
        {
          id: 'station',
          levels: [{ crafts: [{ id: 'recipe', rewardItems: [{ item: { id: 'result' } }] }] }],
        },
      ],
    });
  });
  it.each([
    { rows: [], message: 'Missing upstream hideout recipes' },
    {
      rows: [
        { id: 'new', station: 'station', level: 9, productItem: { item: 'result', count: 1 } },
      ],
      message: 'Unknown station or level for hideout recipe new',
    },
  ])('rejects incomplete craft joins before publication: $message', async ({ rows, message }) => {
    const options = upstream({
      'https://json.tarkov.dev/pve/hideout': { data: [{ id: 'station', levels: [{ level: 1 }] }] },
      'https://json.tarkov.dev/pve/traders': { data: [] },
      'https://json.tarkov.dev/pve/crafts': { data: rows },
      'https://json.tarkov.dev/pve/tasks': { data: { questItems: {} } },
    });
    await expect(
      buildNeutralCatalog('hideout', 'pve', { snapshot, upstream: options })
    ).rejects.toThrow(message);
  });
  it('rejects empty task sources before overlay additions can make them look complete', async () => {
    const options = upstream({
      'https://json.tarkov.dev/pve/tasks': { data: { tasks: [] } },
      'https://json.tarkov.dev/pve/hideout': { data: [] },
      'https://json.tarkov.dev/pve/traders': { data: [] },
    });
    await expect(
      buildNeutralCatalog('tasks-objectives', 'pve', {
        snapshot: {
          ...snapshot,
          overlay: { ...snapshot.overlay, tasksAdd: { added: { name: 'Synthetic' } } },
        },
        upstream: options,
      })
    ).rejects.toThrow('Invalid or empty tasks-objectives');
  });
  it('retains a valid empty seasonal prestige catalog and rejects a missing source field', async () => {
    const responses = {
      'https://json.tarkov.dev/pvp-season/tasks': { data: { tasks: [], prestige: [] } },
      'https://json.tarkov.dev/pvp-season/hideout': { data: [] },
      'https://json.tarkov.dev/pvp-season/traders': { data: [] },
    };
    const valid = await buildNeutralCatalog('prestige', 'pvp-season', {
      snapshot,
      upstream: upstream(responses),
    });
    expect(valid.data.prestige).toEqual([]);
    await expect(
      buildNeutralCatalog('prestige', 'pvp-season', {
        snapshot,
        upstream: upstream({
          ...responses,
          'https://json.tarkov.dev/pvp-season/tasks': { data: { tasks: [] } },
        }),
      })
    ).rejects.toThrow('Invalid prestige source');
  });
  it('enforces season-bound seasonal perk corrections for Season 1, new live seasons, and invalid envelopes', async () => {
    const seasonOneId = '69e232a764dfe95549003f0f';
    const syntheticNewSeasonId = '6a0000000000000000000002';
    const seasonPayload = (id: unknown, perkId = 'present') => ({
      data: {
        id,
        perks: {
          common: [
            {
              id: perkId,
              name: `${perkId} name`,
              description: `${perkId} description`,
              points: null,
              exclusiveToPerks: [],
            },
          ],
        },
      },
      translations: ['$.data.perks.*[*].name', '$.data.perks.*[*].description'],
    });
    const seasonOneOverlay = {
      ...snapshot,
      overlay: {
        ...snapshot.overlay,
        storyChapters: { c1: { id: 'c1', name: 'Chapter 1', order: 1, objectives: [] } },
        seasonalPerks: { present: { id: 'present', effects: [{ effectId: 's1_effect' }] } },
      },
    };
    const seasonOneResult = await buildNeutralCatalog('editions', 'pvp-season', {
      snapshot: seasonOneOverlay,
      upstream: upstream({
        'https://json.tarkov.dev/pvp-season/season': seasonPayload(seasonOneId),
      }),
    });
    expect(seasonOneResult.data.seasonalPerks).toEqual([
      expect.objectContaining({ id: 'present', effects: [{ effectId: 's1_effect' }] }),
    ]);
    await expect(
      buildNeutralCatalog('editions', 'pvp-season', {
        snapshot: {
          ...seasonOneOverlay,
          overlay: { ...seasonOneOverlay.overlay, seasonalPerks: { absent: { effects: [] } } },
        },
        upstream: upstream({
          'https://json.tarkov.dev/pvp-season/season': seasonPayload(seasonOneId),
        }),
      })
    ).rejects.toThrow('Seasonal perk corrections incompatible');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      const nextSeasonUpstream = upstream({
        'https://json.tarkov.dev/pvp-season/season': seasonPayload(
          syntheticNewSeasonId,
          'new_season_perk'
        ),
        'https://json.tarkov.dev/pvp-season/season_en': {
          data: {
            'new_season_perk name': 'New Season Perk',
            'new_season_perk description': 'New Season Description',
          },
        },
      });
      const nextSeasonResult = await buildNeutralCatalog('editions', 'pvp-season', {
        snapshot: seasonOneOverlay,
        upstream: nextSeasonUpstream,
      });
      expect(nextSeasonResult.data.seasonalPerks).toEqual([
        expect.objectContaining({
          id: 'new_season_perk',
          name: '@tt:pvp-season:season:new_season_perk name',
          description: '@tt:pvp-season:season:new_season_perk description',
          effects: [],
        }),
      ]);
      expect(warn).toHaveBeenCalledOnce();
      const strings = await buildCatalogStrings(
        'en',
        new Set([
          '@tt:pvp-season:season:new_season_perk name',
          '@tt:pvp-season:season:new_season_perk description',
        ]),
        { snapshot: seasonOneOverlay, upstream: nextSeasonUpstream }
      );
      expect(strings.data.strings).toEqual({
        '@tt:pvp-season:season:new_season_perk name': 'New Season Perk',
        '@tt:pvp-season:season:new_season_perk description': 'New Season Description',
      });
    } finally {
      warn.mockRestore();
    }
    for (const invalidId of [undefined, 'preview:untar-control', 'unknown']) {
      await expect(
        buildNeutralCatalog('editions', 'pvp-season', {
          snapshot: seasonOneOverlay,
          upstream: upstream({
            'https://json.tarkov.dev/pvp-season/season': seasonPayload(invalidId),
          }),
        })
      ).rejects.toThrow('Invalid upstream seasonal perk catalog');
    }
    for (const mode of ['regular', 'pve'] as const) {
      const modeUpstream = upstream({});
      const result = await buildNeutralCatalog('editions', mode, {
        snapshot: seasonOneOverlay,
        upstream: modeUpstream,
      });
      expect(result.data.seasonalPerks).toEqual([]);
      expect(modeUpstream.deps?.fetcher).not.toHaveBeenCalled();
    }
  });
  it('sanitizes translated links after resolving their table values', async () => {
    const options = upstream({
      'https://json.tarkov.dev/regular/tasks_en': {
        data: { safe: 'https://tarkov.dev/task/test', unsafe: 'javascript:alert(1)' },
      },
    });
    const refs = new Set(['@tt:link:regular:tasks:safe', '@tt:link:regular:tasks:unsafe']);
    const result = await buildCatalogStrings('en', refs, { snapshot, upstream: options });
    expect(result.data.strings).toEqual({
      '@tt:link:regular:tasks:safe': 'https://tarkov.dev/task/test',
      '@tt:link:regular:tasks:unsafe': '',
    });
  });
  it('fetches only base data, scopes description keys and preserves an identical objective ID', async () => {
    const source = {
      data: {
        tasks: [{ id: 'task', objectives: [{ id: 'shared-id', description: 'shared-id' }] }],
      },
      translations: ['$.data.tasks[*].objectives[*].description', '$..description'],
    };
    const options = upstream({ 'https://json.tarkov.dev/pve/tasks': source });
    const payload = await fetchTarkovJsonEndpoint<typeof source.data>('tasks', {
      ...options,
      gameMode: 'pve',
      neutral: true,
    });
    expect(payload.tasks[0]?.objectives).toEqual([
      { id: 'shared-id', description: '@tt:pve:tasks:shared-id' },
    ]);
    expect(options.deps?.fetcher).toHaveBeenCalledTimes(1);
    expect(source.data.tasks[0]?.objectives[0]?.description).toBe('shared-id');
  });
  it('keeps source and mode collisions separate with English fallback and overlay additions', async () => {
    const options = upstream({
      'https://json.tarkov.dev/regular/tasks_en': { data: { shared: 'Prestige 1 dogtag' } },
      'https://json.tarkov.dev/regular/tasks_de': { data: { shared: 'Prestige 1 Marke' } },
      'https://json.tarkov.dev/pve/tasks_en': { data: { shared: 'Level 20 dogtag' } },
      'https://json.tarkov.dev/pve/tasks_de': { data: { shared: 'Level 20 Marke' } },
      'https://json.tarkov.dev/regular/items_en': { data: { shared: 'Hammer' } },
      'https://json.tarkov.dev/regular/items_de': { data: {} },
    });
    const value = {
      id: 'shared',
      regular: '@tt:regular:tasks:shared',
      pve: '@tt:pve:tasks:shared',
      item: '@tt:regular:items:shared',
      addition: '@tt:overlay:/tasks/added/name',
    };
    const result = await buildCatalogStrings('de', collectGameDataStrings(value), {
      snapshot,
      upstream: options,
    });
    expect(localizeGameData(value, result.data.strings)).toEqual({
      id: 'shared',
      regular: 'Prestige 1 Marke',
      pve: 'Level 20 Marke',
      item: 'Hammer',
      addition: 'Added task',
    });
  });
  it('binds locale-only corrections without modifying IDs or the original neutral catalog', async () => {
    const key = '@tt:overlay:/tasks/task/objectives/objective/description';
    const original = {
      data: {
        tasks: [
          { id: 'task', objectives: [{ id: 'objective', description: '@tt:pve:tasks:objective' }] },
        ],
      },
    };
    const localizedSnapshot = {
      ...snapshot,
      localeTargets: { [key]: ['tasks', 'task', 'objectives', 'objective', 'description'] },
      strings: { en: {}, de: { [key]: 'Korrigiert' } },
    };
    const bound = bindOverlayLocaleTargets(original, localizedSnapshot, 'pve');
    const token = overlayOverrideKey('pve', key, '@tt:pve:tasks:objective');
    expect(bound.data.tasks[0]?.objectives[0]?.description).toBe(token);
    expect(original.data.tasks[0]?.objectives[0]?.description).toBe('@tt:pve:tasks:objective');
    const options = upstream({
      'https://json.tarkov.dev/pve/tasks_en': { data: { objective: 'English requirement' } },
      'https://json.tarkov.dev/pve/tasks_fr': { data: {} },
    });
    const german = await buildCatalogStrings('de', new Set([token]), {
      snapshot: localizedSnapshot,
      upstream: options,
    });
    expect(german.data.strings[token]).toBe('Korrigiert');
    const french = await buildCatalogStrings('fr', new Set([token]), {
      snapshot: localizedSnapshot,
      upstream: options,
    });
    expect(french.data.strings[token]).toBe('English requirement');
  });
  it('rejects an unresolved reference instead of publishing a partial language bundle', async () => {
    const options = upstream({ 'https://json.tarkov.dev/pve/tasks_en': { data: {} } });
    await expect(
      buildCatalogStrings('en', new Set(['@tt:pve:tasks:missing']), {
        snapshot,
        upstream: options,
      })
    ).rejects.toThrow('Missing game data string');
  });
  it('rejects a neutral overlay whose content no longer matches its digest', async () => {
    await expect(
      parseNeutralOverlay({
        schemaVersion: 1,
        $source: { version: 'v1', generated: 'today', sha256: 'source' },
        $meta: { version: 'v1', generated: 'today', sha256: 'wrong' },
        $strings: { en: {} },
        $localeTargets: {},
        editions: testOverlayEditions,
      })
    ).rejects.toThrow('digest mismatch');
  });
});
