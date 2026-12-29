import { test, expect, Page } from '@playwright/test';
import { preparePage } from './helpers/auth';
import { loginAs, seededUsers } from './helpers/users';

const areaPath = '/topo/brione/pampelmousse/shark-attack';

/** Creates a published line through the form and returns its slug. */
async function createLine(page: Page, name: string): Promise<string> {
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
  return ((await response.json()) as { slug: string }).slug;
}

async function deleteLine(page: Page, slug: string): Promise<void> {
  await page.goto(`${areaPath}/${slug}/edit`);
  const deleted = page.waitForResponse(
    (response) =>
      response.url().includes(`/lines/${slug}`) &&
      response.request().method() === 'DELETE',
  );
  await page.locator('[data-cy="delete"]').click();
  await page.locator('[data-cy="confirm-accept"]').first().click();
  expect((await deleted).ok()).toBeTruthy();
}

test.describe('History and closures', () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test('a new line shows up in the change history', async ({ page }) => {
    const name = `Pw History Line ${Date.now()}`;
    await loginAs(page, 'admin');
    const slug = await createLine(page, name);

    // History is public; check it as a visitor.
    await page.context().clearCookies();
    await preparePage(page);
    await page.goto('/history');
    const row = page.locator('tbody tr').filter({ hasText: name }).first();
    await expect(row).toBeVisible();
    await expect(row).toContainText('New items');
    await expect(row).toContainText(seededUsers.admin.name);
    await expect(row).toContainText('Shark Attack');

    await loginAs(page, 'admin');
    await deleteLine(page, slug);
  });

  test('a moderator closes a line permanently and visitors see the reason', async ({
    page,
    browser,
  }) => {
    const name = `Pw Closed Line ${Date.now()}`;
    const reason = 'Landowner asked us to stay off';
    await loginAs(page, 'e2eModerator');
    const slug = await createLine(page, name);

    await page.goto(`${areaPath}/${slug}/edit`);
    await expect(page.locator('lc-scheduled-closure-form')).toBeVisible();
    await page.getByRole('button', { name: 'Add closure schedule' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.locator('#schedule-type').click();
    await page.getByRole('option', { name: 'Permanent' }).click();
    await dialog.locator('#schedule-reason').fill(reason);
    await dialog.getByRole('button', { name: 'OK' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.locator('lc-scheduled-closure-form')).toContainText(
      reason,
    );

    const updated = page.waitForResponse(
      (response) =>
        response.url().includes(`/lines/${slug}`) &&
        response.request().method() === 'PUT',
    );
    await page.locator('[data-cy="submit"]').click();
    const body = (await (await updated).json()) as {
      closureSchedules?: unknown[];
    };
    expect(body.closureSchedules?.length).toBe(1);

    // Closed state is materialized shortly after saving.
    const visitor = await browser.newPage();
    await preparePage(visitor);
    const tag = visitor.locator('lc-closed-spot-tag');
    await expect
      .poll(
        async () => {
          await visitor.goto(`${areaPath}/${slug}`);
          await expect(visitor.locator('h1')).toContainText(name);
          return tag.count();
        },
        { timeout: 30_000 },
      )
      .toBeGreaterThan(0);
    await expect(tag.first()).toContainText('Closed');
    await expect(visitor.locator('lc-closure-banner')).toContainText(
      `Closed: ${reason}`,
    );
    await tag.first().locator('button').click();
    await expect(
      visitor.getByRole('alert').filter({ hasText: reason }),
    ).toBeVisible();
    await visitor.close();

    await deleteLine(page, slug);
  });
});
