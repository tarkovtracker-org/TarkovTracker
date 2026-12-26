import { expect, test } from '@playwright/test';
import { protectPreviewBrowser } from './access.mjs';
const origin = new URL(process.env.PREVIEW_URL).origin;
test.beforeEach(async ({ page, request }) => {
  await protectPreviewBrowser(page, request, origin);
});
const readToolbarGeometry = (bar) => {
  const group = bar.querySelector('[role="group"][aria-label]');
  const actions = [...bar.children].find((el) => el !== group);
  if (!group || !actions) return null;
  const toRect = (el) => {
    const r = el.getBoundingClientRect();
    return {
      left: r.left,
      right: r.right,
      top: r.top,
      bottom: r.bottom,
      width: r.width,
      height: r.height,
      clipped: el.scrollWidth > el.clientWidth + 2,
    };
  };
  return {
    bar: toRect(bar),
    group: toRect(group),
    actions: toRect(actions),
    tabs: [...group.querySelectorAll('button')].map(toRect),
    buttons: [...bar.querySelectorAll('button')].map(toRect),
    docOverflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    barOverflowX: Math.max(0, bar.scrollWidth - bar.clientWidth),
  };
};
const boxesOverlap = (a, b) =>
  a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1;
const hasPairwiseOverlap = (rects) =>
  rects.some((a, i) => rects.slice(i + 1).some((b) => boxesOverlap(a, b)));
const isOutOfBounds = (box, bounds) =>
  box.width <= 0 || box.height <= 0 || box.left < bounds.left - 1 || box.right > bounds.right + 1;
const isStrandedWrap = (g, wrapped) =>
  wrapped && Math.round(Math.abs(g.actions.left - g.group.left)) > 2;
const violatesSingleRow = (g, wrapped, expectSingleRow) => {
  if (!expectSingleRow) return false;
  return wrapped || g.actions.left < g.group.right - 1;
};
// 16px padding plus the 1px border; a container query on the bar itself would silently shrink it.
const DESKTOP_INSET = 17;
const hasWrongInset = (g, width) =>
  width >= 640 && Math.round(g.group.left - g.bar.left) !== DESKTOP_INSET;
const toolbarProblems = (g, { width, expectSingleRow, expectSingleTabRow }) => {
  if (!g) return [`${width}px: status toolbar group or actions slot missing`];
  const wrapped = g.actions.top >= g.group.bottom - 2;
  const tabRows = new Set(g.tabs.map((box) => Math.round(box.top / 10))).size;
  const checks = [
    [g.docOverflowX > 0, `document overflow ${g.docOverflowX}px`],
    [g.barOverflowX > 1, `toolbar overflow ${g.barOverflowX}px`],
    [hasPairwiseOverlap(g.buttons), 'toolbar controls overlap'],
    [g.buttons.some((box) => isOutOfBounds(box, g.bar)), 'toolbar control outside bounds'],
    [g.buttons.some((box) => box.clipped), 'toolbar control text clipped'],
    [
      isStrandedWrap(g, wrapped),
      `wrapped actions stranded ${Math.round(Math.abs(g.actions.left - g.group.left))}px from left edge`,
    ],
    [hasWrongInset(g, width), `toolbar inset ${Math.round(g.group.left - g.bar.left)}px`],
    [expectSingleTabRow && tabRows > 1, `status tabs wrapped onto ${tabRows} rows`],
    [
      violatesSingleRow(g, wrapped, expectSingleRow),
      'wide desktop toolbar did not keep single row',
    ],
  ];
  return checks.filter(([failed]) => failed).map(([, reason]) => `${width}px: ${reason}`);
};
const PAGES = [
  {
    path: '/tasks',
    cases: [
      { width: 375, expectSingleRow: false, expectSingleTabRow: true },
      { width: 640, expectSingleRow: false, expectSingleTabRow: false },
      { width: 768, expectSingleRow: false, expectSingleTabRow: true },
      { width: 1024, expectSingleRow: false, expectSingleTabRow: true },
      { width: 1280, expectSingleRow: false, expectSingleTabRow: true },
      { width: 1440, expectSingleRow: true, expectSingleTabRow: true },
    ],
  },
  {
    path: '/needed-items',
    cases: [
      { width: 768, expectSingleRow: false, expectSingleTabRow: true },
      { width: 1024, expectSingleRow: false, expectSingleTabRow: true },
      { width: 1440, expectSingleRow: true, expectSingleTabRow: true },
    ],
  },
  {
    path: '/hideout',
    cases: [
      { width: 768, expectSingleRow: false, expectSingleTabRow: true },
      { width: 1024, expectSingleRow: false, expectSingleTabRow: true },
      { width: 1440, expectSingleRow: true, expectSingleTabRow: true },
    ],
  },
];
const statusToolbar = (page, path) =>
  path === '/hideout'
    ? page.getByTestId('hideout-view-switcher')
    : page.locator('main [role="group"][aria-label]').first().locator('..');
for (const { path, cases } of PAGES) {
  test(`${path} status toolbar wraps without stranding its actions`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(`${origin}${path}`);
    const bar = statusToolbar(page, path);
    await expect(bar).toBeVisible();
    // Counts load after the bar and change its width.
    await expect(bar.getByRole('group').first()).toContainText(/[1-9]/);
    for (const spec of cases) {
      await test.step(`${spec.width}px`, async () => {
        await page.setViewportSize({ width: spec.width, height: 900 });
        await expect
          .poll(async () => toolbarProblems(await bar.evaluate(readToolbarGeometry), spec), {
            message: `${path} at ${spec.width}px`,
            timeout: 5000,
          })
          .toEqual([]);
      });
    }
  });
}
