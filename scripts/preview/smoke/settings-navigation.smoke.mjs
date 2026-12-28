import { expect, test } from '@playwright/test';
import { protectPreviewBrowser } from './access.mjs';
import { previewOrigin } from './readiness.mjs';
const origin = previewOrigin();
test.beforeEach(async ({ page, request }) => {
  await protectPreviewBrowser(page, request, origin);
});
async function navigate(page, path) {
  // Use the real SPA router so the route watcher and Nuxt hash scrolling both run.
  await page.evaluate(
    (to) => document.querySelector('#__nuxt').__vue_app__.config.globalProperties.$router.push(to),
    path
  );
}
async function expectActiveTabVisible(page, name, focused = false) {
  const tab = page.getByRole('tab', { name, exact: true });
  await expect(tab).toHaveAttribute('aria-selected', 'true');
  if (focused) await expect(tab).toBeFocused();
  const isVisible = () =>
    tab.evaluate((element) => {
      const rect = element.getBoundingClientRect();
      const list = element.closest('[role="tablist"]').getBoundingClientRect();
      const header = document.querySelector('header').getBoundingClientRect();
      const style = getComputedStyle(element);
      const ring = parseFloat(style.outlineWidth) + Math.max(0, parseFloat(style.outlineOffset));
      return [
        rect.top - ring >= header.bottom,
        rect.bottom + ring <= innerHeight,
        rect.left - ring >= list.left,
        rect.right + ring <= list.right,
        element.contains(
          document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)
        ),
      ].every(Boolean);
    });
  await expect.poll(isVisible).toBe(true);
  // Wait past smooth scrolling, then repeat the geometry assertion: an intermediate pass is insufficient.
  await page.waitForTimeout(600);
  expect(await isVisible(), 'full tab and focus ring remain visible after scrolling settles').toBe(
    true
  );
  const geometry = await tab.evaluate((element) => ({
    tab: element.getBoundingClientRect().toJSON(),
    headerBottom: document.querySelector('header').getBoundingClientRect().bottom,
    scrollY,
    focusVisible: element.matches(':focus-visible'),
  }));
  expect(geometry.tab.top).toBeGreaterThanOrEqual(geometry.headerBottom + 3);
  if (focused) expect(geometry.focusVisible).toBe(true);
  console.log(JSON.stringify({ viewport: page.viewportSize(), name, ...geometry }));
}
async function expectNestedTarget(page, hash, panel) {
  await expect(page.locator(panel)).toBeVisible();
  // Observe visibility and unchanged geometry across three animation frames. This is a bounded
  // settling check, not a guarantee against future layout changes; metadata is exercised below.
  await expect
    .poll(() =>
      page.locator(hash).evaluate(async (element) => {
        const samples = [];
        for (let frame = 0; frame < 3; frame++) {
          await new Promise((resolve) => requestAnimationFrame(resolve));
          const rect = element.getBoundingClientRect();
          const headerBottom = document.querySelector('header').getBoundingClientRect().bottom;
          samples.push({
            visible: rect.top >= headerBottom && rect.top < innerHeight,
            geometry: [scrollX, scrollY, rect.top, rect.bottom, headerBottom, innerHeight],
          });
        }
        return samples.every(
          (sample) =>
            sample.visible &&
            sample.geometry.every((value, index) => value === samples[0].geometry[index])
        );
      })
    )
    .toBe(true);
}
async function checkDrawerModes(page) {
  await page.getByRole('button', { name: 'Toggle Menu Drawer', exact: true }).press('Enter');
  const switcher = page.getByRole('button', { name: /Change game mode or faction$/ });
  const modes = page.getByRole('group', { name: 'Select game mode' });
  // The trusted suite on main also runs against previews with the new profile menu.
  await expect(modes.or(switcher)).toBeVisible();
  const hasMenu = await switcher.isVisible();
  if (hasMenu) await switcher.press('Enter');
  await expect(modes.getByRole('button', { name: 'PvP', exact: true })).toBeVisible();
  await expect(modes.getByRole('button', { name: 'PvE', exact: true })).toBeVisible();
  // Loading disables every mode, so wait for PvP before reading whether Seasonal is available.
  await expect(modes.getByRole('button', { name: 'PvP', exact: true })).toBeEnabled();
  // Between seasons the button can be hidden or shown disabled; both mean it is paused.
  const seasonalOffered = await modes
    .getByRole('button', { name: 'Seasonal', exact: true, disabled: false })
    .isVisible();
  if (hasMenu) {
    await page.keyboard.press('Escape');
    await expect(modes).toBeHidden();
  }
  const closeDrawer = page.getByRole('button', { name: 'Close menu', exact: true });
  await closeDrawer.press('Escape');
  await expect(closeDrawer).toBeHidden();
  await expect(modes).toBeHidden();
  return seasonalOffered;
}
for (const viewport of [
  { width: 400, height: 609 },
  { width: 333, height: 507 },
]) {
  test.describe(`${viewport.width}px settings navigation`, () => {
    test.use({ viewport });
    test('pointer and arrow activation preserve visible labels, focus, query and replace history', async ({
      page,
    }) => {
      await page.goto(`${origin}/settings?navigation-test=1043`);
      const progression = page.getByRole('tab', { name: 'Progression', exact: true });
      await progression.focus();
      const historyLength = await page.evaluate(() => history.length);
      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('ArrowRight');
      await expectActiveTabVisible(page, 'Preferences', true);
      await expect(page.locator('#preferences')).toBeVisible();
      await page.keyboard.press('ArrowLeft');
      await expectActiveTabVisible(page, 'Prestige', true);
      for (const name of [
        'Backup & Restore',
        'API',
        'Progression',
        'Preferences',
        'Backup & Restore',
      ]) {
        await page.keyboard.press('Control+Home');
        await page.getByRole('tab', { name, exact: true }).click();
        await expectActiveTabVisible(page, name);
      }
      expect(await page.evaluate(() => history.length)).toBe(historyLength);
      expect(new URL(page.url()).searchParams.get('navigation-test')).toBe('1043');
      await page.reload();
      await expectActiveTabVisible(page, 'Backup & Restore');
    });
    test('rapid switches from a scrolled panel settle on the latest visible tab', async ({
      page,
    }) => {
      await page.goto(`${origin}/settings#keybinds`);
      await expectNestedTarget(page, '#keybinds', '#preferences');
      await page.getByRole('tab', { name: 'Preferences', exact: true }).focus();
      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('ArrowLeft');
      await expectActiveTabVisible(page, 'Backup & Restore', true);
      await expect(page.locator('#backup-restore')).toBeVisible();
      await expect(page).toHaveURL(/#backup-restore$/);
    });
    test('Seasonal Prestige links reflect the tracking mode after navigation and reload', async ({
      page,
    }) => {
      await page.goto(`${origin}/settings#preferences`);
      await expect(page.locator('#preferences')).toBeVisible();
      const seasonalOffered = await checkDrawerModes(page);
      await page.evaluate(() => {
        document
          .querySelector('#__nuxt')
          .__vue_app__.config.globalProperties.$pinia._s.get('swapTarkov').currentGameMode =
          'seasonal';
      });
      await expect(page.getByRole('tab', { name: 'Prestige', exact: true })).toHaveCount(0);
      await navigate(page, '/settings?navigation-test=1043#prestige');
      await expect(page).toHaveURL(/navigation-test=1043#progression$/);
      await expectActiveTabVisible(page, 'Progression');
      // A full load restores the persisted mode. A paused Seasonal selection restores as PvP.
      await page.goto(`${origin}/settings#prestige`);
      await expect(page).toHaveURL(seasonalOffered ? /#progression$/ : /#prestige$/);
      const restoredTab = seasonalOffered ? 'Progression' : 'Prestige';
      await expectActiveTabVisible(page, restoredTab);
      await navigate(page, '/settings#settings-prestige');
      await expectActiveTabVisible(page, restoredTab);
      await expect(page.locator(seasonalOffered ? '#progression' : '#prestige')).toBeVisible();
    });
    test('initial and SPA deep links, legacy aliases, refresh and Back/Forward retain targets', async ({
      page,
    }) => {
      await page.goto(`${origin}/settings#skills`);
      await expectNestedTarget(page, '#skills', '#progression');
      await page.reload();
      await expectNestedTarget(page, '#skills', '#progression');
      await navigate(page, '/settings#keybinds');
      await expectNestedTarget(page, '#keybinds', '#preferences');
      await page.goBack();
      await expectNestedTarget(page, '#skills', '#progression');
      await page.goForward();
      await expectNestedTarget(page, '#keybinds', '#preferences');
      for (const [hash, name] of [
        ['#settings-preferences', 'Preferences'],
        ['#data-management', 'Imports'],
        ['#settings-backup-restore', 'Backup & Restore'],
        ['#api', 'API'],
      ]) {
        await navigate(page, `/settings${hash}`);
        await expectActiveTabVisible(page, name);
      }
      await navigate(page, '/settings#settings-skills');
      await expectNestedTarget(page, '#skills', '#progression');
      await expect(page).toHaveURL(/#settings-skills$/);
    });
  });
}
test('desktop retains panel scrolling and sticky navigation', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 761 });
  await page.goto(`${origin}/settings#progression`);
  await page.getByTestId('desktop-tab-preferences').click();
  await expect(page.locator('#preferences')).toBeVisible();
  await expect(page.getByTestId('desktop-tab-preferences')).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('html')).toHaveCSS('scroll-behavior', 'auto');
  await expect
    .poll(() =>
      page
        .locator('#preferences')
        .evaluate((element) => Math.abs(element.getBoundingClientRect().top - 96))
    )
    .toBeLessThanOrEqual(2);
  await navigate(page, '/settings#keybinds');
  await expectNestedTarget(page, '#keybinds', '#preferences');
  await expect(page.getByTestId('desktop-tab-preferences')).toBeVisible();
  await navigate(page, '/about');
  await expect(page.locator('html')).toHaveCSS('scroll-behavior', 'smooth');
});
test('nested Skills target stays visible when level metadata replaces its loading hint', async ({
  page,
}) => {
  await page.setViewportSize({ width: 333, height: 507 });
  await page.goto(`${origin}/settings#progression`);
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          document
            .querySelector('#__nuxt')
            ?.__vue_app__?.config.globalProperties.$pinia._s.get('metadata')?.playerLevels.length ??
          0
      )
    )
    .toBeGreaterThan(0);
  const levels = await page.evaluate(() => {
    const metadata = document
      .querySelector('#__nuxt')
      .__vue_app__.config.globalProperties.$pinia._s.get('metadata');
    const levels = JSON.parse(JSON.stringify(metadata.playerLevels));
    metadata.playerLevels = [];
    return levels;
  });
  await navigate(page, '/settings#skills');
  await expectNestedTarget(page, '#skills', '#progression');
  // The shorter ready hint must not move the target under the fixed header.
  await page.evaluate((levels) => {
    document
      .querySelector('#__nuxt')
      .__vue_app__.config.globalProperties.$pinia._s.get('metadata').playerLevels = levels;
  }, levels);
  await expectNestedTarget(page, '#skills', '#progression');
});
test('finding a nested setting keeps mobile navigation reachable and the draft intact', async ({
  page,
}) => {
  await page.setViewportSize({ width: 333, height: 507 });
  await page.goto(`${origin}/settings?from=finder`);
  const draft = page.locator('#settings-display-name-input-pvp');
  await draft.fill('Unsubmitted');
  const finder = page.getByRole('button', { name: 'Find a setting', exact: true });
  await finder.click();
  const dialog = page.getByRole('dialog');
  const search = dialog.getByRole('textbox', { name: 'Find a setting' });
  await expect(search).toBeFocused();
  await search.fill('map zoom');
  await expect(dialog.getByRole('option')).toHaveAttribute('data-highlighted', '');
  // Filtering can shrink the list out from under a stationary pointer.
  await search.hover();
  await page.mouse.move(1, 1);
  await expect(dialog.getByRole('option')).toHaveAttribute('data-highlighted', '');
  await search.press('Enter');
  await expect(page).toHaveURL(/\?from=finder#map-settings$/);
  await expect(page.locator('#map-settings')).toBeFocused();
  await expectNestedTarget(page, '#map-settings', '#preferences');
  await expect(finder).toBeInViewport({ ratio: 1 });
  await expectActiveTabVisible(page, 'Preferences');
  await finder.click();
  await search.fill('faction');
  await dialog.getByRole('option', { name: /Progression/ }).click();
  await expect(draft).toBeVisible();
  await expect(draft).toHaveValue('Unsubmitted');
});
