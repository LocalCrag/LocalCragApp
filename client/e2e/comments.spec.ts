import { test, expect, Locator, Page } from '@playwright/test';
import { preparePage } from './helpers/auth';
import { loginAs, pageForRole, seededUsers } from './helpers/users';

const lineCommentsPath =
  '/topo/brione/pampelmousse/shark-attack/the-vessel/comments';

function commentById(page: Page, id: string): Locator {
  return page.locator(`lc-comment:has(> div[id="${id}"])`).first();
}

/** Types into a comment editor and picks a user from the @-mention menu. */
async function typeMention(
  page: Page,
  editor: Locator,
  query: string,
  label: string,
): Promise<void> {
  await editor.pressSequentially(`@${query}`, { delay: 30 });
  const option = page.getByRole('option', { name: new RegExp(label) });
  await expect(option.first()).toBeVisible();
  await option.first().click();
}

async function postComment(
  page: Page,
  editorHost: Locator,
  write: (editor: Locator) => Promise<void>,
): Promise<{ id: string; message: string }> {
  const editor = editorHost.locator('.ql-editor');
  await editor.click();
  await write(editor);
  const created = page.waitForResponse(
    (response) =>
      /\/api\/comments(\/|$|\?)/.test(new URL(response.url()).pathname) &&
      response.request().method() === 'POST',
  );
  await editorHost.getByRole('button', { name: 'Add comment' }).click();
  const response = await created;
  expect(response.status()).toBe(201);
  return (await response.json()) as { id: string; message: string };
}

async function openCommentMenu(comment: Locator): Promise<void> {
  await comment.locator('.ellipsis-button').first().click();
}

test.describe('Comments', () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test('logged-out visitors cannot write comments', async ({ page }) => {
    await preparePage(page);
    await page.goto(lineCommentsPath);
    await expect(page.locator('lc-comments')).toBeVisible();
    await expect(page.locator('lc-comment-editor')).toHaveCount(0);
  });

  test('member comments with a mention, moderator is notified and replies, member edits and deletes', async ({
    page,
    browser,
  }) => {
    const marker = `Pw comment ${Date.now()}`;

    // Member writes a comment that mentions the moderator.
    await loginAs(page, 'e2eMember');
    await page.goto(lineCommentsPath);
    const rootEditor = page.locator('lc-comments lc-comment-editor').first();
    const comment = await postComment(page, rootEditor, async (editor) => {
      await editor.pressSequentially(`${marker} hello `, { delay: 10 });
      await typeMention(
        page,
        editor,
        'Mona Mod',
        seededUsers.e2eModerator.name,
      );
    });
    expect(comment.message).toContain('data-mention-type="user"');

    const memberComment = commentById(page, comment.id);
    await expect(memberComment).toContainText(marker);
    await expect(
      memberComment.locator('.comment-message .lc-mention').first(),
    ).toHaveText(seededUsers.e2eModerator.name);

    // The mentioned moderator gets a notification that leads to the comment.
    const moderatorPage = await pageForRole(browser, 'e2eModerator');
    await moderatorPage.goto('/notifications');
    const mention = moderatorPage
      .locator('.notifications-page-item')
      .filter({ hasText: `${seededUsers.e2eMember.name} mentioned you` })
      .first();
    await expect(mention).toBeVisible();
    await mention.locator('.notifications-page-item-main').click();
    await expect(moderatorPage).toHaveURL(/the-vessel\/comments/);

    // Moderator replies.
    const moderatorComment = commentById(moderatorPage, comment.id);
    await expect(moderatorComment).toContainText(marker);
    await moderatorComment
      .getByRole('button', { name: 'Reply', exact: true })
      .first()
      .click();
    const replyEditor = moderatorComment.locator('lc-comment-editor').first();
    const replyText = `Reply to ${marker}`;
    const reply = await postComment(moderatorPage, replyEditor, (editor) =>
      editor.pressSequentially(replyText, { delay: 10 }),
    );
    await expect(commentById(moderatorPage, reply.id)).toContainText(replyText);

    // The member is told about the reply.
    await page.goto('/notifications');
    await expect(
      page
        .locator('.notifications-page-item')
        .filter({
          hasText: `${seededUsers.e2eModerator.name} replied to your comment`,
        })
        .first(),
    ).toBeVisible();

    // A member cannot edit or delete someone else's reply.
    await page.goto(lineCommentsPath);
    const ownComment = commentById(page, comment.id);
    await ownComment.getByRole('button', { name: /1 answer/ }).click();
    const replyAsMember = commentById(page, reply.id);
    await expect(replyAsMember).toContainText(replyText);
    await expect(
      replyAsMember.locator(':scope > div .ellipsis-button'),
    ).toHaveCount(0);

    // Member edits their own comment.
    await openCommentMenu(ownComment);
    await page.getByRole('menuitem', { name: 'Edit' }).click();
    const editEditor = ownComment.locator('lc-comment-editor').first();
    const editedText = `${marker} edited`;
    await editEditor.locator('.ql-editor').click();
    await page.keyboard.press('ControlOrMeta+a');
    await editEditor
      .locator('.ql-editor')
      .pressSequentially(editedText, { delay: 10 });
    const updated = page.waitForResponse(
      (response) =>
        response.url().includes(`/api/comments/${comment.id}`) &&
        response.request().method() === 'PUT',
    );
    await editEditor.getByRole('button', { name: 'Add comment' }).click();
    expect((await updated).status()).toBe(200);
    await expect(ownComment.locator('.comment-message').first()).toContainText(
      editedText,
    );

    // Member deletes it; the thread keeps a placeholder because of the reply.
    await openCommentMenu(ownComment);
    const deleted = page.waitForResponse(
      (response) =>
        response.url().includes(`/api/comments/${comment.id}`) &&
        response.request().method() === 'DELETE',
    );
    await page.getByRole('menuitem', { name: 'Delete' }).click();
    expect((await deleted).status()).toBe(204);
    await expect(ownComment).toContainText('The comment was deleted');

    await moderatorPage.context().close();
  });
});
