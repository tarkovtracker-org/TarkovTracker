import { describe, expect, it } from 'vitest';
import {
  createTeamClearMessage,
  createTeamPositionMessage,
  isTeamPositionExpired,
  isTeamPositionStale,
  parseTeamClearMessage,
  parseTeamPositionMessage,
  TEAM_POSITION_EXPIRY_MS,
  TEAM_POSITION_STALE_MS,
  teamPositionColor,
  teamPositionPlacement,
} from '@/features/maps/utils/teamMapPosition';
const teammates = ['player-b', 'player-c'];
const point = { mapId: 'map-1', x: 10, y: 2, z: -30, heading: 1.5, capturedAt: 90_000 };
describe('team map position messages', () => {
  it('restores a position on the clock of the browser that receives it', () => {
    const message = createTeamPositionMessage('player-b', point, 100_000);
    expect(message).not.toHaveProperty('capturedAt');
    expect(parseTeamPositionMessage(message, teammates, 5_000_000)).toEqual({
      userId: 'player-b',
      point: { ...point, capturedAt: 4_990_000 },
    });
  });
  it('treats a capture from the future as taken now', () => {
    expect(createTeamPositionMessage('player-b', point, 1).ageMs).toBe(0);
  });
  it.each([
    ['nothing', null],
    ['text', 'position'],
    ['another version', { v: 2 }],
    ['someone outside the team', { userId: 'player-x' }],
    ['no sender', { userId: undefined }],
    ['a map id with markup', { mapId: '<img>' }],
    ['a missing map', { mapId: undefined }],
    ['a text coordinate', { x: '10' }],
    ['a coordinate off every map', { z: 1e9 }],
    ['an endless heading', { heading: Infinity }],
    ['a negative age', { ageMs: -1 }],
    ['an expired age', { ageMs: TEAM_POSITION_EXPIRY_MS }],
  ])('drops %s', (_label, change) => {
    const message = createTeamPositionMessage('player-b', point, 100_000);
    const payload = typeof change === 'object' && change ? { ...message, ...change } : change;
    expect(parseTeamPositionMessage(payload, teammates, 0)).toBeNull();
  });
  it('lets only a teammate clear their own marker', () => {
    expect(parseTeamClearMessage(createTeamClearMessage('player-c'), teammates)).toBe('player-c');
    expect(parseTeamClearMessage(createTeamClearMessage('player-x'), teammates)).toBeNull();
    expect(parseTeamClearMessage(undefined, teammates)).toBeNull();
  });
});
describe('team map position display', () => {
  it('fades and then drops an old position', () => {
    const at = (age: number) => point.capturedAt + age;
    expect(isTeamPositionStale(point, at(TEAM_POSITION_STALE_MS - 1))).toBe(false);
    expect(isTeamPositionStale(point, at(TEAM_POSITION_STALE_MS))).toBe(true);
    expect(isTeamPositionExpired(point, at(TEAM_POSITION_EXPIRY_MS - 1))).toBe(false);
    expect(isTeamPositionExpired(point, at(TEAM_POSITION_EXPIRY_MS))).toBe(true);
  });
  it('gives each of ten players their own color, whatever order the roster arrives in', () => {
    const roster = Array.from({ length: 10 }, (_, index) => `player-${index}`);
    const colors = roster.map((id) => teamPositionColor(roster, id));
    expect(new Set(colors.map(({ swatch }) => swatch)).size).toBe(10);
    expect(roster.map((id) => teamPositionColor([...roster].reverse(), id))).toEqual(colors);
  });
  it('puts the names of four teammates on different sides', () => {
    expect(new Set([0, 1, 2, 3].map(teamPositionPlacement)).size).toBe(4);
    expect(teamPositionPlacement(4)).toBe(teamPositionPlacement(0));
  });
});
