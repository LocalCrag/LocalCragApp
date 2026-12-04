import { test, expect } from '@playwright/test';
import { login, sampleImagePath } from './helpers/auth';

test.describe('Line entry batch editor', () => {
  test.use({ viewport: { width: 1920, height: 1080 } });

  test('shows the image step and continues to line entry', async ({ page }) => {
    await login(page);
    await page.goto(
      '/topo/brione/pampelmousse/shark-attack/line-entry-batch-editor',
    );

    const editor = page.locator('[data-cy="line-entry-batch-editor"]');
    await expect(editor).toBeVisible();
    await expect(editor).toContainText('Upload several topo images');
    await expect(page.getByRole('button', { name: 'Continue' })).toBeVisible();
    await expect(
      page.locator('[data-cy="topo-images-input"] input[type="file"]'),
    ).toBeAttached();

    const uploadFilePromise = page.waitForResponse(
      (response) =>
        response.url().includes('/upload') &&
        response.request().method() === 'POST',
    );
    await page
      .locator('[data-cy="topo-images-input"] input[type="file"]')
      .setInputFiles(sampleImagePath);
    await uploadFilePromise;
    await expect(
      page.locator('[data-cy="topo-images-input"] img'),
    ).toBeVisible();

    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page.locator('[data-cy="line-form-name"]')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Add Line' })).toBeVisible();
  });
});
