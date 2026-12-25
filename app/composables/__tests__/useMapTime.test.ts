import { describe, expect, it, vi } from 'vitest';
import { useMapTime } from '@/composables/useMapTime';
import { STATIC_TIME_MAPS } from '@/utils/mapTime';
vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({ t: (key: string) => key }),
}));
const entriesFor = (mapId: string, time: string) =>
  useMapTime(
    computed(() => mapId),
    ref(time)
  ).mapTimeEntries.value;
describe('useMapTime Cultist window', () => {
  it.each([
    ['21:59', false],
    ['22:00', true],
    ['00:00', true],
    ['06:59', true],
    ['07:00', false],
  ])('at %s raid time is %s', (time, expected) => {
    expect(entriesFor('customs', `${time}:00`)[0]?.cultist).toBe(expected);
  });
  it('flags each live slot on its own', () => {
    const flags = entriesFor('customs', '11:00:00 / 23:00:00').map((entry) => entry.cultist);
    expect(flags).toEqual([false, true]);
  });
  it.each(Object.keys(STATIC_TIME_MAPS))('omits the window on static-time map %s', (mapId) => {
    const flags = entriesFor(mapId, '23:00:00 / 11:00:00').map((entry) => entry.cultist);
    expect(flags).toEqual([undefined, undefined]);
  });
});
