import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { APP_ORIGIN, SUPABASE_ORIGIN, assertLocalSupabase } from './targets.mjs';
assertLocalSupabase();
const MODE_TABLE = 'user_game_mode_progress';
const localClient = (key) =>
  createClient(SUPABASE_ORIGIN, key, { auth: { persistSession: false, autoRefreshToken: false } });
const admin = localClient(process.env.SIGNED_IN_SERVICE_ROLE_KEY);
const localOrigins = new Set([APP_ORIGIN, SUPABASE_ORIGIN]);
/** Closes live Realtime sockets and refuses new ones until `restore` runs. */
async function controlRealtime(context) {
  const sockets = new Set();
  let blocked = false;
  await context.route('**/*', (route) =>
    localOrigins.has(new URL(route.request().url()).origin) ? route.continue() : route.abort()
  );
  await context.routeWebSocket('**/*', (socket) => {
    const origin = new URL(socket.url()).origin.replace(/^ws:/, 'http:');
    if (!localOrigins.has(origin)) return void socket.close();
    if (origin === SUPABASE_ORIGIN) {
      if (blocked) return void socket.close();
      sockets.add({ socket, server: socket.connectToServer() });
      return;
    }
    socket.connectToServer();
  });
  return {
    drop: async () => {
      blocked = true;
      const open = [...sockets];
      sockets.clear();
      await Promise.all(open.flatMap(({ socket, server }) => [server.close(), socket.close()]));
    },
    restore: () => {
      blocked = false;
    },
  };
}
const testWithAccount = test.extend({
  account: async ({ browser }, use) => {
    const credentials = { email: `${randomUUID()}@example.test`, password: randomUUID() };
    const { data, error } = await admin.auth.admin.createUser({
      ...credentials,
      email_confirm: true,
    });
    if (error) throw new Error(`Could not create disposable account: ${error.message}`);
    try {
      const client = localClient(process.env.SUPABASE_ANON_KEY);
      const login = await client.auth.signInWithPassword(credentials);
      if (login.error) throw new Error(`Disposable login failed: ${login.error.message}`);
      const context = await browser.newContext({
        locale: 'en-US',
        serviceWorkers: 'block',
        storageState: signedInStorage(login.data.session),
      });
      await use({ id: data.user.id, client, context });
      await context.close();
    } finally {
      const { error: deleteError } = await admin.auth.admin.deleteUser(data.user.id);
      expect(deleteError, 'Disposable account cleanup failed').toBeNull();
    }
  },
});
const signedInStorage = (session) => ({
  cookies: [],
  origins: [
    {
      origin: APP_ORIGIN,
      localStorage: [
        {
          name: `sb-${new URL(SUPABASE_ORIGIN).hostname.split('.')[0]}-auth-token`,
          value: JSON.stringify(session),
        },
      ],
    },
  ],
});
async function readRows({ client, id }) {
  const { data, error } = await client
    .from(MODE_TABLE)
    .select('game_mode,progress_data,updated_at')
    .eq('user_id', id);
  if (error) throw new Error(`Could not read disposable progress: ${error.message}`);
  return Object.fromEntries(data.map((row) => [row.game_mode, row]));
}
const savedLevel = async (account, mode) =>
  (await readRows(account))[mode]?.progress_data.level ?? null;
/** Saves progress through the sync RPC, as another signed-in device does. */
async function saveElsewhere({ client }, modes) {
  const { error } = await client.rpc('sync_user_game_mode_progress', {
    p_current_game_mode: 'pvp',
    p_game_edition: 1,
    p_tarkov_uid: null,
    p_modes: modes,
  });
  if (error) throw new Error(`Could not save from the second device: ${error.message}`);
}
const playerLevel = (page) => page.locator('#progression input[name="player-level"]');
async function setLevel(page, level) {
  await playerLevel(page).fill(String(level));
  await playerLevel(page)
    .locator('xpath=ancestor::form')
    .getByRole('button', { name: 'Apply', exact: true })
    .click();
  await expect(page.getByText(new RegExp(`^Your .+ level is now ${level}\\.$`))).toBeVisible();
}
/** Only the reconnect snapshot reads modes with their row versions. */
const isSnapshotRead = (response) => {
  const url = new URL(response.url());
  return (
    url.pathname === `/rest/v1/${MODE_TABLE}` &&
    /\bseason_number,progress_data,updated_at\b/.test(url.searchParams.get('select') ?? '')
  );
};
/** Reconnects Realtime and returns what PostgREST answered to the read that follows. */
async function rejoin(page, realtime, whileDisconnected = async () => {}) {
  await realtime.drop();
  await whileDisconnected();
  const read = page.waitForResponse(isSnapshotRead, { timeout: 45_000 });
  realtime.restore();
  const response = await read;
  expect(response.status()).toBe(200);
  return {
    filters: new URL(response.url()).searchParams.getAll('or').length,
    modes: (await response.json()).map((row) => row.game_mode).sort(),
  };
}
testWithAccount(
  'a reconnect downloads only the modes that changed elsewhere',
  async ({ account }) => {
    const realtime = await controlRealtime(account.context);
    const page = await account.context.newPage();
    await page.goto(`${APP_ORIGIN}/settings#progression`);
    await expect(page.locator('[data-progress-ready="true"]')).toBeAttached();
    await setLevel(page, 12);
    await expect.poll(() => savedLevel(account, 'pvp')).toBe(12);
    const { pvp } = await readRows(account);
    // A live event is not proof of the committed row, so the first reconnect reads everything.
    expect(await rejoin(page, realtime)).toEqual({ filters: 0, modes: ['pvp'] });
    expect(await rejoin(page, realtime)).toEqual({ filters: 1, modes: [] });
    await expect(playerLevel(page)).toHaveValue('12');
    const changed = await rejoin(page, realtime, () =>
      saveElsewhere(account, { pvp: { ...pvp.progress_data, level: 17 } })
    );
    expect(changed).toEqual({ filters: 1, modes: ['pvp'] });
    await expect(playerLevel(page)).toHaveValue('17');
    const unsaved = await rejoin(page, realtime, async () => {
      await setLevel(page, 23);
      await saveElsewhere(account, { pve: { ...pvp.progress_data, level: 31 } });
    });
    expect(unsaved.modes).toContain('pve');
    await expect.poll(() => savedLevel(account, 'pvp')).toBe(23);
    expect(await savedLevel(account, 'pve')).toBe(31);
  }
);
testWithAccount('version filters omit only exact matches in every mode', async ({ account }) => {
  const season = await admin.rpc('get_active_season_number');
  expect(season.error).toBeNull();
  const rows = [
    ['pvp', 0],
    ['pve', 0],
    ['seasonal', season.data],
  ].map(([game_mode, season_number]) => ({
    user_id: account.id,
    game_mode,
    season_number,
    progress_data: { level: 5 },
  }));
  const { error } = await admin.from(MODE_TABLE).insert(rows);
  expect(error).toBeNull();
  const saved = await readRows(account);
  const version = (mode) => [mode, saved[mode].updated_at];
  // Same filter shape as `mergedVersionFilters` in app/stores/tarkov/realtimeListener.ts.
  const readWithout = async (...versions) => {
    const query = account.client.from(MODE_TABLE).select('game_mode').eq('user_id', account.id);
    for (const [mode, updatedAt] of versions)
      query.or(`game_mode.neq.${mode},updated_at.neq."${updatedAt}"`);
    const result = await query;
    expect(result.error).toBeNull();
    return result.data.map((row) => row.game_mode).sort();
  };
  expect(await readWithout()).toEqual(['pve', 'pvp', 'seasonal']);
  expect(await readWithout(version('pvp'))).toEqual(['pve', 'seasonal']);
  expect(await readWithout(version('pvp'), version('pve'), version('seasonal'))).toEqual([]);
  const nearby = saved.pvp.updated_at.replace(
    /(\d)(?=[+Z])/,
    (digit) => `${(Number(digit) + 1) % 10}`
  );
  expect(nearby).not.toBe(saved.pvp.updated_at);
  expect(await readWithout(['pvp', nearby], version('pve'), version('seasonal'))).toEqual(['pvp']);
});
