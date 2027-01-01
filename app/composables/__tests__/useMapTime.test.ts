import { describe, expect, it, vi } from 'vitest';
import { useMapTime } from '@/composables/useMapTime';
import {
  CULTIST_WINDOW_MAPS,
  STATIC_TIME_MAPS,
  getCultistWindowScope,
  isCultistWindow,
  isCultistWindowMap,
} from '@/utils/mapTime';
vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({ t: (key: string) => key }),
}));
const CUSTOMS_ID = '56f40101d2720b2a4d8b45d6';
const PERMITTED_MAPS: Array<[string, string, 'standard' | 'ground-zero-21']> = [
  ['Customs', '56f40101d2720b2a4d8b45d6', 'standard'],
  ['Woods', '5704e3c2d2720bac5b8b4567', 'standard'],
  ['Shoreline', '5704e554d2720bac5b8b456e', 'standard'],
  ['Ground Zero (merged with 21+)', '653e6760052c01c1c805532f', 'ground-zero-21'],
  ['Ground Zero 21+', '65b8d6f5cdde2479cb2a3125', 'ground-zero-21'],
];
const EXCLUDED_MAPS: Array<[string, string]> = [
  ['Lighthouse', '5704e4dad2720bb55b8b4567'],
  ['Reserve', '5704e5fad2720bc05b8b4567'],
  ['Interchange', '5714dbc024597771384a510d'],
  ['Streets of Tarkov', '5714dc692459777137212e12'],
  ['Terminal', '65cc8f81a9aac3e77d0cfd3e'],
  ['The Labyrinth', '6733700029c367a3d40b02af'],
  ['Ground Zero Tutorial', '68236e8153654e8c1200798a'],
  ['Icebreaker', '69af492a4819ea4ba10a69c5'],
  ['The Lab (Dark)', '6a294a5b5eb5f9a1700417b7'],
  ['Factory (static time)', '55f2d3fd4bdc2d5f408b4567'],
  ['Night Factory (separate fixed-time map)', '59fc81d786f774390775787e'],
  ['The Lab (static time)', '5b0fc42d86f7744a585f9105'],
];
const entriesFor = (mapId: string | null | undefined, time: string) =>
  useMapTime(
    computed(() => mapId),
    ref(time)
  ).mapTimeEntries.value;
describe('useMapTime fixed and live clocks', () => {
  it.each(Object.entries(STATIC_TIME_MAPS))(
    'keeps every time component fixed on %s',
    (mapId, fixedTime) => {
      const liveTime = ref('12:34:01 / 00:34:01');
      const { displayTime, mapTimeEntries } = useMapTime(
        computed(() => mapId),
        liveTime
      );
      expect(displayTime.value).toBe(fixedTime);
      expect(mapTimeEntries.value.map((entry) => entry.value)).toEqual(['15:28:00', '03:28:00']);
      liveTime.value = '12:35:58 / 00:35:58';
      expect(displayTime.value).toBe(fixedTime);
      expect(mapTimeEntries.value.map((entry) => entry.value)).toEqual(['15:28:00', '03:28:00']);
    }
  );
  it('resumes the live readings when leaving a fixed-time map', () => {
    const mapId = ref('55f2d3fd4bdc2d5f408b4567');
    const liveTime = ref('12:34:01 / 00:34:01');
    const { displayTime } = useMapTime(
      computed(() => mapId.value),
      liveTime
    );
    expect(displayTime.value).toBe('15:28:00 / 03:28:00');
    liveTime.value = '12:35:58 / 00:35:58';
    mapId.value = CUSTOMS_ID;
    expect(displayTime.value).toBe('12:35:58 / 00:35:58');
    liveTime.value = '12:36:05 / 00:36:05';
    expect(displayTime.value).toBe('12:36:05 / 00:36:05');
  });
});
describe('useMapTime Cultist window', () => {
  it.each([
    ['21:59', false],
    ['22:00', true],
    ['23:59', true],
    ['00:00', true],
    ['06:59', true],
    ['07:00', false],
  ])('at %s raid time on Customs is %s', (time, expected) => {
    expect(entriesFor(CUSTOMS_ID, `${time}:00`)[0]?.cultist).toBe(expected);
  });
  it.each([-1, 24, 25, 22.5, Number.NaN, Number.POSITIVE_INFINITY])(
    'fails closed for out-of-range hour %s',
    (hour) => {
      expect(isCultistWindow(hour)).toBe(false);
    }
  );
  it('flags each live slot on its own for a permitted map', () => {
    const flags = entriesFor(CUSTOMS_ID, '11:00:00 / 23:00:00').map((entry) => entry.cultist);
    expect(flags).toEqual([false, true]);
  });
  it.each(PERMITTED_MAPS)(
    'shows the Cultist window on permitted map %s (%s) with scope %s',
    (_, mapId, expectedScope) => {
      expect(isCultistWindowMap(mapId)).toBe(true);
      expect(CULTIST_WINDOW_MAPS.has(mapId)).toBe(true);
      expect(getCultistWindowScope(mapId)).toBe(expectedScope);
      const entries = entriesFor(mapId, '23:00:00 / 11:00:00');
      expect(entries.map((entry) => entry.cultist)).toEqual([true, false]);
      expect(entries.map((entry) => entry.cultistScope)).toEqual([expectedScope, expectedScope]);
    }
  );
  it.each(EXCLUDED_MAPS)('omits the Cultist window on excluded map %s (%s)', (_, mapId) => {
    expect(isCultistWindowMap(mapId)).toBe(false);
    expect(getCultistWindowScope(mapId)).toBeUndefined();
    const entries = entriesFor(mapId, '23:00:00 / 11:00:00');
    expect(entries.map((entry) => entry.cultist)).toEqual([undefined, undefined]);
    expect(entries.map((entry) => entry.cultistScope)).toEqual([undefined, undefined]);
  });
  it.each(Object.keys(STATIC_TIME_MAPS))('omits the window on static-time map %s', (mapId) => {
    expect(isCultistWindowMap(mapId)).toBe(false);
    const flags = entriesFor(mapId, '23:00:00 / 11:00:00').map((entry) => entry.cultist);
    expect(flags).toEqual([undefined, undefined]);
  });
  it.each([null, undefined, '', 'all', 'customs', 'unverified-map-id'])(
    'fails closed on unverified or missing map id %s',
    (mapId) => {
      expect(isCultistWindowMap(mapId)).toBe(false);
      const flags = entriesFor(mapId, '23:00:00 / 11:00:00').map((entry) => entry.cultist);
      expect(flags).toEqual([undefined, undefined]);
    }
  );
});
