import { test, expect, Page } from '@playwright/test';
import { preparePage } from './helpers/auth';
import { loginAs, pageForRole } from './helpers/users';

const areaPath = '/topo/brione/pampelmousse/shark-attack';

/** Fills the minimal line form as a non-moderator and returns the draft's slug. */
async function suggestLine(page: Page, name: string): Promise<string> {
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
  await page.locator('[data-cy="grade-dropdown-item"]').nth(20).click();
  await page.locator('[data-cy="submit"]').click();
  const response = await created;
  expect(response.status()).toBe(201);
  const body = (await response.json()) as {
    slug: string;
    publicationStatus: string;
  };
  expect(body.publicationStatus).toBe('draft');
  return body.slug;
}

async function reviewSuggestion(
  page: Page,
  slug: string,
  action: 'Publish' | 'Reject',
  message: string,
): Promise<void> {
  await page.goto('/suggestions');
  const row = page.locator(`[id="suggestion-line-${slug}"]`);
  await expect(row).toBeVisible();
  await row.getByRole('button', { name: action, exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('#suggestion-message').fill(message);
  const reviewed = page.waitForResponse(
    (response) =>
      response.url().includes(`/lines/${slug}/${action.toLowerCase()}`) &&
      response.request().method() === 'POST',
  );
  await dialog.getByRole('button', { name: 'Send' }).click();
  expect((await reviewed).ok()).toBeTruthy();
  await expect(row).toHaveCount(0);
}

async function expectLineInPublicList(
  page: Page,
  name: string,
  visible: boolean,
): Promise<void> {
  await page.goto(`${areaPath}/lines`);
  await expect(
    page.locator('[data-cy="line-list-item"]').first(),
  ).toBeVisible();
  await expect(
    page.locator('[data-cy="line-list-item"]').filter({ hasText: name }),
  ).toHaveCount(visible ? 1 : 0);
}

test.describe('Suggestions', () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test('members cannot open the suggestion review page', async ({ page }) => {
    await loginAs(page, 'e2eMember');
    await page.goto('/suggestions');
    await expect(page).not.toHaveURL(/\/suggestions/);
  });

  test('a member suggests a line, a moderator publishes it and the member is notified', async ({
    page,
    browser,
  }) => {
    const name = `Pw Suggested ${Date.now()}`;
    await loginAs(page, 'e2eMember');
    const slug = await suggestLine(page, name);

    // A draft stays hidden from visitors.
    const visitor = await browser.newPage();
    await preparePage(visitor);
    await expectLineInPublicList(visitor, name, false);

    const moderator = await pageForRole(browser, 'e2eModerator');
    await moderator.goto('/notifications');
    await expect(
      moderator
        .locator('.notifications-page-item')
        .filter({ hasText: 'A new line or topo image was suggested.' })
        .first(),
    ).toBeVisible();
    await reviewSuggestion(moderator, slug, 'Publish', 'Thanks, looks good!');

    await expectLineInPublicList(visitor, name, true);

    await page.goto('/notifications');
    await expect(
      page
        .locator('.notifications-page-item')
        .filter({ hasText: 'Your suggestion was published.' })
        .first(),
    ).toBeVisible();

    await visitor.close();
    await moderator.context().close();
  });

  test('a moderator rejects a suggested line and the member is notified', async ({
    page,
    browser,
  }) => {
    const name = `Pw Rejected ${Date.now()}`;
    await loginAs(page, 'e2eMember');
    const slug = await suggestLine(page, name);

    const moderator = await pageForRole(browser, 'e2eModerator');
    await reviewSuggestion(moderator, slug, 'Reject', 'Duplicate line.');
    await expectLineInPublicList(moderator, name, false);

    await page.goto('/notifications');
    await expect(
      page
        .locator('.notifications-page-item')
        .filter({ hasText: 'Your suggestion was rejected.' })
        .first(),
    ).toBeVisible();

    await moderator.context().close();
  });
});
