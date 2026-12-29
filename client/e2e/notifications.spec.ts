import { test, expect, Locator, Page } from '@playwright/test';
import { loginAs, pageForRole } from './helpers/users';

/** Sends a broadcast admin message, which lands in every user's notifications. */
async function sendAdminMessage(
  page: Page,
  title: string,
  text: string,
): Promise<string> {
  await page.goto('/admin-messages/create');
  await page.locator('#title').fill(title);
  await page.locator('#text').fill(text);
  const created = page.waitForResponse(
    (response) =>
      /\/api\/admin-messages(\?|$)/.test(response.url()) &&
      response.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Send message' }).click();
  const response = await created;
  expect(response.ok()).toBeTruthy();
  await expect(page).toHaveURL(/\/admin-messages$/);
  return ((await response.json()) as { id: string }).id;
}

function notification(page: Page, text: string): Locator {
  return page.locator('.notifications-page-item').filter({ hasText: text });
}

test.describe('Notifications and admin messages', () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test('members cannot write admin messages', async ({ page }) => {
    await loginAs(page, 'e2eMember');
    await page.goto('/admin-messages/create');
    await expect(page).not.toHaveURL(/admin-messages/);
  });

  test('admin messages reach members, who mark them read one by one and all at once', async ({
    page,
    browser,
  }) => {
    const stamp = Date.now();
    const first = `Pw notice A ${stamp}`;
    const second = `Pw notice B ${stamp}`;
    const third = `Pw notice C ${stamp}`;

    const admin = await pageForRole(browser, 'admin');
    await sendAdminMessage(admin, first, 'The crag is closed on Sunday.');
    await sendAdminMessage(admin, second, 'New topo online.');
    await sendAdminMessage(admin, third, 'Meetup on Friday.');
    await expect(admin.getByText(first)).toBeVisible();

    await loginAs(page, 'e2eMember');
    await page.goto('/notifications');
    for (const title of [first, second, third]) {
      await expect(notification(page, title)).toBeVisible();
      await expect(notification(page, title)).not.toHaveClass(/is-read/);
    }

    // Mark a single one read without opening it.
    const dismissed = page.waitForResponse(
      (response) =>
        /\/notifications\/[^/]+\/dismiss$/.test(response.url()) &&
        response.request().method() === 'POST',
    );
    await notification(page, first)
      .getByRole('button', { name: 'Mark as read' })
      .click();
    expect((await dismissed).ok()).toBeTruthy();
    await expect(notification(page, first)).toHaveClass(/is-read/);
    await expect(
      notification(page, first).getByRole('button', { name: 'Mark as read' }),
    ).toHaveCount(0);
    await expect(notification(page, second)).not.toHaveClass(/is-read/);

    // Opening one shows the message and marks it read.
    await notification(page, second)
      .locator('.notifications-page-item-main')
      .click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText(second);
    await expect(dialog).toContainText('New topo online.');
    await dialog
      .locator('lc-admin-message-dialog')
      .getByRole('button', { name: 'Close' })
      .click();
    await expect(dialog).toBeHidden();
    await expect(notification(page, second)).toHaveClass(/is-read/);

    // Mark all read.
    const markAll = page.getByRole('button', { name: 'Mark all as read' });
    const dismissedAll = page.waitForResponse(
      (response) =>
        response.url().includes('/notifications/dismiss-all') &&
        response.request().method() === 'POST',
    );
    await markAll.click();
    expect((await dismissedAll).ok()).toBeTruthy();
    await expect(notification(page, third)).toHaveClass(/is-read/);
    await expect(markAll).toBeDisabled();

    // The read state survives a reload.
    await page.reload();
    for (const title of [first, second, third]) {
      await expect(notification(page, title)).toHaveClass(/is-read/);
    }
    await expect(markAll).toBeDisabled();

    await admin.context().close();
  });

  test('admin edits and deletes an admin message', async ({ page }) => {
    const title = `Pw editable notice ${Date.now()}`;
    await loginAs(page, 'admin');
    const id = await sendAdminMessage(page, title, 'First draft.');

    await page.goto(`/admin-messages/${id}/edit`);
    await expect(page.locator('#title')).toHaveValue(title);
    await page.locator('#title').fill(`${title} edited`);
    const saved = page.waitForResponse(
      (response) =>
        response.url().includes(`/api/admin-messages/${id}`) &&
        response.request().method() === 'PUT',
    );
    await page.getByRole('button', { name: 'Save' }).click();
    expect((await saved).ok()).toBeTruthy();
    await expect(page.getByText(`${title} edited`)).toBeVisible();

    await page.goto(`/admin-messages/${id}/edit`);
    await page.getByRole('button', { name: 'Delete' }).click();
    const deleted = page.waitForResponse(
      (response) =>
        response.url().includes(`/api/admin-messages/${id}`) &&
        response.request().method() === 'DELETE',
    );
    await page.locator('[data-cy="confirm-accept"]').first().click();
    expect((await deleted).ok()).toBeTruthy();
    await expect(page).toHaveURL(/\/admin-messages$/);
    await expect(page.getByText(`${title} edited`)).toHaveCount(0);
  });
});
