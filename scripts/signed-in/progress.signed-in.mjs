import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { APP_ORIGIN, SUPABASE_ORIGIN, assertLocalSupabase } from './targets.mjs';
assertLocalSupabase();
const createLocalClient = (key) =>
  createClient(SUPABASE_ORIGIN, key, { auth: { persistSession: false, autoRefreshToken: false } });
async function allowLocalTraffic(context) {
  const allowed = new Set([APP_ORIGIN, SUPABASE_ORIGIN]);
  await context.route('**/*', (route) =>
    allowed.has(new URL(route.request().url()).origin) ? route.continue() : route.abort()
  );
  await context.routeWebSocket('**/*', (socket) => {
    if (allowed.has(new URL(socket.url()).origin.replace(/^ws:/, 'http:')))
      socket.connectToServer();
    else void socket.close();
  });
}
const testWithAccount = test.extend({
  account: async ({ browser }, use) => {
    const email = `${randomUUID()}@example.test`;
    const password = randomUUID();
    const admin = createLocalClient(process.env.SIGNED_IN_SERVICE_ROLE_KEY);
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });
    if (error) throw new Error(`Could not create disposable account: ${error.message}`);
    const openBrowser = async () => {
      const client = createLocalClient(process.env.SUPABASE_ANON_KEY);
      const { data: auth, error: loginError } = await client.auth.signInWithPassword({
        email,
        password,
      });
      if (loginError) throw new Error(`Disposable login failed: ${loginError.message}`);
      const host = new URL(SUPABASE_ORIGIN).hostname.split('.')[0];
      const context = await browser.newContext({
        locale: 'en-US',
        serviceWorkers: 'block',
        // Let the real app hydrate a real SDK session, without an OAuth provider in CI.
        storageState: {
          cookies: [],
          origins: [
            {
              origin: APP_ORIGIN,
              localStorage: [
                { name: `sb-${host}-auth-token`, value: JSON.stringify(auth.session) },
              ],
            },
          ],
        },
      });
      await allowLocalTraffic(context);
      return { context, client };
    };
    try {
      await use({ id: data.user.id, openBrowser });
    } finally {
      const { error: deleteError } = await admin.auth.admin.deleteUser(data.user.id);
      if (deleteError) throw new Error(`Disposable account cleanup failed: ${deleteError.message}`);
    }
  },
});
const playerLevel = (page) => page.locator('#progression input[name="player-level"]');
async function openProgression(context, initialLevel) {
  const page = await context.newPage();
  await page.goto(`${APP_ORIGIN}/settings#progression`);
  await expect(page.getByRole('button', { name: 'Account menu' })).toBeVisible();
  // The account menu can render before the initial cloud merge and sync subscription.
  await expect(page.locator('[data-progress-ready="true"]')).toBeAttached();
  await expect(playerLevel(page)).toHaveValue(String(initialLevel));
  return page;
}
async function setLevel(page, level) {
  const input = playerLevel(page);
  await input.fill(String(level));
  await input
    .locator('xpath=ancestor::form')
    .getByRole('button', { name: 'Apply', exact: true })
    .click();
  await expect(page.getByText(new RegExp(`^Your .+ level is now ${level}\\.$`))).toBeVisible();
}
async function persistedLevel(client, owner) {
  const { data, error } = await client
    .from('user_game_mode_progress')
    .select('progress_data')
    .eq('user_id', owner)
    .eq('game_mode', 'pvp')
    .eq('season_number', 0)
    .maybeSingle();
  if (error) throw new Error(`Could not read persisted PvP progress: ${error.message}`);
  return data?.progress_data.level ?? null;
}
testWithAccount(
  'saves signed-in progress through reload and a fresh browser',
  async ({ account }) => {
    const first = await account.openBrowser();
    try {
      const page = await openProgression(first.context, 1);
      await setLevel(page, 12);
      await expect.poll(() => persistedLevel(first.client, account.id)).toBe(12);
      await page.reload();
      await expect(page.getByRole('button', { name: 'Account menu' })).toBeVisible();
      await expect(playerLevel(page)).toHaveValue('12');
    } finally {
      await first.context.close();
    }
    const second = await account.openBrowser();
    try {
      await openProgression(second.context, 12);
    } finally {
      await second.context.close();
    }
  }
);
testWithAccount(
  'keeps a signed-in edit offline and uploads it after reconnect',
  async ({ account }) => {
    const { context, client } = await account.openBrowser();
    try {
      const page = await openProgression(context, 1);
      await setLevel(page, 12);
      await expect.poll(() => persistedLevel(client, account.id)).toBe(12);
      await expect(
        page.locator('[data-testid=progress-save-status][data-status^=cloud_]')
      ).toHaveCount(0);
      await context.setOffline(true);
      await setLevel(page, 17);
      await page.getByTestId('progress-save-status').click();
      await expect(
        page.getByText('These changes are saved in this browser.', { exact: true })
      ).toBeVisible();
      expect(await persistedLevel(client, account.id)).toBe(12);
      await context.setOffline(false);
      await expect.poll(() => persistedLevel(client, account.id)).toBe(17);
      let phase = 'reload';
      try {
        await page.reload();
        phase = 'level';
        await expect(playerLevel(page)).toHaveValue('17');
      } catch (error) {
        if (process.env.CI === 'true') {
          await reportReloadFailure(page, phase);
        }
        throw error;
      }
    } finally {
      await context.close();
    }
  }
);
/** Hold the first account read so an edit deterministically lands during the initial cloud load. */
async function holdInitialCloudLoad(page) {
  const started = Promise.withResolvers();
  const release = Promise.withResolvers();
  await page.route(`${SUPABASE_ORIGIN}/rest/v1/user_progress?*`, async (route) => {
    started.resolve();
    await release.promise;
    await route.fallback();
  });
  return { started: started.promise, release: release.resolve };
}
async function editDuringInitialLoad(context) {
  const page = await context.newPage();
  const load = await holdInitialCloudLoad(page);
  try {
    await page.goto(`${APP_ORIGIN}/settings#progression`);
    await load.started;
    await expect(page.locator('[data-progress-ready="false"]')).toBeAttached();
    await setLevel(page, 12);
  } finally {
    load.release();
  }
  await expect(page.locator('[data-progress-ready="true"]')).toBeAttached();
  return page;
}
async function seedCloudLevel(account, level) {
  const { context, client } = await account.openBrowser();
  try {
    await setLevel(await openProgression(context, 1), level);
    await expect.poll(() => persistedLevel(client, account.id)).toBe(level);
  } finally {
    await context.close();
  }
}
async function expectEditDuringLoadUploaded(account) {
  const { context, client } = await account.openBrowser();
  try {
    const page = await editDuringInitialLoad(context);
    await expect.poll(() => persistedLevel(client, account.id)).toBe(12);
    await expect(playerLevel(page)).toHaveValue('12');
  } finally {
    await context.close();
  }
}
testWithAccount(
  'uploads an edit a new account makes during the initial cloud load',
  async ({ account }) => {
    await expectEditDuringLoadUploaded(account);
  }
);
testWithAccount(
  'uploads an edit an existing account makes during the initial cloud load',
  async ({ account }) => {
    await seedCloudLevel(account, 5);
    await expectEditDuringLoadUploaded(account);
  }
);
async function reportReloadFailure(page, phase) {
  // Keep CI output structural: no URL, page content, form values or error strings.
  const prefix = `[signed-in reconnect] phase=${phase}`;
  try {
    const state = await page.locator('html').evaluate(
      () => ({
        settings: location.pathname === '/settings',
        progressionHash: location.hash === '#progression',
        loaded: document.readyState === 'complete',
        online: navigator.onLine === true,
        tabs: !!document.querySelector('#settings-tabs'),
        progression: !!document.querySelector('#progression'),
        level: !!document.querySelector('input[name="player-level"]'),
        scopedLevel: !!document.querySelector('#progression input[name="player-level"]'),
      }),
      undefined,
      { timeout: 1000 }
    );
    process.stderr.write(`${prefix} ${JSON.stringify(state)}\n`);
  } catch {
    process.stderr.write(`${prefix} snapshot=unavailable closed=${page.isClosed()}\n`);
  }
}
async function exportProgressBackup(page) {
  const pendingDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export Progress Backup', exact: true }).click();
  const download = await pendingDownload;
  return {
    name: download.suggestedFilename(),
    mimeType: 'application/json',
    buffer: await readFile(await download.path()),
  };
}
testWithAccount(
  'confirms a PvP backup restore and reloads it from Supabase',
  async ({ account }) => {
    const { context, client } = await account.openBrowser();
    try {
      const page = await openProgression(context, 1);
      await setLevel(page, 12);
      await expect.poll(() => persistedLevel(client, account.id)).toBe(12);
      await page.goto(`${APP_ORIGIN}/settings#backup-restore`);
      const backup = await exportProgressBackup(page);
      expect(JSON.parse(backup.buffer.toString('utf8')).pvp.level).toBe(12);
      await page.goto(`${APP_ORIGIN}/settings#progression`);
      await setLevel(page, 17);
      await expect.poll(() => persistedLevel(client, account.id)).toBe(17);
      await page.goto(`${APP_ORIGIN}/settings#backup-restore`);
      const restore = page.locator('#backup-restore');
      await restore.locator('input[type="file"][accept=".json"]').setInputFiles(backup);
      await restore.getByRole('button', { name: 'PvP Only' }).click();
      expect(await persistedLevel(client, account.id)).toBe(17);
      await restore.getByRole('button', { name: 'Confirm Import', exact: true }).click();
      await expect(restore.getByText('Backup Imported', { exact: true })).toBeVisible();
      await expect.poll(() => persistedLevel(client, account.id)).toBe(12);
    } finally {
      await context.close();
    }
    const second = await account.openBrowser();
    try {
      await openProgression(second.context, 12);
    } finally {
      await second.context.close();
    }
  }
);
testWithAccount(
  'publishes and removes a profile appearance for an anonymous visitor',
  async ({ account, browser }) => {
    const { context, client } = await account.openBrowser();
    const guest = await browser.newContext({ locale: 'en-US', serviceWorkers: 'block' });
    await allowLocalTraffic(guest);
    try {
      const settings = await openProgression(context, 1);
      await setLevel(settings, 12);
      await expect.poll(() => persistedLevel(client, account.id)).toBe(12);
      const { error: prefsError } = await client
        .from('user_preferences')
        .upsert({ user_id: account.id, streamer_mode: false });
      expect(prefsError).toBeNull();
      const { error: visibilityError } = await client.rpc('set_game_mode_profile_visibility', {
        p_game_mode: 'pvp',
        p_season_number: 0,
        p_profile_public: true,
      });
      expect(visibilityError).toBeNull();
      const owner = await context.newPage();
      await owner.goto(`${APP_ORIGIN}/profile`);
      await owner.getByRole('button', { name: 'Customize', exact: true }).click();
      const bio = 'Disposable public appearance check';
      await owner.getByRole('textbox', { name: 'Operator Bio' }).fill(bio);
      const { data: original, error: readError } = await client
        .from('user_profile_appearance')
        .select('appearance')
        .eq('user_id', account.id)
        .maybeSingle();
      expect(readError).toBeNull();
      expect(original).toBeNull();
      await owner.getByRole('button', { name: 'Publish appearance', exact: true }).click();
      await expect(owner.getByText('A public appearance is saved.', { exact: true })).toBeVisible();
      const visitor = await guest.newPage();
      const publicUrl = `${APP_ORIGIN}/profile/${account.id}/pvp`;
      await visitor.goto(publicUrl);
      await expect(visitor.getByText(bio, { exact: true })).toBeVisible();
      await expect(visitor.getByRole('button', { name: 'Customize', exact: true })).toHaveCount(0);
      await owner.getByRole('button', { name: 'Remove public appearance', exact: true }).click();
      await expect(owner.getByText('A public appearance is saved.', { exact: true })).toHaveCount(
        0
      );
      const result = await guest.request.get(`${APP_ORIGIN}/api/profile/${account.id}/pvp`);
      expect(result.ok()).toBe(true);
      expect(await result.json()).not.toHaveProperty('appearance');
      await visitor.reload();
      await expect(visitor.getByRole('button', { name: 'Share', exact: true })).toBeVisible();
      await expect(visitor.getByText(bio, { exact: true })).toHaveCount(0);
      await expect(owner.getByRole('textbox', { name: 'Operator Bio' })).toHaveValue(bio);
    } finally {
      await Promise.all([context.close(), guest.close()]);
    }
  }
);
