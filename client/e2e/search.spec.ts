import { test, expect, Page } from '@playwright/test';
import { preparePage } from './helpers/auth';
import { loginAs } from './helpers/users';

async function openSearch(page: Page) {
  await page.locator('.search-fake-input').first().click();
  const input = page.getByPlaceholder('Search for lines, crags, users...');
  await expect(input).toBeVisible();
  return input;
}

function results(page: Page) {
  return page.locator('lc-search-dialog lc-searchable');
}

test.describe('Search', () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test('finds a line and opens it', async ({ page }) => {
    await preparePage(page);
    await page.goto('/news');
    const input = await openSearch(page);
    const searched = page.waitForResponse((response) =>
      response.url().includes('/api/search/'),
    );
    await input.fill('Vessel');
    expect((await searched).status()).toBe(200);
    const hit = results(page).filter({ hasText: 'The Vessel' }).first();
    await expect(hit).toBeVisible();
    await expect(hit).toContainText('Shark Attack');
    await hit.locator('.search-result').click();
    await expect(page).toHaveURL(
      /\/topo\/brione\/pampelmousse\/shark-attack\/the-vessel/,
    );
    await expect(page.locator('lc-search-dialog')).toHaveCount(0);
  });

  test('finds crags and users; visitors get no recent searches', async ({
    page,
  }) => {
    await preparePage(page);
    await page.goto('/news');
    const input = await openSearch(page);

    await input.fill('Chironico');
    await expect(
      results(page).filter({ hasText: 'Chironico' }).first(),
    ).toContainText('Crag');

    await input.fill('moderator');
    await expect(
      results(page).filter({ hasText: 'moderator moderator' }).first(),
    ).toContainText('User');

    // Visitors have no search history, so an empty query lists nothing.
    await input.fill('');
    await expect(page.locator('.search-recent-heading')).toHaveCount(0);
    await expect(results(page)).toHaveCount(0);
  });

  test('logged-in users see their recent searches', async ({ page }) => {
    await loginAs(page, 'e2eMember');
    await page.goto('/news');
    let input = await openSearch(page);
    await input.fill('Super-Spreader');
    const recorded = page.waitForResponse(
      (response) =>
        response.url().includes('/recent-searches') &&
        response.request().method() === 'POST',
    );
    await results(page)
      .filter({ hasText: 'Super-Spreader' })
      .first()
      .locator('.search-result')
      .click();
    expect((await recorded).ok()).toBeTruthy();
    await expect(page).toHaveURL(/super-spreader/);

    input = await openSearch(page);
    await expect(input).toHaveValue('');
    await expect(page.locator('.search-recent-heading')).toHaveText('Recent');
    await expect(
      results(page).filter({ hasText: 'Super-Spreader' }).first(),
    ).toBeVisible();
  });
});
