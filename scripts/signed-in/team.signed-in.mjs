import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { APP_ORIGIN, SUPABASE_ORIGIN, assertLocalSupabase } from './targets.mjs';

assertLocalSupabase();
test.skip(process.env.SIGNED_IN_TEAMS !== '1', 'Requires disposable team Edge Functions.');

const localClient = (key) =>
  createClient(SUPABASE_ORIGIN, key, { auth: { persistSession: false, autoRefreshToken: false } });
const localOrigins = new Set([APP_ORIGIN, SUPABASE_ORIGIN]);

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
      await context.routeWebSocket('**/*', (socket) => {
        if (localOrigins.has(new URL(socket.url()).origin.replace(/^ws:/, 'http:')))
          socket.connectToServer();
        else void socket.close();
      });
      return { page: await context.newPage(), id: data.user.id, client };
    }
    try {
      const owner = await openAccount();
      const member = await openAccount();
      await use({ owner, member });
    } finally {
      await Promise.all(contexts.map((context) => context.close()));
      // Delete the member before the owner; owner deletion can also cascade the test team.
      for (const id of accountIds.reverse()) {
        const { error } = await admin.auth.admin.deleteUser(id);
        if (error) throw new Error(`Disposable team account cleanup failed: ${error.message}`);
      }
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

testWithTeam(
  'creates, joins, updates teammate progress, and leaves a team',
  async ({ identities }) => {
    const { owner, member } = identities;
    await owner.page.goto('/team');
    await owner.page.getByRole('button', { name: 'Create a new team' }).click();
    await expect(members(owner.page, 1)).toBeVisible();
    await owner.page.getByRole('button', { name: 'Show link' }).click();
    const inviteInput = owner.page.getByLabel('Team invite URL');
    await expect(inviteInput).toHaveValue(/\?team=.*&code=[a-zA-Z0-9]{12}$/);
    const invite = new URL(await inviteInput.inputValue());
    expect(invite.origin).toBe(APP_ORIGIN);
    expect(invite.pathname).toBe('/team');
    const teamId = invite.searchParams.get('team');
    expect(teamId).toMatch(/^[\da-f-]{36}$/i);
    await expect.poll(() => membership(owner, teamId)).toBe(teamId);

    await member.page.goto(invite.href);
    await member.page.getByRole('button', { name: 'Accept', exact: true }).click();
    await expect.poll(() => membership(member, teamId)).toBe(teamId);
    // Keep the owner's page open to prove the membership update is visible without a refresh.
    await expect(members(owner.page, 2)).toBeVisible();

    await member.page.goto('/settings#progression');
    const level = member.page.locator('#progression input[name="player-level"]');
    await level.fill('12');
    await level
      .locator('xpath=ancestor::form')
      .getByRole('button', { name: 'Apply', exact: true })
      .click();
    await expect(
      owner.page.getByRole('img', { name: 'Level 12 badge', exact: true })
    ).toBeVisible();

    await member.page.goto('/team');
    await member.page.getByTestId('open-team-danger-confirmation').click();
    await member.page.getByTestId('confirm-team-danger-action').click();
    await expect.poll(() => membership(member, teamId)).toBeNull();
    await expect(members(owner.page, 1)).toBeVisible();
  }
);
