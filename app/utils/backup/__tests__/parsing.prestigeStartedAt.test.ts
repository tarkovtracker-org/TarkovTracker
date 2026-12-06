import { describe, expect, it } from 'vitest';
import { validateBackup } from '@/utils/backup/parsing';
import { ACTIVE_SEASON_NUMBER } from '@/utils/constants';
const backup = (pvp: Record<string, unknown>) => ({
  _format: 'tarkovtracker-backup',
  _version: 2,
  currentGameMode: 'pvp',
  gameEdition: 1,
  tarkovUid: null,
  seasonNumber: ACTIVE_SEASON_NUMBER,
  pvp: { pmcFaction: 'USEC', level: 30, prestigeLevel: 1, ...pvp },
  pve: { pmcFaction: 'BEAR', level: 1 },
  seasonal: null,
});
describe('backup prestige start time', () => {
  it('restores a saved prestige start time', () => {
    const result = validateBackup(backup({ prestigeStartedAt: 1764950400000 }));
    expect(result.ok && result.data.pvp.prestigeStartedAt).toBe(1764950400000);
  });
  it('accepts older backups that have no start time', () => {
    const result = validateBackup(backup({}));
    expect(result.ok && result.data.pvp.prestigeStartedAt).toBe(0);
  });
});
