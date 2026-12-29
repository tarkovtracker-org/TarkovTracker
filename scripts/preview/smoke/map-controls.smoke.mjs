import { expect, test } from '@playwright/test';
import { protectPreviewBrowser } from './access.mjs';
const origin = new URL(process.env.PREVIEW_URL).origin;
const floorNames = ['3rd Floor', '2nd Floor', 'Ground Level', 'Garage'];
test.beforeEach(async ({ page, request }) => {
  await protectPreviewBrowser(page, request, origin);
});
async function expectHitTarget(control) {
  await expect(control).toBeVisible();
  await expect
    .poll(
      () =>
        control.evaluate((element) => {
          // This is a hit test, not a scroll animation test. Re-center on every sample for late
          // layout shifts, but do not restart CSS smooth scrolling on each poll.
          element.scrollIntoView({ block: 'center', behavior: 'instant' });
          const rect = element.getBoundingClientRect();
          return (
            rect.left >= 0 &&
            rect.right <= innerWidth &&
            [0.1, 0.5, 0.9].every((fraction) =>
              element.contains(
                document.elementFromPoint(
                  rect.left + rect.width * fraction,
                  rect.top + rect.height / 2
                )
              )
            )
          );
        }),
      { message: (await control.getAttribute('aria-label')) || (await control.textContent()) }
    )
    .toBe(true);
}
// The rail layout puts Quests and Layers beside the map and hides the map from the bar under it.
// Older builds have a collapsible map header instead; one smoke copy covers both while they coexist.
async function hasRailLayout(page) {
  await expect(page.getByTestId('map-toolbar').first()).toBeVisible();
  return (await page.getByTestId('map-options-toggle').count()) > 0;
}
async function checkRaidTimes(clock) {
  await expectHitTarget(clock);
  const times = clock.getByText(/^\d{2}:\d{2}:\d{2}$/);
  await expect(times).toHaveCount(2);
  for (const time of await times.all()) await expect(time).toBeVisible();
}
async function checkMapHeader(page) {
  const title = page.getByTestId('map-panel-toggle');
  const chevron = page.getByTestId('map-collapse-toggle');
  const clock = page.getByTestId('map-raid-clock');
  await expectHitTarget(title);
  await expectHitTarget(chevron);
  await checkRaidTimes(clock);
  // Read both rectangles in one frame while the map is still loading and scrolling.
  const [titleBox, clockBox] = await title
    .or(clock)
    .evaluateAll((elements) => elements.map((element) => element.getBoundingClientRect().toJSON()));
  expect(areSeparate(titleBox, clockBox)).toBe(true);
  await title.click();
  await expect(chevron).toHaveAttribute('aria-expanded', 'false');
  await expectHitTarget(title);
  await title.click();
  await expect(chevron).toHaveAttribute('aria-expanded', 'true');
  await chevron.click();
  await expect(title).toHaveAttribute('aria-expanded', 'false');
  await chevron.click();
  await expect(title).toHaveAttribute('aria-expanded', 'true');
}
// Hiding the map must leave the raid times and the bar that brings it back.
async function checkMapBar(page) {
  const clock = page.getByTestId('map-raid-clock');
  const bar = page.getByTestId('map-resize-handle');
  const canvas = page.getByTestId('map-canvas').first();
  await checkRaidTimes(clock);
  await expectHitTarget(bar);
  await bar.press('Home');
  await expect(canvas).toBeHidden();
  await expect(bar).toHaveAttribute('aria-valuenow', '0');
  await checkRaidTimes(clock);
  await expectHitTarget(bar);
  await bar.press('ArrowDown');
  await expect(canvas).toBeVisible();
}
async function mapLayout(page) {
  // The rail layout names the map once, as the selected choice in the picker.
  if (await hasRailLayout(page))
    return {
      assertTitle: (name) =>
        expect(page.getByTestId('task-map-picker').locator('[aria-pressed="true"]')).toContainText(
          name
        ),
      check: checkMapBar,
    };
  return {
    assertTitle: (name) => expect(page.getByTestId('map-panel-toggle')).toHaveText(name),
    check: checkMapHeader,
  };
}
test('The map and both raid times stay reachable at phone and desktop widths', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${origin}/tasks/maps`);
  await dismissFirstUseHint(page);
  const layout = await mapLayout(page);
  for (const name of ['Ground Zero', 'Streets of Tarkov']) {
    if (name !== 'Ground Zero') await pickMap(page, name);
    await layout.assertTitle(name);
    for (const width of [390, 320, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      await layout.check(page);
    }
  }
});
test('Transit locations toggle independently in inline and fullscreen maps', async ({ page }) => {
  await page.goto(`${origin}/tasks/maps`);
  const inline = page
    .locator('[tabindex="0"]')
    .filter({ has: page.locator('.leaflet-container') })
    .first();
  await expect(inline.locator('.leaflet-image-layer')).toBeVisible();
  await dismissFirstUseHint(page);
  const assertTransits = async (surface) => {
    // Layer toggles live in the Layers panel.
    const layersToggle = surface.getByTestId('map-layers-toggle');
    if ((await layersToggle.getAttribute('aria-expanded')) !== 'true') await layersToggle.click();
    await expect(layersToggle).toHaveAttribute('aria-expanded', 'true');
    const panel = surface.getByTestId('map-layers-panel');
    const toggle = panel.locator('[data-layer="transit"]');
    const state = await layerStateAttribute(toggle);
    const markers = surface.locator('.transit-marker');
    await expect(toggle).toHaveAttribute(state, 'true');
    await expect(markers).not.toHaveCount(0);
    const count = await markers.count();
    const extracts = panel.locator('[data-layer="pmc"]');
    if ((await extracts.getAttribute(state)) !== 'true') await extracts.click();
    await expectHitTarget(toggle);
    await toggle.click();
    await expect(toggle).toHaveAttribute(state, 'false');
    await expect(markers).toHaveCount(0);
    await expect(extracts).toHaveAttribute(state, 'true');
    await toggle.focus();
    await page.keyboard.press('Enter');
    await expect(toggle).toHaveAttribute(state, 'true');
    await expect(markers).toHaveCount(count);
  };
  const inlineLayers = inline.getByTestId('map-layers-toggle');
  await expect(inlineLayers).toHaveAttribute('aria-expanded', 'true');
  await assertTransits(inline);
  await page.setViewportSize({ width: 390, height: 844 });
  // Without an explicit preference, desktop starts expanded and mobile starts collapsed.
  // setViewportSize can resolve before ResizeObserver applies that mobile default.
  await expect(inlineLayers).toHaveAttribute('aria-expanded', 'false');
  await assertTransits(inline);
  await inline.getByTestId('map-fullscreen-toggle').click();
  const fullscreen = page.getByTestId('map-fullscreen-overlay');
  await expect(fullscreen.locator('.leaflet-image-layer')).toBeVisible();
  await assertTransits(fullscreen);
  await fullscreen.getByTestId('map-fullscreen-exit').click();
  await pickMap(page, 'Customs');
  await expect(
    inline.locator('.transit-marker').filter({ hasText: 'Transit to Reserve' })
  ).toHaveCount(1);
  await expect(
    inline.locator('.transit-marker').filter({ hasText: 'Transit to Streets of Tarkov' })
  ).toHaveCount(0);
});
test('The scroll-zoom hint does not recur after reload', async ({ page }) => {
  await page.goto(`${origin}/tasks/maps`);
  const canvas = page.getByTestId('map-canvas').first();
  const hint = page.getByTestId('map-scroll-hint');
  const scroll = () =>
    canvas.evaluate((element) =>
      element.dispatchEvent(
        new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 100 })
      )
    );
  await expect(canvas.locator('.leaflet-image-layer')).toBeVisible();
  expect(await scroll()).toBe(true);
  await expect(hint).toContainText('Hold Shift');
  await page.reload();
  await expect(canvas.locator('.leaflet-image-layer')).toBeVisible();
  expect(await scroll()).toBe(true);
  await expect(hint).toHaveCount(0);
});
test('Map input preferences take effect immediately and survive reload', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`${origin}/tasks/maps`);
  const canvas = page.getByTestId('map-canvas').first();
  await expect(canvas.locator('.leaflet-image-layer')).toBeVisible();
  const wheel = (modifiers = {}) =>
    canvas.evaluate((element, keys) => {
      const rect = element.getBoundingClientRect();
      return !element.dispatchEvent(
        new WheelEvent('wheel', {
          bubbles: true,
          cancelable: true,
          deltaY: -100,
          clientX: rect.left + rect.width / 2,
          clientY: rect.top + rect.height / 2,
          ...keys,
        })
      );
    }, modifiers);
  const hint = page.getByTestId('map-scroll-hint');
  const openView = async () => {
    if (await hasRailLayout(page)) {
      await page.getByTestId('map-options-toggle').first().click();
      const panel = page.getByTestId('map-options-panel');
      return panel.getByRole('tab', { name: 'Settings' }).click();
    }
    const options = page.getByTestId('map-layers-toggle').first();
    if ((await options.getAttribute('aria-expanded')) !== 'true') await options.click();
    await page.getByTestId('map-layers-panel').getByRole('tab', { name: 'View' }).click();
  };
  await openView();
  const zoom = page.getByTestId('map-input-wheel_zoom');
  const floor = page.getByTestId('map-input-wheel_floor');
  const doubleClick = page.getByTestId('map-input-double-click');
  await zoom.selectOption('scroll');
  await floor.selectOption('off');
  await doubleClick.uncheck();
  expect(await wheel()).toBe(true);
  expect(await wheel({ ctrlKey: true })).toBe(false);
  await expect(hint).toHaveCount(0);
  await page.reload();
  await expect(canvas.locator('.leaflet-image-layer')).toBeVisible();
  await openView();
  await expect(zoom).toHaveValue('scroll');
  await expect(floor).toHaveValue('off');
  await expect(doubleClick).not.toBeChecked();
  expect(await wheel()).toBe(true);
});
function areSeparate(first, second) {
  return (
    first.x + first.width <= second.x ||
    second.x + second.width <= first.x ||
    first.y + first.height <= second.y ||
    second.y + second.height <= first.y
  );
}
// Builds word the button's accessible name and count differently; the visible map name stays.
const pickMap = (page, name) =>
  page.getByTestId('task-map-picker').getByText(name, { exact: true }).click();
const flip = (value) => (value === 'true' ? 'false' : 'true');
// Builds with the Map options card or the rail layout have no first-visit popup; older builds still need it dismissed.
async function dismissFirstUseHint(page) {
  await expect(page.getByTestId('map-toolbar').first()).toBeVisible();
  if (await page.getByTestId('map-options').count()) return;
  if (await hasRailLayout(page)) return;
  await page.getByTestId('map-hint-dismiss').click();
}
// Layer rows are checkboxes in the Map options panel and pressed buttons in older builds.
async function layerStateAttribute(row) {
  return (await row.getAttribute('role')) === 'checkbox' ? 'aria-checked' : 'aria-pressed';
}
async function checkPopover(page, control) {
  await expect(control).toHaveAttribute('data-state', 'open');
  await page.keyboard.press('Escape');
  await expect(control).toHaveAttribute('data-state', 'closed');
}
// The Layers and Map options disclosures toggle in place; restore it so later controls keep their layout.
async function checkDisclosure(control, expanded) {
  await expect(control).toHaveAttribute('aria-expanded', flip(expanded));
  await control.click();
  await expect(control).toHaveAttribute('aria-expanded', expanded);
}
async function checkToolbarControl(page, control) {
  await expectHitTarget(control);
  const pressed = await control.getAttribute('aria-pressed');
  const expanded = await control.getAttribute('aria-expanded');
  const isDisclosure = ['map-layers-toggle', 'map-options-toggle'].includes(
    await control.getAttribute('data-testid')
  );
  await control.click();
  if (pressed !== null) return expect(control).toHaveAttribute('aria-pressed', flip(pressed));
  if (isDisclosure) return checkDisclosure(control, expanded);
  return checkPopover(page, control);
}
async function checkLayerRow(row) {
  await expectHitTarget(row);
  const state = await layerStateAttribute(row);
  const pressed = await row.getAttribute(state);
  await row.click();
  await expect(row).toHaveAttribute(state, flip(pressed));
  await row.click();
  await expect(row).toHaveAttribute(state, pressed);
}
// Leave the disclosure as found so later viewports keep their original layout.
async function setLayersPanel(layersToggle, expanded) {
  if ((await layersToggle.getAttribute('aria-expanded')) !== expanded) await layersToggle.click();
  await expect(layersToggle).toHaveAttribute('aria-expanded', expanded);
}
// Layer rows inside the Layers panel must be reachable and flip, then restore their state.
async function checkLayerRows(surface) {
  const layersToggle = surface.getByTestId('map-layers-toggle');
  await expect(layersToggle).toBeVisible();
  const expanded = await layersToggle.getAttribute('aria-expanded');
  await setLayersPanel(layersToggle, 'true');
  const rows = surface.getByTestId('map-layers-panel').locator('[data-layer]');
  await expect(rows.first()).toBeVisible();
  for (const row of await rows.all()) await checkLayerRow(row);
  await setLayersPanel(layersToggle, expanded);
}
async function checkToolbar(page, toolbar) {
  for (const control of await toolbar.getByRole('button').all()) {
    await checkToolbarControl(page, control);
  }
}
async function checkFloors(page, surface) {
  const toolbar = surface.getByTestId('map-toolbar');
  for (const name of floorNames) {
    const floor = surface.getByRole('button', { name, exact: true });
    await expectHitTarget(floor);
    const floorBox = await floor.boundingBox();
    const toolbarBox = await toolbar.boundingBox();
    expect(areSeparate(floorBox, toolbarBox)).toBe(true);
    const layerState = () =>
      surface
        .locator('.leaflet-image-layer [data-layer]')
        .evaluateAll((layers) =>
          layers
            .map((layer) => `${layer.id}:${layer.style.display}:${layer.style.opacity}`)
            .join('|')
        );
    const previousLayers = await layerState();
    await floor.click();
    await expect(floor).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(layerState).not.toBe(previousLayers);
    // Keep the keyboard target distinct from this and the next pointer selection.
    const keyboardName = floorNames[(floorNames.indexOf(name) + 2) % floorNames.length];
    const keyboardFloor = surface.getByRole('button', { name: keyboardName, exact: true });
    await expect(keyboardFloor).toHaveAttribute('aria-pressed', 'false');
    const pointerSelectedLayers = await layerState();
    await keyboardFloor.focus();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Shift+Tab');
    await expect(keyboardFloor).toBeFocused();
    expect(await keyboardFloor.evaluate((element) => getComputedStyle(element).boxShadow)).not.toBe(
      'none'
    );
    await page.keyboard.press('Enter');
    await expect(keyboardFloor).toHaveAttribute('aria-pressed', 'true');
    await expect(floor).toHaveAttribute('aria-pressed', 'false');
    await expect.poll(layerState).not.toBe(pointerSelectedLayers);
  }
  await checkToolbar(page, toolbar);
}
test('Ground Zero floors and toolbar remain operable in normal and fullscreen maps', async ({
  page,
}) => {
  await page.goto(`${origin}/tasks/maps`);
  const inline = page
    .locator('[tabindex="0"]')
    .filter({ has: page.locator('.leaflet-container') })
    .first();
  await expect(inline.locator('.leaflet-image-layer')).toBeVisible();
  await dismissFirstUseHint(page);
  for (const [width, height] of [
    [320, 568],
    [333, 507],
    [390, 844],
    [400, 609],
    [1280, 761],
  ]) {
    await page.setViewportSize({ width, height });
    await checkFloors(page, inline);
    const fullscreenToggle = inline.getByTestId('map-fullscreen-toggle');
    await expectHitTarget(fullscreenToggle);
    await fullscreenToggle.click();
    const fullscreen = page.getByTestId('map-fullscreen-overlay');
    await expect(fullscreen.locator('.leaflet-image-layer')).toBeVisible();
    await checkFloors(page, fullscreen);
    await fullscreen.getByTestId('map-fullscreen-exit').click();
    await expect(fullscreen).toBeHidden();
  }
  await pickMap(page, 'Woods');
  await expect(inline.getByRole('button', { name: 'Garage', exact: true })).toHaveCount(0);
  await expect(inline.locator('.leaflet-image-layer')).toBeVisible();
  for (const [width, height] of [
    [333, 507],
    [400, 609],
    [1280, 761],
  ]) {
    await page.setViewportSize({ width, height });
    await checkToolbar(page, inline.getByTestId('map-toolbar'));
    await checkLayerRows(inline);
  }
});
