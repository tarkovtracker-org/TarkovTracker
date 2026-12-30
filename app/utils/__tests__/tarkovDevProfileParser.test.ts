import { describe, it, expect } from 'vitest';
import { validateTarkovDevProfile, parseTarkovDevProfile } from '@/utils/tarkovDevProfileParser';
const buildValidProfile = (overrides?: Record<string, unknown>) => ({
  aid: 8560316,
  info: {
    nickname: 'TestPlayer',
    side: 'Usec',
    experience: 217726,
    memberCategory: 2,
    prestigeLevel: 0,
  },
  skills: {
    Common: [
      { Id: 'Endurance', Progress: 448.0368 },
      { Id: 'Strength', Progress: 684.279 },
      { Id: 'BotReload', Progress: 0 },
      { Id: 'BotSound', Progress: 0 },
    ],
  },
  ...overrides,
});
describe('validateTarkovDevProfile', () => {
  it('accepts a valid profile', () => {
    expect(validateTarkovDevProfile(buildValidProfile())).toBe(true);
  });
  it('rejects null', () => {
    expect(validateTarkovDevProfile(null)).toBe(false);
  });
  it('rejects non-object', () => {
    expect(validateTarkovDevProfile('string')).toBe(false);
    expect(validateTarkovDevProfile(42)).toBe(false);
  });
  it('rejects missing aid', () => {
    expect(validateTarkovDevProfile(buildValidProfile({ aid: undefined }))).toBe(false);
  });
  it('rejects non-positive aid', () => {
    expect(validateTarkovDevProfile(buildValidProfile({ aid: 0 }))).toBe(false);
    expect(validateTarkovDevProfile(buildValidProfile({ aid: -1 }))).toBe(false);
  });
  it('rejects non-integer aid', () => {
    expect(validateTarkovDevProfile(buildValidProfile({ aid: 1.5 }))).toBe(false);
  });
  it('rejects aid exceeding Number.MAX_SAFE_INTEGER', () => {
    expect(validateTarkovDevProfile(buildValidProfile({ aid: Number.MAX_SAFE_INTEGER + 1 }))).toBe(
      false
    );
  });
  it('rejects missing info.side', () => {
    expect(
      validateTarkovDevProfile(buildValidProfile({ info: { nickname: 'X', experience: 100 } }))
    ).toBe(false);
  });
  it('rejects missing info.experience', () => {
    expect(
      validateTarkovDevProfile(buildValidProfile({ info: { nickname: 'X', side: 'Usec' } }))
    ).toBe(false);
  });
  it.each([-1, NaN, Infinity, -Infinity, 1.5, Number.MAX_SAFE_INTEGER + 1, '100'])(
    'rejects invalid cumulative XP %s',
    (experience) => {
      const base = buildValidProfile();
      const profile = { ...base, info: { ...base.info, experience } };
      expect(validateTarkovDevProfile(profile)).toBe(false);
      expect(parseTarkovDevProfile(profile).ok).toBe(false);
    }
  );
  it.each([0, 1, Number.MAX_SAFE_INTEGER])('preserves valid cumulative XP %s', (experience) => {
    const base = buildValidProfile();
    const profile = { ...base, info: { ...base.info, experience } };
    expect(validateTarkovDevProfile(profile)).toBe(true);
    const result = parseTarkovDevProfile(profile);
    expect(result.ok && result.data.totalXP).toBe(experience);
  });
  it('rejects missing skills.Common', () => {
    expect(validateTarkovDevProfile(buildValidProfile({ skills: {} }))).toBe(false);
  });
});
describe('parseTarkovDevProfile', () => {
  it('parses a valid profile', () => {
    const result = parseTarkovDevProfile(buildValidProfile());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.tarkovUid).toBe(8560316);
    expect(result.data.displayName).toBe('TestPlayer');
    expect(result.data.pmcFaction).toBe('USEC');
    expect(result.data.totalXP).toBe(217726);
    expect(result.data.prestigeLevel).toBe(0);
    expect(result.data).not.toHaveProperty('rawProfile');
  });
  it('extracts only completed achievements from the upstream ID-to-timestamp map', () => {
    const completedId = '6554da7c63b2db07ca7fae64';
    const result = parseTarkovDevProfile(
      buildValidProfile({
        achievements: {
          [completedId]: 1760000000,
          '6554da7c63b2db07ca7fae65': 0,
          '6554da7c63b2db07ca7fae66': -1,
          '6554da7c63b2db07ca7fae67': '1760000000',
          '6554da7c63b2db07ca7fae68': 1.5,
          'not an id': 1760000000,
          ['__proto__']: 1760000000,
        },
      })
    );
    expect(result.ok && result.data).toHaveProperty('achievementIds', [completedId]);
  });
  it('keeps legacy and malformed snapshots importable without achievement data', () => {
    for (const achievements of [undefined, null, [], 'invalid']) {
      const result = parseTarkovDevProfile(buildValidProfile({ achievements }));
      expect(result.ok).toBe(true);
      expect(result.ok && result.data.achievementIds).toBeUndefined();
    }
  });
  it('reads Seasonal modifiers and tells a missing list from an empty one', () => {
    const modifier = 'a'.repeat(24);
    const parse = (selectedSeasonalPerkIds: unknown) => {
      const result = parseTarkovDevProfile(buildValidProfile({ selectedSeasonalPerkIds }));
      return result.ok ? result.data.seasonalModifierIds : 'rejected';
    };
    expect(parse([modifier, modifier, 'invalid', 7])).toEqual([modifier]);
    expect(parse([])).toEqual([]);
    for (const missing of [undefined, null, 'invalid']) expect(parse(missing)).toBeUndefined();
  });
  it('extracts the updated timestamp when present', () => {
    const result = parseTarkovDevProfile(buildValidProfile({ updated: 1785524290902 }));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.updatedAt).toBe(1785524290902);
  });
  it('returns a null updated timestamp when missing or invalid', () => {
    const missing = parseTarkovDevProfile(buildValidProfile());
    expect(missing.ok && missing.data.updatedAt).toBeNull();
    const invalid = parseTarkovDevProfile(buildValidProfile({ updated: 'yesterday' }));
    expect(invalid.ok && invalid.data.updatedAt).toBeNull();
    const negative = parseTarkovDevProfile(buildValidProfile({ updated: -5 }));
    expect(negative.ok && negative.data.updatedAt).toBeNull();
    const outOfRange = parseTarkovDevProfile(buildValidProfile({ updated: 8.64e15 + 1 }));
    expect(outOfRange.ok && outOfRange.data.updatedAt).toBeNull();
  });
  it('computes skill levels from Progress / 100 floored', () => {
    const result = parseTarkovDevProfile(buildValidProfile());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.skills.Endurance).toBe(4);
    expect(result.data.skills.Strength).toBe(6);
  });
  it('skips negative and non-finite progress while keeping valid skill levels', () => {
    const profile = buildValidProfile({
      skills: {
        Common: [
          { Id: 'Strength', Progress: -1 },
          { Id: 'Health', Progress: NaN },
          { Id: 'Vitality', Progress: Infinity },
          { Id: 'Pistol', Progress: 0 },
          { Id: 'Endurance', Progress: 5200 },
        ],
      },
    });
    const result = parseTarkovDevProfile(profile);
    expect(result.ok && result.data.skills).toEqual({ Pistol: 0, Endurance: 51 });
  });
  it('filters out bot skills', () => {
    const result = parseTarkovDevProfile(buildValidProfile());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.skills.BotReload).toBeUndefined();
    expect(result.data.skills.BotSound).toBeUndefined();
  });
  it('handles Progress=0 correctly', () => {
    const profile = buildValidProfile({
      skills: {
        Common: [{ Id: 'Pistol', Progress: 0 }],
      },
    });
    const result = parseTarkovDevProfile(profile);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.skills.Pistol).toBe(0);
  });
  it('caps skill level at 51', () => {
    const profile = buildValidProfile({
      skills: {
        Common: [{ Id: 'Endurance', Progress: 5200 }],
      },
    });
    const result = parseTarkovDevProfile(profile);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.skills.Endurance).toBe(51);
  });
  it('normalizes faction Usec to USEC', () => {
    const result = parseTarkovDevProfile(buildValidProfile());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.pmcFaction).toBe('USEC');
  });
  it('normalizes faction Bear to BEAR', () => {
    const profile = buildValidProfile({
      info: {
        nickname: 'BearPlayer',
        side: 'Bear',
        experience: 100,
        memberCategory: 0,
        prestigeLevel: 0,
      },
    });
    const result = parseTarkovDevProfile(profile);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.pmcFaction).toBe('BEAR');
  });
  it('maps memberCategory 0 to edition 1 (Standard)', () => {
    const profile = buildValidProfile({
      info: {
        nickname: 'X',
        side: 'Usec',
        experience: 100,
        memberCategory: 0,
        prestigeLevel: 0,
      },
    });
    const result = parseTarkovDevProfile(profile);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.gameEditionGuess).toBe(1);
  });
  it('maps memberCategory 2 to edition 4 (EoD)', () => {
    const result = parseTarkovDevProfile(buildValidProfile());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.gameEditionGuess).toBe(4);
  });
  it('maps memberCategory 1024 to edition 5 (Unheard)', () => {
    const profile = buildValidProfile({
      info: {
        nickname: 'X',
        side: 'Usec',
        experience: 100,
        memberCategory: 1024,
        prestigeLevel: 0,
      },
    });
    const result = parseTarkovDevProfile(profile);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.gameEditionGuess).toBe(5);
  });
  it('maps memberCategory 1026 to edition 6 (EoD + Unheard)', () => {
    const profile = buildValidProfile({
      info: {
        nickname: 'X',
        side: 'Usec',
        experience: 100,
        memberCategory: 1026,
        prestigeLevel: 0,
      },
    });
    const result = parseTarkovDevProfile(profile);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.gameEditionGuess).toBe(6);
  });
  it('returns null for unknown memberCategory', () => {
    const profile = buildValidProfile({
      info: {
        nickname: 'X',
        side: 'Usec',
        experience: 100,
        memberCategory: 99,
        prestigeLevel: 0,
      },
    });
    const result = parseTarkovDevProfile(profile);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.gameEditionGuess).toBeNull();
  });
  it('clamps prestige to 0-6', () => {
    const profile = buildValidProfile({
      info: {
        nickname: 'X',
        side: 'Usec',
        experience: 100,
        prestigeLevel: 10,
      },
    });
    const result = parseTarkovDevProfile(profile);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.prestigeLevel).toBe(6);
  });
  it.each([NaN, Infinity, -Infinity, -1, 2.5, null, '3'])(
    'rejects explicit malformed prestige %s',
    (prestigeLevel) => {
      const profile = buildValidProfile();
      Object.assign(profile.info, { prestigeLevel });
      expect(validateTarkovDevProfile(profile)).toBe(false);
      expect(parseTarkovDevProfile(profile).ok).toBe(false);
    }
  );
  it('defaults prestige to 0 when missing', () => {
    const profile = buildValidProfile({
      info: {
        nickname: 'X',
        side: 'Usec',
        experience: 100,
      },
    });
    const result = parseTarkovDevProfile(profile);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.prestigeLevel).toBe(0);
  });
  it('returns error for invalid input', () => {
    const result = parseTarkovDevProfile({ foo: 'bar' });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toBeTruthy();
  });
});
