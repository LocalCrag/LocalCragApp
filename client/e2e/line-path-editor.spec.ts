import { test, expect, Locator, Page } from '@playwright/test';
import { sampleImagePath } from './helpers/auth';
import { loginAs } from './helpers/users';

const areaPath = '/topo/brione/pampelmousse/shark-attack';

async function addTopoImage(page: Page, title: string): Promise<string> {
  const uploaded = page.waitForResponse(
    (response) =>
      response.url().includes('/upload') &&
      response.request().method() === 'POST',
  );
  const created = page.waitForResponse(
    (response) =>
      /\/areas\/[^/]+\/topo-images/.test(response.url()) &&
      response.request().method() === 'POST',
  );
  await page.goto(`${areaPath}/add-topo-image`);
  await page
    .locator('[data-cy="topo-image-input"]')
    .setInputFiles(sampleImagePath);
  await uploaded;
  await page.locator('[data-cy="topo-image-form-title"]').fill(title);
  await page.locator('[data-cy="submit"]').click();
  const response = await created;
  expect(response.status()).toBe(201);
  return ((await response.json()) as { id: string }).id;
}

async function selectLine(page: Page, name: string): Promise<void> {
  await page
    .locator('[data-cy="line-dropdown"] [data-slot="select-trigger"]')
    .click();
  await page
    .locator('[data-cy="line-dropdown-item"]')
    .filter({ hasText: name })
    .first()
    .click();
}

function canvasClicker(editor: Locator) {
  return async (nx: number, ny: number) => {
    const box = await editor.boundingBox();
    expect(box).toBeTruthy();
    await editor.click({
      position: { x: box!.width * nx, y: box!.height * ny },
    });
  };
}

function drawnLines(page: Page): Locator {
  return page.locator('.drawn-lines-panel .drawn-line-name');
}

test.describe('Line path editor', () => {
  test.use({ viewport: { width: 1920, height: 1080 } });

  test('draws two lines, undoes, reorders, saves and clears a path', async ({
    page,
  }) => {
    await loginAs(page, 'admin');
    const topoImageId = await addTopoImage(page, `Pw editor ${Date.now()}`);
    const editorUrl = `${areaPath}/topo-images/${topoImageId}/edit-line-paths`;
    await page.goto(editorUrl);

    await expect(page.getByText('No lines drawn yet.')).toBeVisible();
    const save = page.locator('[data-cy="submit"]');

    await selectLine(page, 'The Vessel');
    const editor = page.locator('lc-topo-image-editor');
    await expect(editor.locator('canvas').first()).toBeVisible();
    const click = canvasClicker(editor);
    const toolbar = page.locator('.editor-toolbar-actions');
    const undo = toolbar.getByRole('button', { name: 'Remove last anchor' });
    await expect(undo).toBeDisabled();

    await click(0.1, 0.15);
    await click(0.15, 0.5);
    await click(0.2, 0.85);
    await expect(undo).toBeEnabled();
    // Undo drops the last anchor; two remain, which is still a valid line.
    await undo.click();
    await expect(drawnLines(page)).toHaveText(['The Vessel']);

    await selectLine(page, 'Super-Spreader');
    await click(0.7, 0.15);
    await click(0.75, 0.5);
    await click(0.8, 0.85);
    await expect(drawnLines(page)).toHaveText(['The Vessel', 'Super-Spreader']);

    // Move the second line to the top.
    await page
      .locator('.drawn-line-item')
      .filter({ hasText: 'Super-Spreader' })
      .getByRole('button', { name: 'Move up' })
      .click();
    await expect(drawnLines(page)).toHaveText(['Super-Spreader', 'The Vessel']);

    const synced = page.waitForResponse(
      (response) =>
        response.url().includes(`/topo-images/${topoImageId}/line-paths`) &&
        response.request().method() === 'PUT',
    );
    await save.click();
    const response = await synced;
    expect(response.ok()).toBeTruthy();
    const payload = response.request().postDataJSON() as {
      linePaths: { line: string; path: number[] }[];
    };
    expect(payload.linePaths).toHaveLength(2);
    // Paths are flat [x, y, x, y, ...] lists.
    const pathLengths = payload.linePaths.map((lp) => lp.path.length).sort();
    expect(pathLengths).toEqual([4, 6]);
    const saved = (await response.json()) as { line: { name: string } }[];
    expect(saved.map((lp) => lp.line.name)).toEqual([
      'Super-Spreader',
      'The Vessel',
    ]);

    await expect(page).toHaveURL(
      new RegExp(`${areaPath}/topo-images#${topoImageId}$`),
    );
    const image = page.locator(
      `[data-cy="topo-image-list-item"][id="${topoImageId}"]`,
    );
    await expect(image.locator('[data-cy="line-row"]')).toHaveCount(2);

    // Reopen: the saved order comes back; clearing one path removes it on save.
    await page.goto(editorUrl);
    await expect(drawnLines(page)).toHaveText(['Super-Spreader', 'The Vessel']);
    await selectLine(page, 'The Vessel');
    await page
      .locator('.editor-toolbar-actions')
      .getByRole('button', { name: 'Delete line' })
      .click();
    await expect(drawnLines(page)).toHaveText(['Super-Spreader']);
    const resynced = page.waitForResponse(
      (r) =>
        r.url().includes(`/topo-images/${topoImageId}/line-paths`) &&
        r.request().method() === 'PUT',
    );
    await save.click();
    const second = await resynced;
    expect(second.ok()).toBeTruthy();
    expect(
      (second.request().postDataJSON() as { linePaths: unknown[] }).linePaths,
    ).toHaveLength(1);
    await expect(image.locator('[data-cy="line-row"]')).toHaveCount(1);
  });
});
