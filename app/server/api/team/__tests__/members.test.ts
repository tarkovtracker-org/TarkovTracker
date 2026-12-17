/**
 * Team Members API Tests
 *
 * Tests the /api/team/members endpoint for:
 * - Team membership validation
 * - Profile data fallback handling
 * - Authentication context and manual validation fallback
 */
// @vitest-environment happy-dom
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BASE_SITE_CONTEXT,
  createRouterStub,
  stubEdgeCache,
} from '@/server/utils/__tests__/eventStubs';
import type { H3Event } from 'h3';
const VALID_TEAM_ID = 'a1b2c3d4-e5f6-4a7b-8c9d-e0f1a2b3c4d5';
const VALID_USER_ID = '11111111-1111-4111-8111-111111111111';
const { mockGetQuery, mockGetRequestHeader, mockFetch } = vi.hoisted(() => ({
  mockGetQuery: vi.fn(),
  mockGetRequestHeader: vi.fn(),
  mockFetch: vi.fn(),
}));
// Reused supabase response stubs; each handler call consumes one link in order.
const membershipResponse = (gameMode: 'pvp' | 'seasonal') => ({
  ok: true,
  json: async () => [{ game_mode: gameMode, user_id: VALID_USER_ID }],
});
const memberIdsResponse = () => ({
  ok: true,
  json: async () => [{ user_id: VALID_USER_ID }],
});
const emptySummaryResponse = () => ({ ok: true, json: async () => [] });
const editionResponse = (gameEdition: number) => ({
  ok: true,
  json: async () => [{ game_edition: gameEdition, user_id: VALID_USER_ID }],
});
const activeSeasonResponse = (season: number) => ({ ok: true, json: async () => season });
const seasonalSummaryResponse = (tasksCompleted: number | null) => ({
  ok: true,
  json: async () => [
    {
      user_id: VALID_USER_ID,
      display_name: 'Seasonal Player',
      level: 12,
      tasks_completed: tasksCompleted,
    },
  ],
});
const runtimeConfig = {
  apiProtection: {
    trustProxy: false,
  },
  supabaseUrl: 'https://test.supabase.co',
  supabaseServiceKey: 'test-service-key',
  supabaseAnonKey: 'test-anon-key',
};
vi.mock('h3', async () => {
  const actual = await vi.importActual('h3');
  return {
    ...actual,
    getQuery: mockGetQuery,
    getRequestHeader: mockGetRequestHeader,
  };
});
global.fetch = mockFetch as typeof fetch;
mockNuxtImport('useRuntimeConfig', () => () => runtimeConfig);
mockNuxtImport('useRouter', () => () => createRouterStub());
describe('Team Members API', () => {
  let mockEvent: Partial<H3Event>;
  beforeEach(() => {
    vi.clearAllMocks();
    // `clearAllMocks` keeps `mockResolvedValueOnce` queues, so unconsumed
    // responses would leak into the next test and mask real failures.
    mockFetch.mockReset();
    // Reset runtime config to default state
    runtimeConfig.apiProtection.trustProxy = false;
    runtimeConfig.supabaseUrl = 'https://test.supabase.co';
    runtimeConfig.supabaseServiceKey = 'test-service-key';
    runtimeConfig.supabaseAnonKey = 'test-anon-key';
    mockEvent = {
      node: {
        req: {} as H3Event['node']['req'],
        res: {
          setHeader: vi.fn(),
        } as unknown as H3Event['node']['res'],
      },
      context: {
        auth: {
          user: {
            id: '11111111-1111-4111-8111-111111111111',
          },
        },
        ...BASE_SITE_CONTEXT,
      },
    };
  });
  describe('Configuration validation', () => {
    it('should serve team members in production mode', async () => {
      const originalNodeEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'production';
      vi.resetModules();
      mockGetQuery.mockReturnValue({ teamId: VALID_TEAM_ID });
      try {
        mockFetch
          .mockResolvedValueOnce({
            ok: true,
            json: async () => [
              { game_mode: 'pvp', user_id: '11111111-1111-4111-8111-111111111111' },
            ],
          })
          .mockResolvedValueOnce({
            ok: true,
            json: async () => [{ user_id: '11111111-1111-4111-8111-111111111111' }],
          })
          .mockResolvedValueOnce({
            ok: true,
            json: async () => [
              {
                user_id: '11111111-1111-4111-8111-111111111111',
                display_name: 'Player1',
                level: 15,
                tasks_completed: 10,
              },
            ],
          })
          .mockResolvedValueOnce({
            ok: true,
            json: async () => [
              {
                game_edition: 3,
                user_id: '11111111-1111-4111-8111-111111111111',
              },
            ],
          });
        const { default: handler } = await import('@/server/api/team/members');
        await expect(handler(mockEvent as H3Event)).resolves.toEqual({
          members: ['11111111-1111-4111-8111-111111111111'],
          profiles: {
            '11111111-1111-4111-8111-111111111111': {
              displayName: 'Player1',
              gameEdition: 3,
              gameMode: 'pvp',
              level: 15,
              tasksCompleted: 10,
            },
          },
        });
      } finally {
        process.env.NODE_ENV = originalNodeEnv;
        vi.resetModules();
      }
    });
    it('should throw error when supabaseUrl is missing', async () => {
      runtimeConfig.supabaseUrl = '';
      mockGetQuery.mockReturnValue({ teamId: VALID_TEAM_ID });
      const { default: handler } = await import('@/server/api/team/members');
      await expect(handler(mockEvent as H3Event)).rejects.toThrow('Service configuration error');
    });
    it('should allow missing supabaseServiceKey when auth header exists', async () => {
      runtimeConfig.supabaseServiceKey = '';
      mockGetQuery.mockReturnValue({ teamId: VALID_TEAM_ID });
      mockGetRequestHeader.mockImplementation((_, header: string) => {
        if (header === 'authorization') return 'Bearer valid-token';
        return undefined;
      });
      mockFetch
        .mockResolvedValueOnce({
          ok: true,
          json: async () => [{ game_mode: 'pvp', user_id: '11111111-1111-4111-8111-111111111111' }],
        })
        .mockResolvedValueOnce({
          ok: true,
          json: async () => [{ game_mode: 'pvp', user_id: '11111111-1111-4111-8111-111111111111' }],
        })
        .mockResolvedValueOnce({
          ok: true,
          json: async () => [],
        })
        .mockResolvedValueOnce({
          ok: true,
          json: async () => [],
        });
      const { default: handler } = await import('@/server/api/team/members');
      const result = await handler(mockEvent as H3Event);
      expect(result.members).toEqual(['11111111-1111-4111-8111-111111111111']);
    });
    it('should require auth token when supabaseServiceKey is missing', async () => {
      runtimeConfig.supabaseServiceKey = '';
      mockGetQuery.mockReturnValue({ teamId: VALID_TEAM_ID });
      mockGetRequestHeader.mockReturnValue(undefined);
      const { default: handler } = await import('@/server/api/team/members');
      await expect(handler(mockEvent as H3Event)).rejects.toThrow('Missing auth token');
    });
    it('should throw error when supabaseAnonKey is missing', async () => {
      runtimeConfig.supabaseAnonKey = '';
      mockGetQuery.mockReturnValue({ teamId: VALID_TEAM_ID });
      const { default: handler } = await import('@/server/api/team/members');
      await expect(handler(mockEvent as H3Event)).rejects.toThrow('Service configuration error');
    });
  });
  describe('Team membership validation', () => {
    it('should require teamId query parameter', async () => {
      mockGetQuery.mockReturnValue({});
      const { default: handler } = await import('@/server/api/team/members');
      await expect(handler(mockEvent as H3Event)).rejects.toThrow('teamId is required');
    });
    it.each([
      ['a query-injection payload', 'team-1&select=*'],
      ['a non-UUID alphanumeric id', 'abc'],
      ['a placeholder non-UUID string', 'not-a-uuid'],
      ['a UUID missing a segment', '33333333-3333-4333-8333'],
      ['a UUID with invalid characters', '33333333-3333-4333-8333-33333333333g'],
      ['an oversized string', 'a'.repeat(200)],
    ])('should reject %s as teamId', async (_description, teamId) => {
      mockGetQuery.mockReturnValue({ teamId });
      const { default: handler } = await import('@/server/api/team/members');
      await expect(handler(mockEvent as H3Event)).rejects.toThrow('Invalid teamId');
      expect(mockFetch).not.toHaveBeenCalled();
    });
    it('should reject a whitespace-only teamId as missing', async () => {
      mockGetQuery.mockReturnValue({ teamId: '   ' });
      const { default: handler } = await import('@/server/api/team/members');
      await expect(handler(mockEvent as H3Event)).rejects.toThrow('teamId is required');
    });
    it('should accept a valid UUID teamId regardless of case', async () => {
      mockGetQuery.mockReturnValue({ teamId: VALID_TEAM_ID.toUpperCase() });
      mockFetch
        .mockResolvedValueOnce({
          ok: true,
          json: async () => [{ game_mode: 'pvp', user_id: '11111111-1111-4111-8111-111111111111' }],
        })
        .mockResolvedValueOnce({
          ok: true,
          json: async () => [{ user_id: '11111111-1111-4111-8111-111111111111' }],
        })
        .mockResolvedValueOnce({ ok: true, json: async () => [] })
        .mockResolvedValueOnce({ ok: true, json: async () => [] });
      const { default: handler } = await import('@/server/api/team/members');
      const result = await handler(mockEvent as H3Event);
      expect(result.members).toEqual(['11111111-1111-4111-8111-111111111111']);
    });
    it('should require user to be team member', async () => {
      mockGetQuery.mockReturnValue({ teamId: VALID_TEAM_ID });
      // Mock empty membership check
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => [],
      });
      const { default: handler } = await import('@/server/api/team/members');
      await expect(handler(mockEvent as H3Event)).rejects.toThrow('Not a team member');
    });
    it('should handle failed membership check', async () => {
      mockGetQuery.mockReturnValue({ teamId: VALID_TEAM_ID });
      // Mock failed membership check
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 500,
      });
      const { default: handler } = await import('@/server/api/team/members');
      await expect(handler(mockEvent as H3Event)).rejects.toThrow('Failed membership check');
    });
    it('should handle failed members fetch', async () => {
      mockGetQuery.mockReturnValue({ teamId: VALID_TEAM_ID });
      mockFetch
        // Mock successful membership check
        .mockResolvedValueOnce({
          ok: true,
          json: async () => [{ game_mode: 'pvp', user_id: '11111111-1111-4111-8111-111111111111' }],
        })
        // Mock failed fetch all members
        .mockResolvedValueOnce({
          ok: false,
          status: 500,
        });
      const { default: handler } = await import('@/server/api/team/members');
      await expect(handler(mockEvent as H3Event)).rejects.toThrow('Failed to load members');
    });
    it('should return members when user is valid team member', async () => {
      mockGetQuery.mockReturnValue({ teamId: VALID_TEAM_ID });
      // Mock successful membership check
      mockFetch
        .mockResolvedValueOnce({
          ok: true,
          json: async () => [{ game_mode: 'pvp', user_id: '11111111-1111-4111-8111-111111111111' }],
        })
        // Mock fetch all members
        .mockResolvedValueOnce({
          ok: true,
          json: async () => [
            { user_id: '11111111-1111-4111-8111-111111111111' },
            { user_id: '22222222-2222-4222-8222-222222222222' },
          ],
        })
        // Mock profiles fetch
        .mockResolvedValueOnce({
          ok: true,
          json: async () => [
            {
              user_id: '11111111-1111-4111-8111-111111111111',
              display_name: 'Player1',
              level: 15,
              tasks_completed: 10,
            },
            {
              user_id: '22222222-2222-4222-8222-222222222222',
              display_name: 'Player2',
              level: 20,
              tasks_completed: 15,
            },
          ],
        })
        .mockResolvedValueOnce({
          ok: true,
          json: async () => [
            {
              game_edition: 3,
              user_id: '11111111-1111-4111-8111-111111111111',
            },
            {
              game_edition: 4,
              user_id: '22222222-2222-4222-8222-222222222222',
            },
          ],
        });
      const { default: handler } = await import('@/server/api/team/members');
      const result = await handler(mockEvent as H3Event);
      expect(result).toEqual({
        members: ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222'],
        profiles: {
          '11111111-1111-4111-8111-111111111111': {
            displayName: 'Player1',
            gameEdition: 3,
            gameMode: 'pvp',
            level: 15,
            tasksCompleted: 10,
          },
          '22222222-2222-4222-8222-222222222222': {
            displayName: 'Player2',
            gameEdition: 4,
            gameMode: 'pvp',
            level: 20,
            tasksCompleted: 15,
          },
        },
      });
    });
  });
  describe('Normalized profile handling', () => {
    it('returns a partial team response without querying legacy progress', async () => {
      mockGetQuery.mockReturnValue({ teamId: VALID_TEAM_ID });
      mockFetch
        .mockResolvedValueOnce(membershipResponse('pvp'))
        .mockResolvedValueOnce(memberIdsResponse())
        .mockResolvedValueOnce(emptySummaryResponse())
        .mockResolvedValueOnce(editionResponse(3))
        .mockRejectedValueOnce(new Error('Timed out while loading team metadata'));
      const { default: handler } = await import('@/server/api/team/members');
      const result = await handler(mockEvent as H3Event);
      expect(result.members).toEqual(['11111111-1111-4111-8111-111111111111']);
      expect(result.profiles).toEqual({});
    });
    it('keeps unknown summary values when only legacy progress has a level', async () => {
      mockGetQuery.mockReturnValue({ teamId: VALID_TEAM_ID });
      mockFetch
        .mockResolvedValueOnce({
          ok: true,
          json: async () => [{ game_mode: 'pvp', user_id: '11111111-1111-4111-8111-111111111111' }],
        })
        .mockResolvedValueOnce({
          ok: true,
          json: async () => [{ user_id: '11111111-1111-4111-8111-111111111111' }],
        })
        .mockResolvedValueOnce({
          ok: true,
          json: async () => [
            {
              display_name: null,
              level: null,
              tasks_completed: 0,
              user_id: '11111111-1111-4111-8111-111111111111',
            },
          ],
        })
        .mockResolvedValueOnce({
          ok: true,
          json: async () => [{ game_edition: 3, user_id: '11111111-1111-4111-8111-111111111111' }],
        })
        .mockResolvedValueOnce({
          ok: true,
          json: async () => [
            {
              pvp_data: {
                displayName: 'Placeholder Recovered',
                level: 21,
                taskCompletions: { a: true },
              },
              user_id: '11111111-1111-4111-8111-111111111111',
            },
          ],
        });
      const { default: handler } = await import('@/server/api/team/members');
      const result = await handler(mockEvent as H3Event);
      expect(result.profiles['11111111-1111-4111-8111-111111111111']).toEqual({
        displayName: null,
        gameEdition: 3,
        gameMode: 'pvp',
        level: null,
        tasksCompleted: 0,
      });
    });
    it('skips the legacy fallback instead of querying user_progress without a service key', async () => {
      // `user_progress` is owner-only, so a caller-JWT read would always be
      // empty. The route must not issue it.
      runtimeConfig.supabaseServiceKey = '';
      mockGetQuery.mockReturnValue({ teamId: VALID_TEAM_ID });
      mockGetRequestHeader.mockImplementation((_, header: string) =>
        header === 'authorization' ? 'Bearer valid-token' : undefined
      );
      mockFetch
        .mockResolvedValueOnce({
          ok: true,
          json: async () => [{ game_mode: 'pvp', user_id: '11111111-1111-4111-8111-111111111111' }],
        })
        .mockResolvedValueOnce({
          ok: true,
          json: async () => [{ user_id: '11111111-1111-4111-8111-111111111111' }],
        })
        .mockResolvedValueOnce({
          ok: true,
          json: async () => [
            {
              display_name: null,
              level: null,
              tasks_completed: 0,
              user_id: '11111111-1111-4111-8111-111111111111',
            },
          ],
        });
      const { default: handler } = await import('@/server/api/team/members');
      const result = await handler(mockEvent as H3Event);
      expect(result.members).toEqual(['11111111-1111-4111-8111-111111111111']);
      const legacyCalls = mockFetch.mock.calls.filter(([url]) =>
        String(url).includes('user_progress')
      );
      expect(legacyCalls).toEqual([]);
    });
    it('omits profiles when normalized summaries are missing despite legacy progress', async () => {
      mockGetQuery.mockReturnValue({ teamId: VALID_TEAM_ID });
      mockFetch
        .mockResolvedValueOnce(membershipResponse('pvp'))
        .mockResolvedValueOnce(memberIdsResponse())
        .mockResolvedValueOnce(emptySummaryResponse())
        .mockResolvedValueOnce(editionResponse(3))
        .mockResolvedValueOnce({
          ok: true,
          json: async () => [
            {
              pve_data: {},
              pvp_data: {
                displayName: 'Legacy Teammate',
                level: 34,
                taskCompletions: {
                  complete: { complete: true },
                  pending: { complete: false },
                },
              },
              user_id: '11111111-1111-4111-8111-111111111111',
            },
          ],
        });
      const { default: handler } = await import('@/server/api/team/members');
      const result = await handler(mockEvent as H3Event);
      expect(result.profiles).toEqual({});
      expect(mockFetch).toHaveBeenCalledTimes(4);
    });
    it('reads the season-aware summary view instead of progress blobs', async () => {
      mockGetQuery.mockReturnValue({ teamId: VALID_TEAM_ID });
      mockFetch
        .mockResolvedValueOnce(membershipResponse('seasonal'))
        .mockResolvedValueOnce(activeSeasonResponse(2))
        .mockResolvedValueOnce(memberIdsResponse())
        .mockResolvedValueOnce(seasonalSummaryResponse(3))
        .mockResolvedValueOnce(editionResponse(1));
      const { default: handler } = await import('@/server/api/team/members');
      await handler(mockEvent as H3Event);
      const profileUrl = String(mockFetch.mock.calls[3]?.[0] ?? '');
      expect(profileUrl).toContain('team_member_mode_summary');
      expect(profileUrl).toContain('season_number=eq.2');
      expect(profileUrl).not.toContain('progress_data');
      expect(mockFetch.mock.calls.some((call) => String(call[0]).includes('progress_data'))).toBe(
        false
      );
    });
    it('keeps profiles available when optional edition metadata fails', async () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      try {
        mockGetQuery.mockReturnValue({ teamId: VALID_TEAM_ID });
        mockFetch
          .mockResolvedValueOnce(membershipResponse('seasonal'))
          .mockResolvedValueOnce(activeSeasonResponse(2))
          .mockResolvedValueOnce(memberIdsResponse())
          .mockResolvedValueOnce(seasonalSummaryResponse(null))
          .mockResolvedValueOnce({ ok: false, status: 503 });
        const { default: handler } = await import('@/server/api/team/members');
        const result = await handler(mockEvent as H3Event);
        expect(result.profiles['11111111-1111-4111-8111-111111111111']).toEqual({
          displayName: 'Seasonal Player',
          gameEdition: 1,
          gameMode: 'seasonal',
          level: 12,
          tasksCompleted: null,
        });
        expect(warnSpy).toHaveBeenCalledWith(
          '[TeamMembers]',
          'Team edition metadata fetch failed',
          { status: 503, teamId: VALID_TEAM_ID }
        );
      } finally {
        warnSpy.mockRestore();
      }
    });
    it('should fall back to individual fetches if bulk fetch fails', async () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        mockGetQuery.mockReturnValue({ teamId: VALID_TEAM_ID });
        mockFetch
          // Mock successful membership check
          .mockResolvedValueOnce({
            ok: true,
            json: async () => [
              { game_mode: 'pvp', user_id: '11111111-1111-4111-8111-111111111111' },
            ],
          })
          // Mock fetch all members
          .mockResolvedValueOnce({
            ok: true,
            json: async () => [{ user_id: '11111111-1111-4111-8111-111111111111' }],
          })
          // Mock profiles bulk fetch FAILS
          .mockResolvedValueOnce({
            ok: false,
            status: 500,
            text: async () => 'Internal server error',
          })
          .mockResolvedValueOnce({
            ok: true,
            json: async () => [
              {
                game_edition: 2,
                user_id: '11111111-1111-4111-8111-111111111111',
              },
            ],
          })
          // Mock individual profile fetch succeeds
          .mockResolvedValueOnce({
            ok: true,
            json: async () => [
              {
                user_id: '11111111-1111-4111-8111-111111111111',
                display_name: 'Player1',
                level: 10,
                tasks_completed: 5,
              },
            ],
          });
        const { default: handler } = await import('@/server/api/team/members');
        const result = await handler(mockEvent as H3Event);
        expect(result.profiles['11111111-1111-4111-8111-111111111111']).toEqual({
          displayName: 'Player1',
          gameEdition: 2,
          gameMode: 'pvp',
          level: 10,
          tasksCompleted: 5,
        });
        expect(errorSpy).toHaveBeenCalledWith(
          '[TeamMembers]',
          'Profiles fetch error (500):',
          'Internal server error'
        );
      } finally {
        errorSpy.mockRestore();
      }
    });
  });
  describe('Team members caching', () => {
    it.each(['pvp', 'seasonal'] as const)(
      'serves the %s cache using the database-resolved season',
      async (gameMode) => {
        const originalNodeEnv = process.env.NODE_ENV;
        try {
          process.env.NODE_ENV = 'development';
          vi.resetModules();
          const entries = stubEdgeCache();
          mockGetQuery.mockReturnValue({ teamId: VALID_TEAM_ID });
          const season = gameMode === 'seasonal' ? 2 : 0;
          mockFetch.mockImplementation(async (url: string | URL) => {
            const target = String(url);
            if (gameMode === 'seasonal' && target.includes('/rpc/get_active_season_number'))
              return activeSeasonResponse(season);
            if (target.includes('team_memberships?')) {
              return membershipResponse(gameMode);
            }
            if (target.includes('team_member_mode_summary?')) {
              return {
                ok: true,
                json: async () => [
                  {
                    user_id: VALID_USER_ID,
                    display_name: 'Cached Player',
                    level: 9,
                    tasks_completed: 4,
                  },
                ],
              };
            }
            if (target.includes('user_progress?')) {
              return {
                ok: true,
                json: async () => [{ user_id: VALID_USER_ID, game_edition: 2 }],
              };
            }
            throw new Error(`Unexpected test request: ${target}`);
          });
          const { default: handler } = await import('@/server/api/team/members');
          const fresh = await handler(mockEvent as H3Event);
          expect(fresh).toEqual({
            members: [VALID_USER_ID],
            profiles: {
              [VALID_USER_ID]: {
                displayName: 'Cached Player',
                gameEdition: 2,
                gameMode,
                level: 9,
                tasksCompleted: 4,
              },
            },
          });
          const cacheKeys = [...entries.keys()].filter((url) =>
            url.includes('/__edge-cache/team-members/')
          );
          expect(cacheKeys).toHaveLength(1);
          expect(cacheKeys[0]).toContain(
            `/__edge-cache/team-members/${encodeURIComponent(`${VALID_TEAM_ID}:${VALID_USER_ID}:${season}`)}`
          );
          const summaryCallsBefore = mockFetch.mock.calls.filter((call) =>
            String(call[0]).includes('team_member_mode_summary')
          ).length;
          const cached = await handler(mockEvent as H3Event);
          expect(cached).toEqual(fresh);
          expect(
            mockFetch.mock.calls.filter((call) =>
              String(call[0]).includes('team_member_mode_summary')
            )
          ).toHaveLength(summaryCallsBefore);
        } finally {
          if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
          else process.env.NODE_ENV = originalNodeEnv;
          vi.unstubAllGlobals();
          vi.resetModules();
        }
      }
    );
    it('checks membership before serving a cached roster to a removed member', async () => {
      const originalNodeEnv = process.env.NODE_ENV;
      try {
        process.env.NODE_ENV = 'development';
        vi.resetModules();
        const entries = stubEdgeCache();
        mockGetQuery.mockReturnValue({ teamId: VALID_TEAM_ID });
        let isMember = true;
        mockFetch.mockImplementation(async (url: string | URL) => {
          const target = String(url);
          if (target.includes('team_memberships?')) {
            return isMember ? membershipResponse('pvp') : { ok: true, json: async () => [] };
          }
          if (target.includes('team_member_mode_summary?')) return emptySummaryResponse();
          if (target.includes('user_progress?')) return editionResponse(1);
          throw new Error(`Unexpected test request: ${target}`);
        });
        const { default: handler } = await import('@/server/api/team/members');
        await handler(mockEvent as H3Event);
        expect([...entries.keys()].some((url) => url.includes('/__edge-cache/team-members/'))).toBe(
          true
        );
        isMember = false;
        await expect(handler(mockEvent as H3Event)).rejects.toThrow('Not a team member');
      } finally {
        if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
        else process.env.NODE_ENV = originalNodeEnv;
        vi.unstubAllGlobals();
        vi.resetModules();
      }
    });
  });
  describe('Authentication fallback', () => {
    it('should reject malformed auth context user id', async () => {
      mockEvent.context = {
        auth: {
          user: {
            id: 'not-a-uuid',
          },
        },
        ...BASE_SITE_CONTEXT,
      };
      mockGetQuery.mockReturnValue({ teamId: VALID_TEAM_ID });
      const { default: handler } = await import('@/server/api/team/members');
      await expect(handler(mockEvent as H3Event)).rejects.toThrow('Invalid token');
    });
    it('should validate auth token when context.auth is missing', async () => {
      mockEvent.context = { ...BASE_SITE_CONTEXT };
      mockGetQuery.mockReturnValue({ teamId: VALID_TEAM_ID });
      mockGetRequestHeader.mockImplementation((_, header: string) => {
        if (header === 'authorization') return 'Bearer valid-token';
        return undefined;
      });
      // Mock auth validation
      mockFetch
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({ id: '11111111-1111-4111-8111-111111111111' }),
        })
        // Mock membership check
        .mockResolvedValueOnce({
          ok: true,
          json: async () => [{ game_mode: 'pvp', user_id: '11111111-1111-4111-8111-111111111111' }],
        })
        // Mock fetch all members
        .mockResolvedValueOnce({
          ok: true,
          json: async () => [{ user_id: '11111111-1111-4111-8111-111111111111' }],
        })
        // Mock profiles fetch
        .mockResolvedValueOnce({
          ok: true,
          json: async () => [],
        })
        .mockResolvedValueOnce({
          ok: true,
          json: async () => [],
        })
        .mockResolvedValueOnce({
          ok: true,
          json: async () => [],
        });
      const { default: handler } = await import('@/server/api/team/members');
      const result = await handler(mockEvent as H3Event);
      expect(result.members).toEqual(['11111111-1111-4111-8111-111111111111']);
    });
    it('should reject requests without auth token or context', async () => {
      mockEvent.context = { ...BASE_SITE_CONTEXT };
      mockGetQuery.mockReturnValue({ teamId: VALID_TEAM_ID });
      mockGetRequestHeader.mockReturnValue(undefined); // No auth header
      const { default: handler } = await import('@/server/api/team/members');
      await expect(handler(mockEvent as H3Event)).rejects.toThrow('Missing auth token');
    });
    it('should reject requests with invalid auth token format', async () => {
      mockEvent.context = { ...BASE_SITE_CONTEXT };
      mockGetQuery.mockReturnValue({ teamId: VALID_TEAM_ID });
      mockGetRequestHeader.mockImplementation((_, header: string) => {
        if (header === 'authorization') return 'InvalidFormat token123';
        return undefined;
      });
      const { default: handler } = await import('@/server/api/team/members');
      await expect(handler(mockEvent as H3Event)).rejects.toThrow('Missing auth token');
    });
    it('should reject requests when token validation fails', async () => {
      mockEvent.context = { ...BASE_SITE_CONTEXT };
      mockGetQuery.mockReturnValue({ teamId: VALID_TEAM_ID });
      mockGetRequestHeader.mockImplementation((_, header: string) => {
        if (header === 'authorization') return 'Bearer invalid-token';
        return undefined;
      });
      // Mock auth validation failure
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 401,
      });
      const { default: handler } = await import('@/server/api/team/members');
      await expect(handler(mockEvent as H3Event)).rejects.toThrow('Invalid token');
    });
  });
  describe('Request step branches', () => {
    const SECOND_USER_ID = '22222222-2222-4222-8222-222222222222';
    const summaryCalls = () =>
      mockFetch.mock.calls.filter((call) => String(call[0]).includes('team_member_mode_summary'));
    const withServerEnvironment = async (run: () => Promise<void>) => {
      const originalNodeEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'development';
      vi.resetModules();
      stubEdgeCache();
      try {
        await run();
      } finally {
        if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
        else process.env.NODE_ENV = originalNodeEnv;
        vi.unstubAllGlobals();
        vi.resetModules();
      }
    };
    it('rejects a membership with an unknown game mode', async () => {
      mockGetQuery.mockReturnValue({ teamId: VALID_TEAM_ID });
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => [{ game_mode: 'arena', user_id: VALID_USER_ID }],
      });
      const { default: handler } = await import('@/server/api/team/members');
      await expect(handler(mockEvent as H3Event)).rejects.toMatchObject({
        statusCode: 500,
        statusMessage: 'Team has an invalid game mode',
      });
    });
    it('returns no profiles without loading summaries when no member id is valid', async () => {
      mockGetQuery.mockReturnValue({ teamId: VALID_TEAM_ID });
      mockFetch.mockResolvedValueOnce(membershipResponse('pvp')).mockResolvedValueOnce({
        ok: true,
        json: async () => [{ user_id: 'not-a-uuid' }],
      });
      const { default: handler } = await import('@/server/api/team/members');
      await expect(handler(mockEvent as H3Event)).resolves.toEqual({ members: [], profiles: {} });
      expect(summaryCalls()).toHaveLength(0);
    });
    it('skips members whose individual summary cannot be loaded', async () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        mockGetQuery.mockReturnValue({ teamId: VALID_TEAM_ID });
        mockFetch
          .mockResolvedValueOnce(membershipResponse('pvp'))
          .mockResolvedValueOnce({
            ok: true,
            json: async () => [
              { user_id: VALID_USER_ID },
              { user_id: SECOND_USER_ID },
              { user_id: VALID_USER_ID },
            ],
          })
          .mockResolvedValueOnce({ ok: false, status: 502, text: async () => 'Bad gateway' })
          .mockResolvedValueOnce({ ok: true, json: async () => [] })
          .mockResolvedValueOnce({ ok: false, status: 500 })
          .mockResolvedValueOnce({
            ok: true,
            json: async () => [{ user_id: SECOND_USER_ID, display_name: 'Second', level: 4 }],
          });
        const { default: handler } = await import('@/server/api/team/members');
        const result = await handler(mockEvent as H3Event);
        expect(result.members).toEqual([VALID_USER_ID, SECOND_USER_ID]);
        expect(result.profiles).toEqual({
          [SECOND_USER_ID]: {
            displayName: 'Second',
            gameEdition: 1,
            gameMode: 'pvp',
            level: 4,
            tasksCompleted: null,
          },
        });
        expect(summaryCalls().map((call) => String(call[0]))).toEqual([
          expect.stringContaining('user_id=in.%28%2211111111-1111-4111-8111-111111111111%22%2C'),
          expect.stringContaining(`user_id=eq.${VALID_USER_ID}`),
          expect.stringContaining(`user_id=eq.${SECOND_USER_ID}`),
        ]);
      } finally {
        errorSpy.mockRestore();
      }
    });
    it('keeps profiles with the default edition when edition metadata throws', async () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      try {
        mockGetQuery.mockReturnValue({ teamId: VALID_TEAM_ID });
        mockFetch
          .mockResolvedValueOnce(membershipResponse('pvp'))
          .mockResolvedValueOnce(memberIdsResponse())
          .mockResolvedValueOnce({
            ok: true,
            json: async () => [{ user_id: VALID_USER_ID, display_name: 'Player', level: 3 }],
          })
          .mockRejectedValueOnce(new Error('Edition lookup exploded'));
        const { default: handler } = await import('@/server/api/team/members');
        const result = await handler(mockEvent as H3Event);
        expect(result.profiles[VALID_USER_ID]).toMatchObject({ gameEdition: 1, level: 3 });
        expect(warnSpy).toHaveBeenCalledWith(
          '[TeamMembers]',
          'Team edition metadata fetch failed',
          {
            error: 'Edition lookup exploded',
            teamId: VALID_TEAM_ID,
          }
        );
      } finally {
        warnSpy.mockRestore();
      }
    });
    it('reloads profiles instead of serving the cache when refresh is requested', async () => {
      await withServerEnvironment(async () => {
        mockFetch.mockImplementation(async (url: string | URL) => {
          const target = String(url);
          if (target.includes('team_memberships?')) return membershipResponse('pvp');
          if (target.includes('team_member_mode_summary?')) return emptySummaryResponse();
          if (target.includes('user_progress?')) return editionResponse(2);
          throw new Error(`Unexpected test request: ${target}`);
        });
        const { default: handler } = await import('@/server/api/team/members');
        mockGetQuery.mockReturnValue({ teamId: VALID_TEAM_ID });
        await handler(mockEvent as H3Event);
        await handler(mockEvent as H3Event);
        expect(summaryCalls()).toHaveLength(1);
        mockGetQuery.mockReturnValue({ teamId: VALID_TEAM_ID, refresh: '1' });
        await handler(mockEvent as H3Event);
        expect(summaryCalls()).toHaveLength(2);
      });
    });
    it('rate limits repeated requests from one client before authentication', async () => {
      const config = runtimeConfig as typeof runtimeConfig & {
        teamMembersRateLimitPerMinute?: number;
      };
      config.teamMembersRateLimitPerMinute = 1;
      try {
        await withServerEnvironment(async () => {
          mockFetch.mockImplementation(async (url: string | URL) => {
            const target = String(url);
            if (target.includes('team_memberships?')) return membershipResponse('pvp');
            if (target.includes('team_member_mode_summary?')) return emptySummaryResponse();
            if (target.includes('user_progress?')) return editionResponse(2);
            throw new Error(`Unexpected test request: ${target}`);
          });
          mockGetQuery.mockReturnValue({ teamId: VALID_TEAM_ID });
          const { default: handler } = await import('@/server/api/team/members');
          await handler(mockEvent as H3Event);
          await expect(handler(mockEvent as H3Event)).rejects.toMatchObject({
            statusCode: 429,
            statusMessage: 'Too many requests',
          });
        });
      } finally {
        delete config.teamMembersRateLimitPerMinute;
      }
    });
  });
});
