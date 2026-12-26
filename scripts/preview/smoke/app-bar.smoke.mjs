import { expect, test } from '@playwright/test';
import { protectPreviewBrowser } from './access.mjs';
import { previewOrigin } from './readiness.mjs';
const origin = previewOrigin();
test.beforeEach(async ({ page, request }) => {
  await protectPreviewBrowser(page, request, origin);
});
/** Visible app-bar controls that leave the header or cover each other. */
const barProblems = (header) => {
  const bounds = header.getBoundingClientRect();
  const rightEdge = Math.min(bounds.right, innerWidth);
  const controlName = (el) => el.getAttribute('aria-label') ?? el.textContent.trim();
  const isOutside = (box) => box.left < bounds.left - 1 || box.right > rightEdge + 1;
  const overlapsNext = (box, next) => Boolean(next) && box.right > next.box.left + 1;
  const boxes = [...header.querySelectorAll('a, button, input')]
    .filter((el) => el.checkVisibility({ visibilityProperty: true }))
    .map((el) => ({ name: controlName(el), box: el.getBoundingClientRect() }))
    .sort((a, b) => a.box.left - b.box.left);
  if (boxes.length === 0) return ['no visible app-bar controls'];
  return boxes.flatMap(({ name, box }, i) => {
    const next = boxes[i + 1];
    return [
      ...(isOutside(box) ? [`${name}: outside`] : []),
      ...(overlapsNext(box, next) ? [`${name}: overlaps ${next.name}`] : []),
    ];
  });
};
for (const locale of ['en-US', 'pl-PL']) {
  test.describe(locale, () => {
    test.use({ locale });
    test('signed-out app bar controls stay on screen', async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto(`${origin}/tasks`);
      const header = page.locator('header', { has: page.getByTestId('app-bar-discord') });
      await expect(header).toHaveCount(1);
      await expect(page.locator('html')).toHaveAttribute(
        'lang',
        new RegExp(`^${locale.slice(0, 2)}`)
      );
      const bar = await header.elementHandle();
      for (const width of [320, 640, 1024, 1280, 1440]) {
        await test.step(`${width}px`, async () => {
          await page.setViewportSize({ width, height: 800 });
          await expect(page.getByTestId('app-search-input')).toBeVisible();
          await expect
            .poll(() => bar.evaluate(barProblems), { message: `${width}px`, timeout: 5000 })
            .toEqual([]);
        });
      }
    });
  });
}
