import { test, expect, Page } from '@playwright/test';
import { preparePage } from './helpers/auth';
import { loginAs } from './helpers/users';

function apiResponse(page: Page, pattern: RegExp, method: string) {
  return page.waitForResponse(
    (response) =>
      pattern.test(new URL(response.url()).pathname) &&
      response.request().method() === method,
  );
}

async function chooseSelectOption(
  page: Page,
  controlName: string,
  option: string | RegExp,
) {
  await page
    .locator(
      `hlm-select[formcontrolname="${controlName}"] [data-slot="select-trigger"]`,
    )
    .click();
  await page.getByRole('option', { name: option }).first().click();
}

async function fillEditor(page: Page, text: string) {
  const editor = page.locator('lc-wysiwyg-editor .ql-editor').first();
  await editor.click();
  await editor.fill(text);
}

test.describe('Admin area', () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test('members cannot open admin pages', async ({ page }) => {
    await loginAs(page, 'e2eMember');
    for (const path of [
      '/instance-settings',
      '/scales',
      '/news/create-post',
      '/pages/create-menu-page',
      '/menu-items',
      '/app-alerts',
    ]) {
      await page.goto(path);
      await expect(page).not.toHaveURL(new RegExp(`${path}$`));
    }
  });

  test('admin writes, edits and deletes a news post', async ({ page }) => {
    const title = `Pw post ${Date.now()}`;
    await loginAs(page, 'admin');
    await page.goto('/news/create-post');
    await page.locator('#title').fill(title);
    await fillEditor(page, 'Fresh chalk on every boulder.');
    const created = apiResponse(page, /\/api\/posts$/, 'POST');
    await page.getByRole('button', { name: 'Create post' }).click();
    const response = await created;
    expect(response.status()).toBe(201);
    const slug = ((await response.json()) as { slug: string }).slug;

    await preparePage(page);
    await page.goto('/news');
    await expect(page.getByRole('link', { name: title })).toBeVisible();
    await page.getByRole('link', { name: title }).click();
    await expect(page).toHaveURL(new RegExp(`/news/${slug}$`));
    await expect(page.getByText('Fresh chalk on every boulder.')).toBeVisible();

    await page.goto(`/news/${slug}/edit`);
    await expect(page.locator('#title')).toHaveValue(title);
    await page.locator('#title').fill(`${title} edited`);
    const updated = apiResponse(page, new RegExp(`/api/posts/${slug}$`), 'PUT');
    await page.getByRole('button', { name: 'Save post' }).click();
    const updatedSlug = ((await (await updated).json()) as { slug: string })
      .slug;

    await page.goto(`/news/${updatedSlug}/edit`);
    await page.getByRole('button', { name: 'Delete post' }).click();
    const deleted = apiResponse(
      page,
      new RegExp(`/api/posts/${updatedSlug}$`),
      'DELETE',
    );
    await page.locator('[data-cy="confirm-accept"]').first().click();
    expect((await deleted).ok()).toBeTruthy();
    await page.goto('/news');
    await expect(
      page.getByRole('link', { name: 'My First Post' }),
    ).toBeVisible();
    await expect(
      page.getByRole('link', { name: `${title} edited` }),
    ).toHaveCount(0);
  });

  test('admin creates a menu page and links it in the footer', async ({
    page,
  }) => {
    const title = `Pw page ${Date.now()}`;
    await loginAs(page, 'admin');

    await page.goto('/pages/create-menu-page');
    await page.locator('#title').fill(title);
    await fillEditor(page, 'Opening hours and parking.');
    const createdPage = apiResponse(page, /\/api\/menu-pages$/, 'POST');
    await page.getByRole('button', { name: 'Create page' }).click();
    const pageResponse = await createdPage;
    expect(pageResponse.status()).toBe(201);
    const pageSlug = ((await pageResponse.json()) as { slug: string }).slug;

    await page.goto(`/pages/${pageSlug}`);
    await expect(page.getByText('Opening hours and parking.')).toBeVisible();

    await page.goto('/menu-items/create-menu-item/bottom');
    await chooseSelectOption(page, 'type', 'Menu Page');
    await chooseSelectOption(page, 'menuPage', title);
    const createdItem = apiResponse(page, /\/api\/menu-items$/, 'POST');
    await page.locator('[data-cy="submit"]').click();
    const itemResponse = await createdItem;
    expect(itemResponse.status()).toBe(201);
    const itemId = ((await itemResponse.json()) as { id: string }).id;

    // Visitors get the new footer link.
    const visitor = await page.context().browser()!.newPage();
    await preparePage(visitor);
    await visitor.goto('/news');
    const footerLink = visitor.getByRole('link', { name: title });
    await expect(footerLink).toBeVisible();
    await footerLink.click();
    await expect(visitor).toHaveURL(new RegExp(`/pages/${pageSlug}$`));
    await visitor.close();

    // Clean up: item first, then the page it points to.
    await page.goto(`/menu-items/${itemId}/edit`);
    await page.getByRole('button', { name: 'Delete menu item' }).click();
    const deletedItem = apiResponse(
      page,
      new RegExp(`/api/menu-items/${itemId}$`),
      'DELETE',
    );
    await page.locator('[data-cy="confirm-accept"]').first().click();
    expect((await deletedItem).ok()).toBeTruthy();

    await page.goto(`/pages/${pageSlug}/edit`);
    await page.getByRole('button', { name: 'Delete' }).click();
    const deletedPage = apiResponse(
      page,
      new RegExp(`/api/menu-pages/${pageSlug}$`),
      'DELETE',
    );
    await page.locator('[data-cy="confirm-accept"]').first().click();
    expect((await deletedPage).ok()).toBeTruthy();
  });

  test('admin publishes an app alert that visitors can dismiss', async ({
    page,
    browser,
  }) => {
    const message = `Pw maintenance ${Date.now()}`;
    await loginAs(page, 'admin');
    await page.goto('/app-alerts/create');
    await page.locator('#message').fill(message);
    const created = apiResponse(page, /\/api\/app-alerts$/, 'POST');
    await page.getByRole('button', { name: 'Create alert' }).click();
    const response = await created;
    expect(response.status()).toBe(201);
    const alertId = ((await response.json()) as { id: string }).id;

    const visitor = await browser.newPage();
    await preparePage(visitor);
    await visitor.goto('/news');
    const banner = visitor
      .locator('[data-cy="admin-app-alert"]')
      .filter({ hasText: message });
    await expect(banner).toBeVisible();
    await banner.locator('[data-cy="dismiss-app-alert"]').click();
    await expect(banner).toHaveCount(0);
    await visitor.reload();
    await expect(visitor.locator('lc-menu')).toBeVisible();
    await expect(banner).toHaveCount(0);
    await visitor.close();

    await page.goto(`/app-alerts/${alertId}/edit`);
    await expect(page.locator('#message')).toHaveValue(message);
    await page.getByRole('button', { name: 'Delete' }).click();
    const deleted = apiResponse(
      page,
      new RegExp(`/api/app-alerts/${alertId}$`),
      'DELETE',
    );
    await page.locator('[data-cy="confirm-accept"]').first().click();
    expect((await deleted).ok()).toBeTruthy();
  });

  test('admin changes an instance setting and it shows in the footer', async ({
    page,
  }) => {
    const owner = `Pw Crag Club ${Date.now()}`;
    await loginAs(page, 'admin');
    await page.goto('/instance-settings');
    const field = page.locator('#copyright-owner');
    await expect(field).toBeEnabled();
    const original = await field.inputValue();

    const save = async (value: string) => {
      await page.goto('/instance-settings');
      await expect(page.locator('#copyright-owner')).toBeEnabled();
      await page.locator('#copyright-owner').fill(value);
      const saved = apiResponse(page, /\/api\/instance-settings$/, 'PATCH');
      await page.getByRole('button', { name: 'Save' }).first().click();
      expect((await saved).ok()).toBeTruthy();
    };

    try {
      await save(owner);
      await page.goto('/news');
      await expect(page.locator('lc-footer')).toContainText(owner);
    } finally {
      await save(original);
    }
    await page.goto('/news');
    await expect(page.locator('lc-footer')).toContainText(original);
  });

  test('admin opens the scale list and a scale', async ({ page }) => {
    await loginAs(page, 'admin');
    await page.goto('/scales');
    const fbLink = page.locator('a[href$="/scales/BOULDER/FB"]').first();
    await expect(fbLink).toBeVisible();
    await expect(page.locator('a[href$="/scales/TRAD/British"]')).toHaveCount(
      1,
    );
    await fbLink.click();
    await expect(page).toHaveURL(/\/scales\/BOULDER\/FB/i);
    await expect(
      page.getByRole('heading', { name: 'Edit Scale', level: 1 }),
    ).toBeVisible();
    // The reserved project/ungraded rows are read-only, real grades are editable.
    const gradeNames = page.getByRole('textbox', { name: 'Grade (displayed)' });
    await expect(gradeNames.nth(2)).toHaveValue('Ungraded');
    await expect(gradeNames.nth(2)).toBeDisabled();
    await expect(gradeNames.nth(3)).toBeEditable();
  });
});
