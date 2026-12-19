import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { APP_ORIGIN, SUPABASE_ORIGIN, assertLocalSupabase } from './targets.mjs';
assertLocalSupabase();
const TASK_ID = '61604635c725987e815b1a46';
const task = { id: TASK_ID, name: 'Synthetic quest', objectives: [], failConditions: [] };
const OBSERVED_AT = Date.parse('2026-02-21T10:14:24.222Z');
const localClient = (key) =>
  createClient(SUPABASE_ORIGIN, key, { auth: { persistSession: false, autoRefreshToken: false } });
function syntheticLog() {
  const notification = {
    type: 'new_message',
    eventId: 'synthetic-quest-completion',
    dialogId: '54cb57776803fa99248b456e',
    message: {
      _id: 'synthetic-message',
      uid: '54cb57776803fa99248b456e',
      type: 12,
      dt: OBSERVED_AT / 1000,
      text: 'Synthetic quest completed',
      templateId: `${TASK_ID} successMessageText 54cb57776803fa99248b456e 0`,
    },
  };
  return [
    '2026-02-21 10:14:18.000|Info|backend|---> Request HTTPS, id [1]: URL: https://gw-pvp-01.escapefromtarkov.com/client/quest/list, crc: .',
    '2026-02-21 10:14:24.222|Info|push-notifications|Got notification | ChatMessageReceived',
    JSON.stringify(notification, null, 2),
    '',
  ].join('\n');
}
test('confirms an EFT log import and persists the quest in signed-in PvP progress', async ({
  browser,
}) => {
  const email = `${randomUUID()}@example.test`;
  const password = randomUUID();
  const admin = localClient(process.env.SIGNED_IN_SERVICE_ROLE_KEY);
  const user = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (user.error) throw new Error(`Could not create disposable account: ${user.error.message}`);
  let context;
  try {
    const client = localClient(process.env.SUPABASE_ANON_KEY);
    const login = await client.auth.signInWithPassword({ email, password });
    if (login.error) throw new Error(`Disposable login failed: ${login.error.message}`);
    const host = new URL(SUPABASE_ORIGIN).hostname.split('.')[0];
    context = await browser.newContext({
      locale: 'en-US',
      serviceWorkers: 'block',
      storageState: {
        cookies: [],
        origins: [
          {
            origin: APP_ORIGIN,
            localStorage: [
              { name: `sb-${host}-auth-token`, value: JSON.stringify(login.data.session) },
            ],
          },
        ],
      },
    });
    const allowed = new Set([APP_ORIGIN, SUPABASE_ORIGIN]);
    await context.route('**/*', (route) =>
      allowed.has(new URL(route.request().url()).origin) ? route.continue() : route.abort()
    );
    await context.routeWebSocket('**/*', (socket) => {
      if (allowed.has(new URL(socket.url()).origin.replace(/^ws:/, 'http:')))
        socket.connectToServer();
      else void socket.close();
    });
    // The import preview requires the core task catalog first. The local dev stack has no
    // deployed KV, so fixture those two metadata responses, not the parser or cloud save.
    const isCoreCatalog = (url) =>
      url.origin === APP_ORIGIN && url.pathname === '/api/tarkov/tasks-core';
    await context.route(isCoreCatalog, (route) =>
      route.fulfill({ json: { data: { tasks: [task], maps: [], traders: [] } } })
    );
    await context.route(
      (url) =>
        url.origin === APP_ORIGIN &&
        url.pathname === '/api/tarkov/tasks-import' &&
        url.searchParams.get('gameMode') === 'regular',
      (route) =>
        route.fulfill({
          json: {
            data: {
              tasks: [task],
            },
            dataOverlay: { version: 'signed-in-fixture', sha256: '0'.repeat(64) },
            catalog: { lang: 'en', gameMode: 'regular' },
          },
        })
    );
    const storedCompletion = async () => {
      const { data, error } = await client
        .from('user_game_mode_progress')
        .select('progress_data')
        .eq('user_id', user.data.user.id)
        .eq('game_mode', 'pvp')
        .eq('season_number', 0)
        .maybeSingle();
      if (error) throw new Error(`Could not read disposable PvP progress: ${error.message}`);
      return data?.progress_data.taskCompletions?.[TASK_ID] ?? null;
    };
    const page = await context.newPage();
    const catalogReady = page.waitForResponse(
      (response) => isCoreCatalog(new URL(response.url())) && response.ok()
    );
    await page.goto(`${APP_ORIGIN}/settings#imports`);
    await (await catalogReady).finished();
    await expect(page.getByRole('button', { name: 'Account menu' })).toBeVisible();
    const card = page.locator('#eft-logs');
    const browse = card.getByRole('button', { name: 'choose .log / .zip files', exact: true });
    await expect(browse).toBeEnabled();
    expect(await storedCompletion()).toBeNull();
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), browse.click()]);
    await chooser.setFiles({
      name: 'output.log',
      mimeType: 'text/plain',
      buffer: Buffer.from(syntheticLog()),
    });
    const confirm = card.getByRole('button', { name: 'Confirm Import', exact: true });
    await expect(
      confirm.or(card.getByText('EFT Logs Import Failed', { exact: true }))
    ).toBeVisible();
    expect(await card.innerText()).not.toContain('EFT Logs Import Failed');
    await expect(confirm).toBeEnabled();
    expect(await storedCompletion()).toBeNull();
    await confirm.click();
    await expect.poll(storedCompletion).toMatchObject({ complete: true });
    await expect(confirm).toBeHidden();
  } finally {
    await context?.close();
    const { error } = await admin.auth.admin.deleteUser(user.data.user.id);
    if (error) throw new Error(`Disposable account cleanup failed: ${error.message}`);
  }
});
