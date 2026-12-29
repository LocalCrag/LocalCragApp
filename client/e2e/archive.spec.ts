import { test, expect, Page } from '@playwright/test';
import { preparePage } from './helpers/auth';
import { loginAs } from './helpers/users';

const areaPath = '/topo/brione/pampelmousse/shark-attack';
/** Switches gym mode through the API with the admin session's CSRF token. */
async function setGymMode(
  page: Page,
  apiBase: string,
  gymMode: boolean,
): Promise<void> {
  const csrf = (await page.context().cookies()).find(
    (cookie) => cookie.name === 'lc_csrf',
  )?.value;
  expect(csrf).toBeTruthy();
  const response = await page.request.patch(`${apiBase}/instance-settings`, {
    data: { gymMode },
    headers: { 'X-CSRF-Token': csrf! },
  });
  expect(response.status()).toBe(200);
}

/**
 * Creates a line and returns its slug plus the API base URL. The API host
 * differs between the local runner (5001) and CI (5000).
 */
async function createLine(
  page: Page,
  name: string,
): Promise<{ slug: string; apiBase: string }> {
  await page.goto(`${areaPath}/create-line`);
  const created = page.waitForResponse(
    (response) =>
      /\/areas\/[^/]+\/lines/.test(response.url()) &&
      response.request().method() === 'POST',
  );
  await page.locator('[data-cy="line-form-name"]').fill(name);
  await page
    .locator('[data-cy="grade-dropdown"] [data-slot="select-trigger"]')
    .click();
  await page.locator('[data-cy="grade-dropdown-item"]').nth(25).click();
  await page.locator('[data-cy="submit"]').click();
  const response = await created;
  expect(response.status()).toBe(201);
  const url = response.url();
  return {
    slug: ((await response.json()) as { slug: string }).slug,
    apiBase: url.slice(0, url.indexOf('/api/') + '/api'.length),
  };
}

test.describe('Archiving (gym mode)', () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test('the archive button only exists in gym mode', async ({ page }) => {
    await loginAs(page, 'admin');
    await page.goto(`${areaPath}/the-vessel`);
    await expect(page.locator('h1')).toContainText('The Vessel');
    await expect(page.locator('[data-cy="archive-button"]')).toHaveCount(0);
  });

  test('a moderator archives a line and recovers it', async ({
    page,
    browser,
  }) => {
    const name = `Pw Archive Line ${Date.now()}`;
    await loginAs(page, 'admin');
    const { slug, apiBase } = await createLine(page, name);

    await setGymMode(page, apiBase, true);
    try {
      await page.goto(`${areaPath}/${slug}`);
      const button = page.locator('[data-cy="archive-button"]');
      await expect(button).toContainText('Archive');
      const archived = page.waitForResponse(
        (response) =>
          response.url().includes('/api/archive') &&
          response.request().method() === 'PUT',
      );
      await button.click();
      expect((await archived).ok()).toBeTruthy();
      await expect(button).toContainText('Recover');

      // The default line list hides archived lines.
      const visitor = await browser.newPage();
      await preparePage(visitor);
      await visitor.goto(`${areaPath}/lines`);
      await expect(
        visitor.locator('[data-cy="line-list-item"]').first(),
      ).toBeVisible();
      await expect(
        visitor.locator('[data-cy="line-list-item"]').filter({ hasText: name }),
      ).toHaveCount(0);
      await visitor.close();

      const recovered = page.waitForResponse(
        (response) =>
          response.url().includes('/api/archive') &&
          response.request().method() === 'PUT',
      );
      await button.click();
      expect((await recovered).ok()).toBeTruthy();
      await expect(button).toContainText('Archive');
    } finally {
      await setGymMode(page, apiBase, false);
    }

    await page.goto(`${areaPath}/${slug}/edit`);
    await page.locator('[data-cy="delete"]').click();
    await page.locator('[data-cy="confirm-accept"]').first().click();
  });
});
