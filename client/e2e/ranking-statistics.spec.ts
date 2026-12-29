import { test, expect } from '@playwright/test';
import { preparePage } from './helpers/auth';
import { loginAs } from './helpers/users';

test.describe('Ranking and statistics pages', () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test('the ranking page renders for visitors', async ({ page }) => {
    await preparePage(page);
    const loaded = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname.endsWith('/api/ranking') &&
        response.request().method() === 'GET',
    );
    await page.goto('/ranking');
    await expect(page).toHaveURL(/\/topo\/ranking/);
    const response = await loaded;
    expect(response.status()).toBe(200);
    const rows = (await response.json()) as unknown[];
    await expect(page.locator('lc-ranking-list-skeleton')).toHaveCount(0);
    if (rows.length > 0) {
      await expect(page.locator('.ranking-table-row')).toHaveCount(rows.length);
      await expect(
        page.locator('.ranking-table-row a.username').first(),
      ).toBeVisible();
    } else {
      await expect(
        page.getByText('No rankings have been created so far.'),
      ).toBeVisible();
    }
  });

  test('crag and area statistics show the seeded lines', async ({ page }) => {
    await preparePage(page);
    for (const path of [
      '/topo/brione/statistics',
      '/topo/brione/pampelmousse/shark-attack/statistics',
    ]) {
      await page.goto(path);
      const lines = page.locator('.stat-card').filter({
        has: page.locator('.stat-label', { hasText: /^\s*Lines\s*$/ }),
      });
      await expect(lines).toBeVisible();
      const value = Number(
        (await lines.locator('.stat-value').textContent())?.trim(),
      );
      expect(value).toBeGreaterThanOrEqual(2);
      await expect(
        page.locator('lc-grade-distribution-bar-chart'),
      ).toBeVisible();
    }
  });

  test('only logged-in users see their progress in area statistics', async ({
    page,
  }) => {
    const path = '/topo/brione/pampelmousse/shark-attack/statistics';
    await preparePage(page);
    await page.goto(path);
    await expect(page.locator('.stat-card').first()).toBeVisible();
    await expect(page.getByText('Your progress')).toHaveCount(0);

    await loginAs(page, 'e2eMember');
    await page.goto(path);
    await expect(page.getByText('Your progress')).toBeVisible();
    await expect(page.locator('.completion-label')).toHaveText(
      /\d+ of \d+ lines/,
    );
  });
});
