import { assertEquals } from 'jsr:@std/assert@1.0.19';
import { isTeamGameMode, teamIdColumnForMode } from './team-mode.ts';
Deno.test('maps every supported game mode to its user_system team column', () => {
  assertEquals(teamIdColumnForMode('pvp'), 'pvp_team_id');
  assertEquals(teamIdColumnForMode('pve'), 'pve_team_id');
  assertEquals(teamIdColumnForMode('seasonal'), 'seasonal_team_id');
});
Deno.test('identifies supported game modes and rejects unsupported ones', () => {
  assertEquals(isTeamGameMode('seasonal'), true);
  assertEquals(isTeamGameMode('arena'), false);
  assertEquals(isTeamGameMode(null), false);
});
