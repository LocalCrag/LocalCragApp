import { test, expect, Page } from '@playwright/test';
import { loginAs, pageForRole, seededUsers } from './helpers/users';

const linePath = '/topo/brione/pampelmousse/shark-attack/the-vessel';
const cragPath = '/topo/brione';

async function createTask(
  page: Page,
  scopePath: string,
  title: string,
  assignee?: string,
): Promise<string> {
  await page.goto(`${scopePath}/moderator-tasks/create`);
  await page.locator('#title').fill(title);
  if (assignee) {
    const trigger = page.locator('hlm-select [data-slot="select-trigger"]');
    await expect(trigger).toBeEnabled();
    await trigger.click();
    await page.getByRole('option', { name: assignee }).click();
  }
  await page.locator('lc-wysiwyg-editor .ql-editor').click();
  await page
    .locator('lc-wysiwyg-editor .ql-editor')
    .fill('Clean the landing and check the bolts.');
  const created = page.waitForResponse(
    (response) =>
      /\/api\/moderator-tasks(\?|$)/.test(response.url()) &&
      response.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Create task' }).click();
  const response = await created;
  expect(response.status()).toBe(201);
  await expect(page).toHaveURL(new RegExp(`${scopePath}/moderator-tasks$`));
  return ((await response.json()) as { id: string }).id;
}

function taskRow(page: Page, title: string) {
  return page.locator('.task-row').filter({ hasText: title });
}

test.describe('Moderator tasks', () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test('members cannot open moderator tasks', async ({ page }) => {
    await loginAs(page, 'e2eMember');
    await page.goto(`${linePath}/moderator-tasks/create`);
    await expect(page).not.toHaveURL(/moderator-tasks/);
  });

  test('admin creates an assigned task on a line, the moderator completes it', async ({
    page,
    browser,
  }) => {
    const title = `Pw line task ${Date.now()}`;
    await loginAs(page, 'admin');
    await createTask(page, linePath, title, seededUsers.e2eModerator.name);
    const row = taskRow(page, title);
    await expect(row).toBeVisible();
    await expect(row).toContainText(seededUsers.e2eModerator.name);

    const moderator = await pageForRole(browser, 'e2eModerator');
    await moderator.goto('/notifications');
    const assigned = moderator
      .locator('.notifications-page-item')
      .filter({ hasText: `"${title}" and assigned it to you` });
    await expect(assigned).toBeVisible();
    await assigned.locator('.notifications-page-item-main').click();
    await expect(moderator).toHaveURL(/moderator-tasks/);

    await moderator.goto(`${linePath}/moderator-tasks`);
    const moderatorRow = taskRow(moderator, title);
    const completed = moderator.waitForResponse(
      (response) =>
        /\/api\/moderator-tasks\/[^/]+/.test(response.url()) &&
        ['PUT', 'POST', 'PATCH'].includes(response.request().method()),
    );
    await moderatorRow.locator('hlm-checkbox [role="checkbox"]').click();
    expect((await completed).ok()).toBeTruthy();
    await expect(moderatorRow).toHaveClass(/task-row-completed/);
    await expect(moderatorRow).toContainText(seededUsers.e2eModerator.name);

    // The creator hears that the task is done.
    await page.goto('/notifications');
    await expect(
      page
        .locator('.notifications-page-item')
        .filter({ hasText: `completed task "${title}"` }),
    ).toBeVisible();

    await moderator.context().close();
  });

  test('moderator creates, edits and deletes an unassigned crag task', async ({
    page,
  }) => {
    const title = `Pw crag task ${Date.now()}`;
    const renamed = `${title} edited`;
    await loginAs(page, 'e2eModerator');
    await createTask(page, cragPath, title);
    const row = taskRow(page, title);
    await expect(row).toBeVisible();

    await row.locator('.task-row-actions-button').click();
    await page.getByRole('menuitem', { name: 'Edit' }).click();
    await expect(page).toHaveURL(/moderator-tasks\/[^/]+\/edit/);
    await expect(page.locator('#title')).toHaveValue(title);
    await page.locator('#title').fill(renamed);
    const saved = page.waitForResponse(
      (response) =>
        /\/api\/moderator-tasks\/[^/]+$/.test(response.url()) &&
        response.request().method() === 'PUT',
    );
    await page.getByRole('button', { name: 'Save' }).click();
    expect((await saved).ok()).toBeTruthy();
    await expect(taskRow(page, renamed)).toBeVisible();

    await taskRow(page, renamed).locator('.task-row-actions-button').click();
    await page.getByRole('menuitem', { name: 'Delete' }).click();
    const deleted = page.waitForResponse(
      (response) =>
        /\/api\/moderator-tasks\/[^/]+$/.test(response.url()) &&
        response.request().method() === 'DELETE',
    );
    await page.locator('[data-cy="confirm-accept"]').first().click();
    expect((await deleted).ok()).toBeTruthy();
    await expect(taskRow(page, renamed)).toHaveCount(0);
  });
});
