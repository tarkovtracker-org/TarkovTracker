import { expect, test } from '@playwright/test';
import { protectPreviewBrowser } from './access.mjs';
const origin = new URL(process.env.PREVIEW_URL).origin;
test.beforeEach(async ({ page, request }) => {
  await protectPreviewBrowser(page, request, origin);
});
/** Titles whose text is cut off, and header controls that leave the card or cover the title. */
const headerProblems = (headers) => {
  const isCutSpan = (el) => el.clientWidth <= 0 || el.scrollWidth > el.clientWidth + 1;
  const isCutTitle = (link) => {
    const spans = [...link.querySelectorAll('span')].filter((el) => el.textContent.trim());
    return spans.length === 0 || spans.some(isCutSpan);
  };
  const boxesOverlap = (a, b) =>
    a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1;
  const isOutside = (box, bounds) =>
    box.width <= 0 || box.height <= 0 || box.left < bounds.left - 1 || box.right > bounds.right + 1;
  const isMisplacedControl = (control, link, card, title) => {
    if (control === link) return false;
    const box = control.getBoundingClientRect();
    return isOutside(box, card) || boxesOverlap(box, title);
  };
  const fitsViewport = (card) => card.left >= -1 && card.right <= window.innerWidth + 1;
  const checkHeader = (header) => {
    const cardEl = header.closest('[data-task-id]');
    const link = header.querySelector('a');
    if (!cardEl || !link) return ['task card header missing card or title link'];
    const card = cardEl.getBoundingClientRect();
    const title = link.getBoundingClientRect();
    const name = link.textContent.trim();
    const controls = [...header.querySelectorAll('a, button')];
    const problems = [
      [isCutTitle(link), 'title cut off'],
      [!fitsViewport(card), 'card outside viewport'],
      [header.scrollWidth > header.clientWidth + 1, 'header overflows horizontally'],
      [controls.some((el) => isMisplacedControl(el, link, card, title)), 'control misplaced'],
    ];
    return problems.filter(([failed]) => failed).map(([, reason]) => `${name}: ${reason}`);
  };
  return headers.flatMap(checkHeader);
};
// Live game data decides how many tasks a new player can start, so Available only needs one card (it
// has the Complete button) and All supplies the variety of titles.
const LISTS = [
  { status: 'available', minCards: 1 },
  { status: 'all', minCards: 4 },
];
for (const { status, minCards } of LISTS) {
  test(`${status} task card titles and controls stay fully visible and fit at 640/768/1024px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 640, height: 900 });
    await page.goto(`${origin}/tasks?status=${status}`);
    const headers = page.getByTestId('task-card-header');
    await expect(headers.first()).toBeVisible();
    await expect.poll(() => headers.count()).toBeGreaterThanOrEqual(minCards);
    for (const width of [640, 768, 1024]) {
      await test.step(`${width}px`, async () => {
        await page.setViewportSize({ width, height: 900 });
        await expect
          .poll(() => headers.evaluateAll(headerProblems), { message: `${width}px`, timeout: 5000 })
          .toEqual([]);
        await expect
          .poll(
            () =>
              page.evaluate(
                () => document.documentElement.scrollWidth - document.documentElement.clientWidth
              ),
            { message: `${width}px document horizontal overflow`, timeout: 5000 }
          )
          .toBe(0);
      });
    }
  });
}
