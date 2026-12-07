import { timingSafeEqual } from 'node:crypto';
import {
  createError,
  defineEventHandler,
  getHeader,
  getRequestWebStream,
  setHeader,
  type H3Event,
} from 'h3';
import {
  adminSupabaseFetch,
  normalizeSupabaseUrl,
  readSupabaseServiceKey,
} from '@/server/utils/adminSupabase';
import { mapAvailableQuestIds } from '@/server/utils/mapQuestAvailability';
import { readNeutralCatalog } from '@/server/utils/serveCatalog';
import { API_GAME_MODES, GAME_MODE_VALUES, type GameMode } from '@/utils/constants';
import { sanitizeOwnedProgressData } from '@/utils/progressSanitizers';
import type {
  GameEdition,
  StoryChapter,
  TarkovPrestigeQueryResult,
  TarkovTaskRewardsQueryResult,
  TarkovTasksCoreQueryResult,
} from '@/types/tarkov';
const MAX_BODY_BYTES = 1024 * 1024;
const USER_ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const isGameMode = (value: unknown): value is GameMode =>
  typeof value === 'string' && GAME_MODE_VALUES.includes(value as GameMode);
const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const bytes = (value: string) => new TextEncoder().encode(value);
const bearerMatches = (header: string | undefined, secret: string) => {
  if (!header || !secret) return false;
  const actual = bytes(header);
  const expected = bytes('Bearer ' + secret);
  return actual.byteLength === expected.byteLength && timingSafeEqual(actual, expected);
};
const badRequest = () =>
  createError({ statusCode: 400, statusMessage: 'Invalid availability input' });
const unavailable = () =>
  createError({ statusCode: 503, statusMessage: 'Quest availability unavailable' });
function parseInput(raw: string) {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw badRequest();
  }
  if (!isObject(value)) throw badRequest();
  const { userId, mode, gameEdition, progress } = value;
  if (!isObject(progress)) throw badRequest();
  return {
    ...parseAccountScope(userId, mode, gameEdition),
    progress: sanitizeOwnedProgressData(progress),
  };
}
function parseAccountScope(userId: unknown, mode: unknown, gameEdition: unknown) {
  if (typeof userId !== 'string' || !USER_ID.test(userId) || !isGameMode(mode)) throw badRequest();
  if (typeof gameEdition !== 'number' || !Number.isSafeInteger(gameEdition)) throw badRequest();
  return { userId, mode, gameEdition };
}
async function readAvailabilityBody(event: H3Event): Promise<string> {
  const tooLarge = () =>
    createError({ statusCode: 413, statusMessage: 'Availability body too large' });
  if (Number(getHeader(event, 'content-length')) > MAX_BODY_BYTES) throw tooLarge();
  const reader = getRequestWebStream(event)?.getReader();
  if (!reader) throw badRequest();
  const decoder = new TextDecoder();
  let body = '';
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return body + decoder.decode();
      size += value.byteLength;
      if (size > MAX_BODY_BYTES) {
        await reader.cancel().catch(() => undefined);
        throw tooLarge();
      }
      body += decoder.decode(value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
}
export default defineEventHandler(async (event) => {
  setHeader(event, 'Cache-Control', 'private, no-store');
  const runtime = useRuntimeConfig(event);
  if (!bearerMatches(getHeader(event, 'authorization'), runtime.mapAvailabilityServiceToken))
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized' });
  const { userId, mode, gameEdition, progress } = parseInput(await readAvailabilityBody(event));
  const catalogMode = API_GAME_MODES[mode];
  const supabaseUrl = normalizeSupabaseUrl(runtime.supabaseUrl);
  const serviceKey = readSupabaseServiceKey(runtime);
  if (!supabaseUrl || !serviceKey) throw unavailable();
  const [core, rewards, editions, prestige, preferences] = await Promise.all([
    readNeutralCatalog<TarkovTasksCoreQueryResult>(event, 'tasks-core', catalogMode),
    readNeutralCatalog<TarkovTaskRewardsQueryResult>(event, 'tasks-rewards', catalogMode),
    readNeutralCatalog<{ editions: GameEdition[]; storyChapters?: StoryChapter[] }>(
      event,
      'editions',
      catalogMode
    ),
    readNeutralCatalog<TarkovPrestigeQueryResult>(event, 'prestige', catalogMode),
    adminSupabaseFetch<{ tasks_require_trader_levels: boolean }[]>(
      supabaseUrl,
      serviceKey,
      '/rest/v1/user_preferences?select=tasks_require_trader_levels&user_id=eq.' +
        userId +
        '&limit=1'
    ),
  ]);
  if (
    !core.release ||
    [rewards, editions, prestige].some(({ release }) => release !== core.release) ||
    !core.data?.tasks?.length ||
    !core.data.traders?.length ||
    !Array.isArray(rewards.data?.tasks) ||
    !Array.isArray(editions.data?.editions) ||
    !Array.isArray(prestige.data?.prestige) ||
    !preferences
  )
    throw unavailable();
  const rewardsById = new Map(rewards.data.tasks.map((task) => [task.id, task]));
  const tasks = core.data.tasks.map((task) => ({ ...task, ...rewardsById.get(task.id) }));
  return {
    activeTaskIds: mapAvailableQuestIds(
      progress,
      {
        tasks,
        traders: core.data.traders,
        editions: editions.data.editions,
        storyChapters: editions.data.storyChapters ?? [],
        prestige: prestige.data.prestige,
      },
      mode,
      gameEdition,
      preferences[0]?.tasks_require_trader_levels ?? true
    ),
  };
});
