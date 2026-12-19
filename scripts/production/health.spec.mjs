import { expect, test } from '@playwright/test';
for (const path of ['/', '/tasks']) {
  test(`guest startup: ${path}`, async ({ page, baseURL }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.name));
    const response = await page.goto(path, { waitUntil: 'load' });
    expect(response?.status()).toBe(200);
    await expect(page).toHaveURL(new URL(path, baseURL).href);
    const main = page.locator('main#main-content');
    await expect(main).toBeVisible({ timeout: 10_000 });
    await expect(main).toContainText(/\S/);
    expect(errors, 'Uncaught browser errors during guest startup').toEqual([]);
  });
}
