import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { APP_ORIGIN, SUPABASE_ORIGIN, assertLocalSupabase } from './targets.mjs';
assertLocalSupabase();
const local = (key) =>
  createClient(SUPABASE_ORIGIN, key, { auth: { persistSession: false, autoRefreshToken: false } });
const admin = local(process.env.SIGNED_IN_SERVICE_ROLE_KEY);
const hour = 3_600_000;
async function setWindow(endsAt) {
  const { error } = await admin.from('season_supporter_pass_windows').upsert({
    season: 2,
    starts_at: new Date(Date.now() - 48 * hour).toISOString(),
    ends_at: endsAt,
  });
  if (error) throw new Error(error.message);
}
async function shot(name, target) {
  const data = (await target.screenshot({ type: 'jpeg', quality: 70 })).toString('base64');
  const parts = data.match(/.{1,4000}/g);
  parts.forEach((part, i) => console.log(`SHOT|${name}|${i}|${part}`));
}
for (const [name, end] of [
  ['open', () => new Date(Date.now() + 100 * hour).toISOString()],
  ['closed', () => new Date(Date.now() - hour).toISOString()],
]) {
  test(`pass card while ${name}`, async ({ browser }) => {
    await setWindow(end());
    const credentials = { email: `${randomUUID()}@example.test`, password: randomUUID() };
    const { data, error } = await admin.auth.admin.createUser({ ...credentials, email_confirm: true });
    if (error) throw new Error(error.message);
    const login = await local(process.env.SUPABASE_ANON_KEY).auth.signInWithPassword(credentials);
    const context = await browser.newContext({
      locale: 'en-US',
      serviceWorkers: 'block',
      viewport: { width: 1280, height: 900 },
      storageState: {
        cookies: [],
        origins: [
          {
            origin: APP_ORIGIN,
            localStorage: [
              { name: 'sb-127-auth-token', value: JSON.stringify(login.data.session) },
            ],
          },
        ],
      },
    });
    const page = await context.newPage();
    await page.goto(`${APP_ORIGIN}/supporter`);
    const label = page.getByText('Sales closed', { exact: true });
    const buy = page.getByRole('button', { name: /^Get the pass/ });
    try {
      if (name === 'closed') {
        await expect(label).toBeVisible();
        await expect(buy).toHaveCount(0);
      } else {
        await expect(buy).toBeVisible();
        await expect(buy).toBeEnabled();
        await expect(label).toHaveCount(0);
      }
    } finally {
      const target = name === 'closed' ? label : buy;
      for (const width of [1280, 360]) {
        await page.setViewportSize({ width, height: 800 });
        if (await target.count()) await target.scrollIntoViewIfNeeded();
        await page.waitForTimeout(500);
        await shot(`${name}-${width}`, page);
      }
      await context.close();
      await admin.auth.admin.deleteUser(data.user.id);
    }
  });
}
