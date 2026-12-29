import { test, expect, Locator, Page } from '@playwright/test';
import { preparePage, sampleImagePath } from './helpers/auth';
import { loginAs } from './helpers/users';

const areaPath = '/topo/brione/pampelmousse/shark-attack';
const vesselGallery = `${areaPath}/the-vessel/gallery`;
const spreaderGallery = `${areaPath}/super-spreader/gallery`;

function galleryCard(page: Page, description: string): Locator {
  return page.locator('lc-gallery-image').filter({
    has: page.locator(`button[aria-label="${description}"]`),
  });
}

async function addTag(
  page: Page,
  dialog: Locator,
  query: string,
  name: string,
) {
  const input = dialog.locator('lc-tag-input input');
  await input.click();
  await input.pressSequentially(query, { delay: 30 });
  const option = page
    .locator('hlm-combobox-item')
    .filter({ hasText: name })
    .first();
  await expect(option).toBeVisible();
  await option.click();
  await expect(
    dialog.locator('hlm-combobox-chip').filter({ hasText: name }),
  ).toBeVisible();
}

test.describe('Gallery', () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test('logged-out visitors cannot add gallery images', async ({ page }) => {
    await preparePage(page);
    await page.goto(vesselGallery);
    await expect(page.locator('lc-gallery')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Add image' })).toHaveCount(
      0,
    );
  });

  test('a member uploads, tags, retags and deletes a gallery image', async ({
    page,
  }) => {
    const description = `Pw gallery ${Date.now()}`;
    await loginAs(page, 'e2eMember');
    await page.goto(vesselGallery);
    await page.getByRole('button', { name: 'Add image' }).click();

    const dialog = page.getByRole('dialog');
    await expect(dialog.locator('lc-gallery-form')).toBeVisible();
    // The gallery's own line is tagged by default.
    await expect(
      dialog.locator('hlm-combobox-chip').filter({ hasText: 'The Vessel' }),
    ).toBeVisible();

    const uploaded = page.waitForResponse(
      (response) =>
        response.url().includes('/upload') &&
        response.request().method() === 'POST',
    );
    await dialog.locator('input[type="file"]').setInputFiles(sampleImagePath);
    expect((await uploaded).ok()).toBeTruthy();
    await dialog
      .locator('[data-cy="gallery-image-description"]')
      .fill(description);
    await addTag(page, dialog, 'Super-Spr', 'Super-Spreader');

    const created = page.waitForResponse(
      (response) =>
        /\/api\/gallery(\?|$)/.test(response.url()) &&
        response.request().method() === 'POST',
    );
    await dialog.locator('[data-cy="submit"]').click();
    const response = await created;
    expect(response.status()).toBe(201);
    const imageId = ((await response.json()) as { id: string }).id;
    await expect(dialog).toBeHidden();

    const card = galleryCard(page, description);
    await expect(card).toBeVisible();
    await expect(card.locator('lc-tag')).toHaveCount(2);

    // The second tag puts it in the other line's gallery as well.
    await page.goto(spreaderGallery);
    await expect(galleryCard(page, description)).toBeVisible();

    // Removing the first tag takes it out of that gallery.
    await galleryCard(page, description)
      .locator('.speed-dial-container button')
      .click();
    await page.getByRole('menuitem', { name: 'Edit image' }).click();
    const editDialog = page.getByRole('dialog');
    const vesselChip = editDialog
      .locator('hlm-combobox-chip')
      .filter({ hasText: 'The Vessel' });
    await expect(vesselChip).toBeVisible();
    await vesselChip.getByRole('button').click();
    await expect(vesselChip).toHaveCount(0);
    const updated = page.waitForResponse(
      (response) =>
        response.url().includes(`/api/gallery/${imageId}`) &&
        response.request().method() === 'PUT',
    );
    await editDialog.locator('[data-cy="submit"]').click();
    expect((await updated).ok()).toBeTruthy();
    await expect(galleryCard(page, description).locator('lc-tag')).toHaveCount(
      1,
    );

    await page.goto(vesselGallery);
    await expect(page.locator('lc-gallery')).toBeVisible();
    await expect(galleryCard(page, description)).toHaveCount(0);

    // Delete it from the remaining gallery.
    await page.goto(spreaderGallery);
    await galleryCard(page, description)
      .locator('.speed-dial-container button')
      .click();
    await page.getByRole('menuitem', { name: 'Delete image' }).click();
    const deleted = page.waitForResponse(
      (response) =>
        response.url().includes(`/api/gallery/${imageId}`) &&
        response.request().method() === 'DELETE',
    );
    await page.locator('[data-cy="confirm-accept"]').first().click();
    expect((await deleted).ok()).toBeTruthy();
    await expect(galleryCard(page, description)).toHaveCount(0);
  });
});
