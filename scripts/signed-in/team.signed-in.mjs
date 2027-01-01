import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import catalog from './factory.json' with { type: 'json' };
import { APP_ORIGIN, SUPABASE_ORIGIN, assertLocalSupabase } from './targets.mjs';
assertLocalSupabase();
test.skip(process.env.SIGNED_IN_TEAMS !== '1', 'Requires disposable team Edge Functions.');
const localClient = (key) =>
  createClient(SUPABASE_ORIGIN, key, { auth: { persistSession: false, autoRefreshToken: false } });
const localOrigins = new Set([APP_ORIGIN, SUPABASE_ORIGIN]);
async function trackRealtimeNetwork(context) {
  const sockets = new Set();
  let offline = false;
  await context.routeWebSocket('**/*', (socket) => {
    const url = new URL(socket.url());
    const origin = url.origin.replace(/^ws:/, 'http:');
    if (!localOrigins.has(origin)) return void socket.close();
    if (origin === SUPABASE_ORIGIN) {
      if (offline) return void socket.close();
      sockets.add(socket);
    }
    socket.connectToServer();
  });
  return async (nextOffline) => {
    offline = nextOffline;
    await context.setOffline(offline);
    if (!offline) return;
    // DevTools offline mode does not guarantee that an existing WebSocket is closed.
    await Promise.all([...sockets].map((socket) => socket.close({ code: 1001 })));
    sockets.clear();
  };
}
async function deleteTeamAccounts(admin, accountIds) {
  // Delete the member before the owner; owner deletion can also cascade the test team.
  for (const id of accountIds.reverse()) {
    const { error } = await admin.auth.admin.deleteUser(id);
    if (error) throw new Error('Disposable team account cleanup failed: ' + error.message);
  }
}
const testWithTeam = test.extend({
  identities: async ({ browser }, use) => {
    const admin = localClient(process.env.SIGNED_IN_SERVICE_ROLE_KEY);
    const accountIds = [];
    const contexts = [];
    async function openAccount() {
      const email = `${randomUUID()}@example.test`;
      const password = randomUUID();
      const { data, error } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
      });
      if (error) throw new Error(`Could not create disposable team account: ${error.message}`);
      accountIds.push(data.user.id);
      const client = localClient(process.env.SUPABASE_ANON_KEY);
      const { data: auth, error: loginError } = await client.auth.signInWithPassword({
        email,
        password,
      });
      if (loginError) throw new Error(`Disposable login failed: ${loginError.message}`);
      const host = new URL(SUPABASE_ORIGIN).hostname.split('.')[0];
      const context = await browser.newContext({
        locale: 'en-US',
        serviceWorkers: 'block',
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
      contexts.push(context);
      await context.route('**/*', (route) =>
        localOrigins.has(new URL(route.request().url()).origin) ? route.continue() : route.abort()
      );
      const setOffline = await trackRealtimeNetwork(context);
      const page = await context.newPage();
      return { page, id: data.user.id, client, setOffline };
    }
    try {
      const owner = await openAccount();
      const member = await openAccount();
      await use({ owner, member, admin });
    } finally {
      await Promise.all(contexts.map((context) => context.close()));
      await deleteTeamAccounts(admin, accountIds);
    }
  },
});
const members = (page, count) => page.getByRole('heading', { name: `Members (${count})` });
async function membership(account, teamId) {
  const { data, error } = await account.client
    .from('team_memberships')
    .select('team_id')
    .eq('user_id', account.id)
    .eq('team_id', teamId)
    .maybeSingle();
  if (error) throw new Error(`Could not read disposable team membership: ${error.message}`);
  return data?.team_id ?? null;
}
const levelBadge = (page, level) =>
  page.getByRole('img', { name: 'Level ' + level + ' badge', exact: true });
async function updateLevel(page, value) {
  const level = page.locator('#progression input[name="player-level"]');
  await level.fill(String(value));
  await level
    .locator('xpath=ancestor::form')
    .getByRole('button', { name: 'Apply', exact: true })
    .click();
}
async function storedLevel(account) {
  const { data, error } = await account.client
    .from('user_game_mode_progress')
    .select('progress_data')
    .eq('user_id', account.id)
    .eq('game_mode', 'pvp')
    .eq('season_number', 0)
    .maybeSingle();
  if (error) throw new Error('Could not read disposable PvP progress: ' + error.message);
  return data?.progress_data.level ?? null;
}
async function joinTeam({ owner, member }, mode = 'pvp') {
  await owner.page.goto('/team');
  if (mode === 'pve') {
    await owner.page.getByRole('button', { name: /^PvP,.*Change game mode or faction/ }).click();
    await owner.page.getByRole('button', { name: 'PvE', exact: true }).click();
    await expect(
      owner.page.getByRole('button', { name: /^PvE,.*Change game mode or faction/ })
    ).toBeVisible();
  }
  await owner.page.getByRole('button', { name: 'Create a new team' }).click();
  await expect(members(owner.page, 1)).toBeVisible();
  await owner.page.getByRole('button', { name: 'Show link' }).click();
  const inviteInput = owner.page.getByLabel('Team invite URL');
  await expect(inviteInput).toHaveValue(
    new RegExp('\\?team=.*&code=[a-zA-Z0-9]{12}&teamMode=' + mode + '$')
  );
  const invite = new URL(await inviteInput.inputValue());
  expect(invite.origin).toBe(APP_ORIGIN);
  expect(invite.pathname).toBe('/team');
  expect(invite.searchParams.get('teamMode')).toBe(mode);
  expect(invite.searchParams.get('code')).toMatch(/^[a-zA-Z0-9]{12}$/);
  const teamId = invite.searchParams.get('team');
  expect(teamId).toMatch(/^[\da-f-]{36}$/i);
  await expect.poll(() => membership(owner, teamId)).toBe(teamId);
  await member.page.goto(invite.href);
  await member.page
    .getByRole('button', {
      name: mode === 'pve' ? 'Switch to PvE and join' : 'Join the PvP team',
      exact: true,
    })
    .click();
  await expect.poll(() => membership(member, teamId)).toBe(teamId);
  // Keep the owner's page open to prove the membership update is visible without a refresh.
  await expect(members(owner.page, 2)).toBeVisible();
  return teamId;
}
testWithTeam('joins a PvE team from PvP without moving saved progress', async ({ identities }) => {
  const { member, owner } = identities;
  await member.page.goto('/settings#progression');
  await expect(member.page.locator('#progression input[name="player-level"]')).toHaveValue('1');
  await updateLevel(member.page, 17);
  await expect.poll(() => storedLevel(member)).toBe(17);
  await joinTeam(identities, 'pve');
  await expect(
    member.page.getByRole('button', { name: /^PvE,.*Change game mode or faction/ })
  ).toBeVisible();
  await expect(members(owner.page, 2)).toBeVisible();
  await expect.poll(() => storedLevel(member)).toBe(17);
  await member.page.goto('/settings#progression');
  await expect(member.page.locator('#progression input[name="player-level"]')).toHaveValue('1');
});
testWithTeam(
  'shows Factory teammate objectives and syncs popup completion without reloads',
  async ({ identities }) => {
    test.slow();
    await joinTeam(identities);
    await verifyFactory(identities);
  }
);
testWithTeam(
  'shows live and missed teammate updates without reloading before a teammate leaves',
  async ({ identities }) => {
    const { owner, member } = identities;
    const teamId = await joinTeam(identities);
    await member.page.goto('/settings#progression');
    await expect(member.page.getByRole('button', { name: 'Account menu' })).toBeVisible();
    await expect(member.page.locator('#progression input[name="player-level"]')).toHaveValue('1');
    await updateLevel(member.page, 12);
    await expect.poll(() => storedLevel(member)).toBe(12);
    await expect(levelBadge(owner.page, 12)).toBeVisible();
    await owner.setOffline(true);
    await updateLevel(member.page, 17);
    await expect.poll(() => storedLevel(member)).toBe(17);
    await expect(levelBadge(owner.page, 12)).toBeVisible();
    await expect(levelBadge(owner.page, 17)).toHaveCount(0);
    await owner.setOffline(false);
    await expect(levelBadge(owner.page, 17)).toBeVisible();
    await member.page.goto('/team');
    await member.page.getByTestId('open-team-danger-confirmation').click();
    await member.page.getByTestId('confirm-team-danger-action').click();
    await expect.poll(() => membership(member, teamId)).toBeNull();
    await expect(members(owner.page, 1)).toBeVisible();
  }
);
// Factory objective and task IDs match the local catalog fixture.
const objectives = ['669fb4a56e66d3d79183a5c9', '669fb647a5be751be095da27'];
const state = (page) =>
  page.evaluate(
    (ids) =>
      ids.map((id) =>
        [...window.factoryMaps].some((m) => {
          const l = m.get(id)?.layer;
          return l?._map?.hasLayer(l) && l.getElement()?.isConnected;
        })
      ),
    objectives
  );
const tasks = ['669fa399033a3ce9870338a8', '669fa39b91b0a8c9680fc467'];
async function resetFactoryCatalog(page) {
  await page.goto('about:blank');
  // Earlier routes can populate the catalog cache before fixture interception.
  const session = await page.context().newCDPSession(page);
  try {
    await session.send('Storage.clearDataForOrigin', {
      origin: APP_ORIGIN,
      storageTypes: 'indexeddb',
    });
  } finally {
    await session.detach();
  }
  await installFactoryCatalog(page);
}
function factoryProgress(previous, isOwner) {
  return {
    ...previous,
    level: isOwner ? 55 : 22,
    traders: {
      '5a7c2eca46aef81a7ca2145d': { level: 2 }, // Mechanic: Black Swan
      '54cb50c76803fa8b248b4571': { level: 2 }, // Prapor: Possessor
    },
    taskCompletions: isOwner
      ? Object.fromEntries(tasks.map((t) => [t, { complete: true, timestamp: Date.now() }]))
      : {},
  };
}
async function seedFactory(admin, account, owner) {
  const { page, id } = account;
  await resetFactoryCatalog(page);
  const table = admin.from('user_game_mode_progress');
  const { data, error } = await table
    .select('progress_data')
    .eq('user_id', id)
    .eq('game_mode', 'pvp')
    .eq('season_number', 0)
    .maybeSingle();
  if (error) throw error;
  const saved = await table.upsert(
    {
      user_id: id,
      game_mode: 'pvp',
      season_number: 0,
      progress_data: factoryProgress(data?.progress_data, account === owner),
    },
    { onConflict: 'user_id,game_mode,season_number' }
  );
  if (saved.error) throw saved.error;
}
async function installFactoryCatalog(page) {
  for (const [key, data] of Object.entries(catalog)) {
    await page.route(
      (url) => url.origin === APP_ORIGIN && url.pathname === '/api/tarkov/' + key,
      (r) => r.fulfill({ json: { data } })
    );
  }
}
async function openFactory(page) {
  await page.addInitScript((ids) => {
    window.factoryMaps = new Set();
    const set = Map.prototype.set;
    Map.prototype.set = function (key, value) {
      const result = set.call(this, key, value);
      if (ids.includes(key) && value?.showPopup) window.factoryMaps.add(this);
      return result;
    };
  }, objectives);
  await page.goto('/tasks/maps?map=55f2d3fd4bdc2d5f408b4567');
  const filter = page.locator('[data-testid="task-team-filter"]:visible').first();
  await filter.click({ timeout: 45000 });
  // A team's maps show everyone until someone is hidden.
  const members = page.locator('button[data-member]:visible');
  await expect(members.first()).toBeVisible();
  expect(await members.count()).toBeGreaterThan(1);
  for (const member of await members.all())
    await expect(member).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => state(page)).toEqual([true, true]);
  for (const t of tasks) await expect(page.locator(`[data-task-id="${t}"]`)).toBeVisible();
}
async function checkPopup(page, i, isOwner) {
  const id = objectives[i];
  await page.evaluate((id) => {
    const entry = [...window.factoryMaps]
      .map((m) => m.get(id))
      .find((e) => e?.layer.getElement()?.isConnected);
    entry.showPopup(true);
  }, id);
  const popup = page.locator('.map-objective-popup:visible').last();
  await expect(popup).toBeVisible({ timeout: 5000 });
  await expect(popup).toContainText(['Possessor', 'Black Swan'][i], { timeout: 3000 });
  const toggle = popup.getByTestId('objective-complete-toggle');
  if (isOwner) {
    await expect(toggle).toBeDisabled({ timeout: 3000 });
    return;
  }
  await expect(toggle).toBeEnabled();
  await toggle.click({ timeout: 5000 });
}
async function verifyFactory({ owner, member, admin }) {
  await seedFactory(admin, owner, owner);
  await seedFactory(admin, member, owner);
  for (const { page } of [owner, member]) {
    await openFactory(page);
    await page.evaluate(() => (window.liveCheck = true));
  }
  for (const i of objectives.keys()) {
    await checkPopup(owner.page, i, true);
    await checkPopup(member.page, i, false);
    for (const account of [member, owner]) {
      const expected = [false, i === 0];
      await expect.poll(() => state(account.page), { timeout: 12000 }).toEqual(expected);
      expect(await account.page.evaluate(() => window.liveCheck)).toBe(true);
    }
  }
}
// The browser's private file system hands out the same directory handle the folder picker would.
async function fakeScreenshotsFolder(page) {
  await page.addInitScript(() => {
    window.showDirectoryPicker = () => navigator.storage.getDirectory();
  });
}
const takeScreenshot = (page, name) =>
  page.evaluate(async (fileName) => {
    const folder = await navigator.storage.getDirectory();
    const file = await folder.getFileHandle(fileName, { create: true });
    const writable = await file.createWritable();
    await writable.write('invented');
    await writable.close();
  }, name);
async function openTeamPositions(page) {
  await installFactoryCatalog(page);
  await page.goto('/tasks/maps?map=55f2d3fd4bdc2d5f408b4567');
  const toggle = page.getByTestId('map-team-positions-toggle');
  await expect(toggle).toBeVisible({ timeout: 45_000 });
  await toggle.click();
}
const locked = (page) => page.getByTestId('map-team-positions-locked');
const teammateMarker = (page, id) =>
  page.locator(`[data-testid="map-team-position-marker"][data-member-id="${id}"]`);
async function shareScreenshots(page) {
  await page.getByRole('switch', { name: 'Share my position with this team' }).click();
  await expect(page.getByTestId('map-team-positions-own-color')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByTestId('map-raid-position-toggle').click();
  const choose = page.getByRole('button', { name: 'Choose screenshots folder' });
  await choose.scrollIntoViewIfNeeded();
  await expect(choose).toBeInViewport({ ratio: 0.9 });
  await choose.click();
  await expect(page.getByTestId('map-raid-position-status')).toBeVisible();
}
async function setSupport(admin, userId, status) {
  const { error } = await admin.from('supporters').upsert({
    user_id: userId,
    tier: 'scav',
    type: 'subscription',
    status,
    has_ever_supported: true,
    expires_at: new Date(Date.now() + (status === 'active' ? 1 : -1) * 86_400_000).toISOString(),
  });
  if (error) throw new Error(`Could not set disposable support: ${error.message}`);
}
testWithTeam(
  'shows a screenshot position to a teammate once either of them is a supporter',
  async ({ identities }) => {
    test.slow();
    const { owner, member, admin } = identities;
    await joinTeam(identities);
    await fakeScreenshotsFolder(owner.page);
    for (const { page } of [owner, member]) {
      await openTeamPositions(page);
      await expect(locked(page)).toBeVisible();
      await page.keyboard.press('Escape');
    }
    // The member pays, and the owner, who does not, is the one sharing.
    await setSupport(admin, member.id, 'active');
    for (const { page } of [owner, member]) {
      await page.getByTestId('map-team-positions-toggle').click();
      await expect(page.getByTestId('map-team-positions-list')).toBeVisible();
      await expect(locked(page)).toHaveCount(0);
    }
    await owner.page.setViewportSize({ width: 1280, height: 480 });
    await shareScreenshots(owner.page);
    await takeScreenshot(
      owner.page,
      '2026-01-02[03-04]_10.00, 1.00, 20.00_0.00000, 0.00000, 0.00000, 1.00000 (0).png'
    );
    await expect(teammateMarker(member.page, owner.id)).toHaveCount(1);
    // A player never sees themselves as a teammate.
    await expect(teammateMarker(owner.page, owner.id)).toHaveCount(0);
    await member.page.reload();
    await expect(teammateMarker(member.page, owner.id)).toHaveCount(1, { timeout: 45_000 });
    await setSupport(admin, member.id, 'expired');
    await member.page.reload();
    await expect(member.page.getByTestId('map-team-positions-toggle')).toBeVisible({
      timeout: 45_000,
    });
    await member.page.getByTestId('map-team-positions-toggle').click();
    await expect(locked(member.page)).toBeVisible();
    await expect(teammateMarker(member.page, owner.id)).toHaveCount(0);
  }
);
const shareSwitch = (page) =>
  page.getByRole('switch', { name: 'Share my position with this team' });
const panelNotice = (page) =>
  page.getByRole('status').filter({ hasText: 'someone joined or rejoined the team' });
/** Leaves and rejoins through the same Edge Functions the team page calls. */
async function rejoin({ member, admin }, teamId) {
  const { data: team, error } = await admin
    .from('teams')
    .select('join_code')
    .eq('id', teamId)
    .single();
  if (error) throw new Error(`Could not read the disposable join code: ${error.message}`);
  const left = await member.client.functions.invoke('team-leave', { body: { teamId } });
  if (left.error) throw new Error(`Disposable leave failed: ${left.error.message}`);
  await expect.poll(() => membership(member, teamId)).toBeNull();
  const joined = await member.client.functions.invoke('team-join', {
    body: { teamId, join_code: team.join_code },
  });
  if (joined.error) throw new Error(`Disposable rejoin failed: ${joined.error.message}`);
  await expect.poll(() => membership(member, teamId)).toBe(teamId);
}
/** Opts in from the switch. No folder yet: headless Chromium cannot reload a page holding one. */
async function optIn(page) {
  await shareSwitch(page).click();
  await expect(page.getByTestId('map-team-positions-own-color')).toBeVisible();
}
async function connectFolderAndCapture(page, minute) {
  await page.keyboard.press('Escape');
  await page.getByTestId('map-raid-position-toggle').click();
  await page.getByRole('button', { name: 'Choose screenshots folder' }).click();
  await expect(page.getByTestId('map-raid-position-status')).toBeVisible();
  await takeScreenshot(
    page,
    `2026-01-02[03-${minute}]_10.00, 1.00, 20.00_0.00000, 0.00000, 0.00000, 1.00000 (0).png`
  );
}
async function reopenPanel(page) {
  await page.reload();
  await page.getByTestId('map-team-positions-toggle').click({ timeout: 45_000 });
  await expect(shareSwitch(page)).toBeEnabled({ timeout: 45_000 });
}
testWithTeam(
  'asks for a new opt-in after a teammate leaves and rejoins unseen',
  async ({ identities }) => {
    test.slow();
    const { owner, member, admin } = identities;
    const teamId = await joinTeam(identities);
    await setSupport(admin, owner.id, 'active');
    await fakeScreenshotsFolder(owner.page);
    for (const { page } of [owner, member]) {
      await openTeamPositions(page);
      await optIn(page);
    }
    // Neither tab hears about the membership ending and starting again: both are offline, then
    // reload with only the saved choice.
    await Promise.all([owner.setOffline(true), member.setOffline(true)]);
    await rejoin(identities, teamId);
    await Promise.all([owner.setOffline(false), member.setOffline(false)]);
    await reopenPanel(member.page);
    await expect(shareSwitch(member.page)).not.toBeChecked();
    await reopenPanel(owner.page);
    await expect(panelNotice(owner.page)).toBeVisible();
    await expect(shareSwitch(owner.page)).not.toBeChecked();
    // A screenshot taken while paused reaches nobody.
    await connectFolderAndCapture(owner.page, '04');
    await expect(teammateMarker(member.page, owner.id)).toHaveCount(0);
    await owner.page.keyboard.press('Escape');
    await owner.page.getByTestId('map-team-positions-toggle').click();
    await optIn(owner.page);
    // Consent starts with the next screenshot.
    await expect(teammateMarker(member.page, owner.id)).toHaveCount(0);
    await takeScreenshot(
      owner.page,
      '2026-01-02[03-05]_11.00, 1.00, 20.00_0.00000, 0.00000, 0.00000, 1.00000 (0).png'
    );
    await expect(teammateMarker(member.page, owner.id)).toHaveCount(1);
  }
);
