import { expect, Page, test } from '@playwright/test';
import {
  expectNoSession,
  expectSession,
  fillPassword,
  ignoreResizeObserverErrors,
  installVirtualAuthenticator,
  login,
  logout,
  preparePage,
  submitLogin,
} from './helpers/auth';
import {
  mailCode,
  mailLogOffset,
  mailPath,
  waitForMailContaining,
} from './helpers/mail';
import { nextTotp, totp } from './helpers/totp';

test.describe('Auth', () => {
  test.beforeEach(({ page }) => {
    ignoreResizeObserverErrors(page);
  });

  test('logs in and out', async ({ page }) => {
    await login(page);
    await expect(page.locator('[data-cy="navbar-login"]')).toHaveCount(0);
    await logout(page);
    await expect(page.locator('[data-cy="navbar-login"]')).toBeVisible();
  });

  test('rejects a wrong password', async ({ page }) => {
    const result = await submitLogin(
      page,
      'admin@localcrag.invalid.org',
      'wrong-password',
    );
    expect(result.status).toBe(401);
    await expect(page.getByText('Login failed', { exact: true })).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
    await expectNoSession(page);
  });

  test('keeps a signed-in user away from the signed-out screens', async ({
    page,
  }) => {
    await login(page);
    for (const path of [
      '/login',
      '/register',
      '/forgot-password',
      '/forgot-password-check-mailbox',
      '/register-check-mailbox',
      '/resend-activation',
    ]) {
      await page.goto(path);
      await expect(page).not.toHaveURL(new RegExp(`${path}$`));
      await expectSession(page);
    }
    await page.goto('/activate-account');
    await expect(
      page.getByText('This activation link is invalid.'),
    ).toBeVisible();
    await expectSession(page);
  });

  test('sends a signed-out visitor to login', async ({ page }) => {
    await preparePage(page);
    await page.goto('/account');
    await expect(page).toHaveURL(/\/login/);
    await expectNoSession(page);
  });

  test('register form requires matching email addresses', async ({ page }) => {
    await preparePage(page);
    await page.goto('/register');
    await page.locator('[data-cy="register-form-submit"]').click();
    await expect(page.getByText('Mandatory field').first()).toBeVisible();

    await fillRegister(page, {
      firstname: 'Ada',
      lastname: 'Lovelace',
      email: 'ada@example.com',
      emailConfirm: 'ada-other@example.com',
      password: 'register-e2e-1',
      passwordConfirm: 'register-e2e-2',
    });
    await page.locator('[data-cy="register-form-submit"]').click();
    await expect(page.getByText("Email addresses don't match.")).toBeVisible();
    await expect(page.getByText("Passwords don't match.")).toBeVisible();
    await expect(page).toHaveURL(/\/register$/);
  });

  test('registers a new account and signs in with the chosen password', async ({
    page,
  }) => {
    const stamp = Date.now();
    const email = `e2e-register-${stamp}@example.com`;
    // Names allow letters only, so the digits of the stamp become letters.
    const lastname = `Climber${String(stamp).replace(/\d/g, (d) => 'abcdefghij'[Number(d)])}`;
    const offset = mailLogOffset();
    const password = await register(page, email, 'New', lastname);
    await expect(page).toHaveURL(/\/register-check-mailbox$/);
    await expectNoSession(page);

    const body = await waitForMailContaining(
      offset,
      lastname,
      'activate-account#',
    );
    expect(body).not.toContain(password);
    expect(body).not.toContain('background-color: #eee');
    const activatePath = mailPath(body, 'activate-account');

    const tooEarly = await submitLogin(page, email, password);
    expect(tooEarly.status).toBe(401);
    await expect(
      page.getByText(
        'Activate your account from the link in the email before you sign in.',
      ),
    ).toBeVisible();
    await expectNoSession(page);

    await page.goto(activatePath);
    await expect(
      page.getByText(
        'Enter the email address and password for this account to activate it and sign in.',
      ),
    ).toBeVisible();
    await page.locator('[data-cy="login-form-email"]').fill(email);
    await expectNoSession(page);
    await fillPassword(page, 'login-form-password', password);
    const loginResponsePromise = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname.endsWith('/api/activate-account') &&
        response.request().method() === 'POST',
    );
    await page.locator('[data-cy="login-form-submit"]').click();
    const loginResponse = await loginResponsePromise;
    expect(loginResponse.status()).toBe(202);
    await expectSession(page);
    await expect(page.locator('[data-cy="auth-menu-button"]')).toBeVisible();
  });

  test('registering an existing address shows the same mailbox page', async ({
    page,
  }) => {
    const offset = mailLogOffset();
    await register(page, 'admin@localcrag.invalid.org');
    await expect(page).toHaveURL(/\/register-check-mailbox$/);
    await expectNoSession(page);
    const body = await waitForMailContaining(offset, 'admin admin');
    expect(body).toContain('forgot-password');
    expect(body).not.toContain('background-color: #eee');
  });

  test('forgot password ends on the same page for a known and an unknown address', async ({
    page,
  }) => {
    await requestPasswordReset(page, `nobody-${Date.now()}@example.com`);
    await expect(page).toHaveURL(/\/forgot-password-check-mailbox$/);

    await requestPasswordReset(page, 'user@localcrag.invalid.org');
    await expect(page).toHaveURL(/\/forgot-password-check-mailbox$/);
  });

  test('resets a password from the link in the mail', async ({ page }) => {
    const offset = mailLogOffset();
    await requestPasswordReset(page, 'user@localcrag.invalid.org');
    const resetPath = mailPath(
      await waitForMailContaining(offset, 'user user'),
      'reset-password',
    );

    await preparePage(page);
    await page.goto(resetPath);
    await expect(page).toHaveURL(/\/reset-password$/);
    await fillPassword(page, 'reset-password-new', 'reset-e2e-11');
    await fillPassword(page, 'reset-password-confirm', 'reset-e2e-2');
    await page.locator('[data-cy="reset-password-submit"]').click();
    await expect(page.getByText("Passwords don't match.")).toBeVisible();
    await expect(page).toHaveURL(/\/reset-password$/);
    await expect(page).not.toHaveURL(/[0-9a-f]{8}-[0-9a-f]{4}-/);

    await fillPassword(page, 'reset-password-new', 'reset-e2e-11');
    await fillPassword(page, 'reset-password-confirm', 'reset-e2e-11');
    await page.locator('[data-cy="reset-password-submit"]').click();
    await expect(page.getByText('Password reset')).toBeVisible();
    await expectSession(page);
    await logout(page);

    await login(page, 'user@localcrag.invalid.org', 'reset-e2e-11');
    await logout(page);
    const rejected = await submitLogin(
      page,
      'user@localcrag.invalid.org',
      'user',
    );
    expect(rejected.status).toBe(401);
  });

  test('an invalid reset link does not sign in', async ({ page }) => {
    await preparePage(page);
    await page.goto('/reset-password/00000000-0000-0000-0000-000000000000');
    await expect(page).toHaveURL(/\/reset-password$/);
    await fillPassword(page, 'reset-password-new', 'reset-e2e-11');
    await fillPassword(page, 'reset-password-confirm', 'reset-e2e-11');
    await page.locator('[data-cy="reset-password-submit"]').click();
    await expect(page).not.toHaveURL(/00000000-0000-0000-0000-000000000000/);
    await expectNoSession(page);
  });

  test('changes the password and accepts only the new one', async ({
    page,
  }) => {
    const email = 'moderator@localcrag.invalid.org';
    const updated = 'Harbor-Lantern-47';
    await login(page, email, 'moderator');
    await changePassword(page, 'moderator', updated);
    await expect(page.getByText('Password changed')).toBeVisible();
    await logout(page);

    await login(page, email, updated);
    await logout(page);
    const rejected = await submitLogin(page, email, 'moderator');
    expect(rejected.status).toBe(401);
  });

  test('confirms an email change from the link sent to the new address', async ({
    page,
  }) => {
    const email = `e2e-mail-${Date.now()}@example.com`;
    const nextEmail = `e2e-mail-next-${Date.now()}@example.com`;
    const offset = mailLogOffset();
    const password = await register(page, email, 'Mail', 'Change');
    await activateFromMail(page, offset, 'Mail Change', email, password);

    const mailOffset = mailLogOffset();
    await page.goto('/account');
    await page.locator('[data-cy="register-form-email"]').fill(nextEmail);
    await page
      .locator('[data-cy="register-form-email-confirm"]')
      .fill(nextEmail);
    await fillPassword(page, 'account-email-current-password', password);
    await page.locator('[data-cy="account-save"]').click();
    await expect(
      page.getByText(
        'Confirm the change with the link we sent to the new email address.',
      ),
    ).toBeVisible();
    const confirmPath = mailPath(
      await waitForMailContaining(mailOffset, 'Change e-mail address'),
      'change-email',
    );
    await waitForMailContaining(mailOffset, 'Cancel the change');
    await page.goto(confirmPath);
    await expect(page.getByText('Your email has been changed')).toBeVisible();
    await expectNoSession(page);
    await login(page, nextEmail, password);
    await page.goto('/account');
    await expect(page.locator('[data-cy="register-form-email"]')).toHaveValue(
      nextEmail,
    );
  });

  test('cancels an email change from the link sent to the current address', async ({
    page,
  }) => {
    const email = `e2e-mail-cancel-${Date.now()}@example.com`;
    const nextEmail = `e2e-mail-cancel-next-${Date.now()}@example.com`;
    const offset = mailLogOffset();
    const password = await register(page, email, 'Mail', 'Cancel');
    await activateFromMail(page, offset, 'Mail Cancel', email, password);

    const mailOffset = mailLogOffset();
    await page.goto('/account');
    await page.locator('[data-cy="register-form-email"]').fill(nextEmail);
    await page
      .locator('[data-cy="register-form-email-confirm"]')
      .fill(nextEmail);
    await fillPassword(page, 'account-email-current-password', password);
    await page.locator('[data-cy="account-save"]').click();
    await expect(
      page.getByText(
        'Confirm the change with the link we sent to the new email address.',
      ),
    ).toBeVisible();
    const cancelPath = mailPath(
      await waitForMailContaining(mailOffset, 'Cancel the change'),
      'change-email/cancel',
    );
    await logout(page);
    await page.goto(cancelPath);
    await expect(
      page.getByText(
        'The email change was cancelled. Your address is unchanged.',
      ),
    ).toBeVisible();
    await expect(page.getByText('No crag in sight')).toHaveCount(0);
    await login(page, email, password);
    await page.goto('/account');
    await expect(page.locator('[data-cy="register-form-email"]')).toHaveValue(
      email,
    );
  });

  test('changing to an address that already exists shows the same confirmation', async ({
    page,
  }) => {
    await login(page, 'superadmin@localcrag.invalid.org', 'superadmin');
    await page.goto('/account');
    await page
      .locator('[data-cy="register-form-email"]')
      .fill('admin@localcrag.invalid.org');
    await page
      .locator('[data-cy="register-form-email-confirm"]')
      .fill('admin@localcrag.invalid.org');
    await fillPassword(page, 'account-email-current-password', 'superadmin');
    await page.locator('[data-cy="account-save"]').click();
    await expect(
      page.getByText(
        'Confirm the change with the link we sent to the new email address.',
      ),
    ).toBeVisible();
    await page.reload();
    await expect(page.locator('[data-cy="register-form-email"]')).toHaveValue(
      'superadmin@localcrag.invalid.org',
    );
  });

  test('signs in with an email code and an authenticator', async ({ page }) => {
    test.setTimeout(240_000);
    const email = 'member@localcrag.invalid.org';
    const password = 'member';
    await test.step('password login', () => login(page, email, password));
    await test.step('enable email', () => enableEmailTwoFactor(page));
    await test.step('logout after email', () => logout(page));

    await test.step('email code login', () =>
      signInWithEmailedCode(page, email, password));
    const secret = await test.step('enable authenticator', () =>
      enableAuthenticator(page, password, true));
    await test.step('password change asks for a code', async () => {
      await page.locator('[data-cy="account-change-password"]').click();
      await expect(
        page.locator('[data-cy="change-password-code"]'),
      ).toBeVisible();
      await expect(
        page.locator('[data-cy="change-password-code-send"]'),
      ).toBeVisible();
      // Reloading closes the dialog without changing the password.
      await page.goto('/account');
    });
    await test.step('logout after authenticator', () => logout(page));

    await test.step('authenticator login', () =>
      signInWithAuthenticator(page, email, password, secret));
    await test.step('logout after authenticator login', () => logout(page));

    await test.step('requested email code login', () =>
      signInWithEmailedCode(page, email, password, true));
    await test.step('logout after requested code', () => logout(page));

    await test.step('reject a wrong code', async () => {
      const challenge = await submitLogin(page, email, password);
      expect(challenge.message).toBe('LOGIN_TWO_FACTOR_REQUIRED');
      await page.locator('[data-cy="two-factor-code"]').fill('000000');
      await page.locator('[data-cy="two-factor-submit"]').click();
      await expect(page.getByText('Code not accepted')).toBeVisible();
      await page.locator('[data-cy="two-factor-back"]').click();
      await expect(page.locator('[data-cy="login-form-email"]')).toBeVisible();
    });

    await test.step('authenticator login again', () =>
      signInWithAuthenticator(page, email, password, secret));
    await test.step('disable authenticator', () =>
      disableTwoFactor(page, 'totp', password, secret));
    await test.step('disable email', () =>
      disableTwoFactor(page, 'email', password));
    await test.step('logout after disabling', () => logout(page));
    await test.step('password login again', () => login(page, email, password));
  });

  test('signs up and signs in with a passkey', async ({ page }) => {
    await installVirtualAuthenticator(page);
    const email = `e2e-passkey-${Date.now()}@example.com`;
    const offset = mailLogOffset();
    await preparePage(page);
    await page.goto('/register');
    await fillRegister(page, {
      firstname: 'Pass',
      lastname: 'Key',
      email,
      emailConfirm: email,
    });
    await page.locator('[data-cy="register-form-passkey"]').click();
    await expect(page).toHaveURL(/\/register-check-mailbox$/);
    await expectNoSession(page);

    const activatePath = mailPath(
      await waitForMailContaining(offset, 'Pass Key', 'activate-account#'),
      'activate-account',
    );
    await page.goto(activatePath);
    await expect(
      page.locator('[data-cy="activate-account-passkey"]'),
    ).toBeVisible();
    await page.locator('[data-cy="login-form-email"]').fill(email);
    const activated = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname.endsWith('/api/activate-account') &&
        response.request().method() === 'POST',
    );
    await page.locator('[data-cy="activate-account-passkey"]').click();
    expect((await activated).status()).toBe(202);
    await expectSession(page);
    await logout(page);
    await signInWithSavedPasskey(page);
  });

  test('passkey signup for an existing address shows the mailbox page', async ({
    page,
  }) => {
    await installVirtualAuthenticator(page);
    await preparePage(page);
    await page.goto('/register');
    await fillRegister(page, {
      firstname: 'Ada',
      lastname: 'Lovelace',
      email: 'admin@localcrag.invalid.org',
      emailConfirm: 'admin@localcrag.invalid.org',
    });
    await page.locator('[data-cy="register-form-passkey"]').click();
    await expect(page).toHaveURL(/\/register-check-mailbox$/);
    await expectNoSession(page);
  });

  test('a passkey can replace the password', async ({ page }) => {
    test.setTimeout(120_000);
    const authenticator = await installVirtualAuthenticator(page);
    const email = `e2e-passkey-password-${Date.now()}@example.com`;
    const offset = mailLogOffset();
    const password = await register(page, email, 'Pass', 'Replace');
    await activateFromMail(page, offset, 'Pass Replace', email, password);

    await page.goto('/account');
    await page.locator('[data-cy="account-passkey-add"]').click();
    await page
      .locator('[data-cy="account-passkey-password"] input')
      .fill(password);
    await page.locator('[data-cy="account-passkey-add-confirm"]').click();
    await expect(
      page.locator('[data-cy="account-passkey-remove-password"]'),
    ).toBeVisible();
    await page.locator('[data-cy="account-passkey-remove-password"]').click();
    await page.locator('[data-cy="confirm-accept"]').click();
    await page
      .locator('[data-cy="account-passkey-password"] input')
      .fill(password);
    await page
      .locator('[data-cy="account-passkey-remove-password-confirm"]')
      .click();
    await expect(
      page.locator('[data-cy="account-passkey-set-password"]'),
    ).toBeVisible();
    await logout(page);

    await signInWithSavedPasskey(page);
    // The login page offers a saved passkey automatically. Turn that off so
    // the password form stays on screen for the rejected attempt.
    await authenticator.setAutomaticPresence(false);
    await logout(page);
    const rejected = await submitLogin(page, email, password);
    expect(rejected.status).toBe(401);
  });
});

async function fillRegister(
  page: Page,
  values: {
    firstname: string;
    lastname: string;
    email: string;
    emailConfirm: string;
    password?: string;
    passwordConfirm?: string;
  },
): Promise<void> {
  await page
    .locator('[data-cy="register-form-firstname"]')
    .fill(values.firstname);
  await page
    .locator('[data-cy="register-form-lastname"]')
    .fill(values.lastname);
  await page.locator('[data-cy="register-form-email"]').fill(values.email);
  await page
    .locator('[data-cy="register-form-email-confirm"]')
    .fill(values.emailConfirm);
  if (values.password !== undefined) {
    await fillPassword(page, 'register-form-password', values.password);
  }
  if (values.passwordConfirm !== undefined) {
    await fillPassword(
      page,
      'register-form-password-confirm',
      values.passwordConfirm,
    );
  }
}

const registerPassword = 'register-e2e-1';

/** Opens the activation mail and signs in with the password chosen at registration. */
async function activateFromMail(
  page: Page,
  offset: number,
  name: string,
  email: string,
  password: string,
): Promise<void> {
  const activatePath = mailPath(
    await waitForMailContaining(offset, name, 'activate-account#'),
    'activate-account',
  );
  await page.goto(activatePath);
  await page.locator('[data-cy="login-form-email"]').fill(email);
  await fillPassword(page, 'login-form-password', password);
  const loginResponsePromise = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname.endsWith('/api/activate-account') &&
      response.request().method() === 'POST',
  );
  await page.locator('[data-cy="login-form-submit"]').click();
  expect((await loginResponsePromise).status()).toBe(202);
  await expectSession(page);
}

async function register(
  page: Page,
  email: string,
  firstname = 'New',
  lastname = 'Climber',
): Promise<string> {
  await preparePage(page);
  await page.goto('/register');
  await fillRegister(page, {
    firstname,
    lastname,
    email,
    emailConfirm: email,
    password: registerPassword,
    passwordConfirm: registerPassword,
  });
  const responsePromise = waitForRegister(page);
  await page.locator('[data-cy="register-form-submit"]').click();
  expect((await responsePromise).status()).toBe(200);
  return registerPassword;
}

function waitForRegister(page: Page) {
  return page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      new URL(response.url()).pathname.endsWith('/api/users'),
  );
}

async function requestPasswordReset(page: Page, email: string): Promise<void> {
  await preparePage(page);
  await page.goto('/forgot-password');
  await page.locator('[data-cy="forgot-password-email"]').fill(email);
  await page.locator('[data-cy="forgot-password-submit"]').click();
}

async function changePassword(
  page: Page,
  oldPassword: string,
  newPassword: string,
): Promise<void> {
  await page.goto('/account');
  await page.locator('[data-cy="account-change-password"]').click();
  await fillPassword(page, 'change-password-old', oldPassword);
  await fillPassword(page, 'change-password-new', newPassword);
  await fillPassword(page, 'change-password-confirm', newPassword);
  await page.locator('[data-cy="change-password-submit"]').click();
  await expect(page.locator('[data-cy="change-password-submit"]')).toBeHidden();
}

async function enableEmailTwoFactor(page: Page): Promise<void> {
  await page.goto('/account');
  const offset = mailLogOffset();
  await page.locator('[data-cy="account-email-toggle"]').click();
  const code = mailCode(await waitForMailContaining(offset, 'member member'));
  await page.locator('[data-cy="account-email-code"]').fill(code);
  await page.locator('[data-cy="account-email-confirm"]').click();
  await expect(page.locator('[data-cy="account-email-toggle"]')).toHaveText(
    'Turn off',
  );
}

/**
 * Has a code for a sensitive account change mailed and types it into the
 * code field with this data-cy name.
 */
async function fillEmailedStepUpCode(page: Page, cy: string): Promise<void> {
  const offset = mailLogOffset();
  await page.locator(`[data-cy="${cy}-send"]`).click();
  const code = mailCode(await waitForMailContaining(offset, 'member member'));
  await page.locator(`[data-cy="${cy}"]`).fill(code);
}

/**
 * With email codes already on, starting and confirming the setup each need
 * an emailed code next to the password.
 */
async function enableAuthenticator(
  page: Page,
  password: string,
  emailCodesOn = false,
): Promise<string> {
  await page.goto('/account');
  await page.locator('[data-cy="account-totp-toggle"]').click();
  await page
    .locator('[data-cy="account-totp-enable-password"] input')
    .fill(password);
  if (emailCodesOn) {
    await fillEmailedStepUpCode(page, 'account-totp-enable-code');
  }
  await page.locator('[data-cy="account-totp-enable"]').click();
  const secret = (
    await page.locator('[data-cy="account-totp-secret"]').innerText()
  ).trim();
  await page.locator('[data-cy="account-totp-code"]').fill(totp(secret));
  if (emailCodesOn) {
    await fillEmailedStepUpCode(page, 'account-totp-confirm-code');
  }
  await page.locator('[data-cy="account-totp-confirm"]').click();
  await expect(page.locator('[data-cy="account-totp-toggle"]')).toHaveText(
    'Turn off',
  );
  return secret;
}

async function disableTwoFactor(
  page: Page,
  method: 'totp' | 'email',
  password: string,
  secret?: string,
): Promise<void> {
  await page.goto('/account');
  await page
    .locator(`[data-cy="account-${method}-toggle"]`)
    .click({ timeout: 10000 });
  await page
    .locator(`[data-cy="account-${method}-password"] input`)
    .fill(password, { timeout: 10000 });
  if (secret) {
    // The login just used the current code, so wait for the next one.
    await page
      .locator('[data-cy="account-totp-disable-code"]')
      .fill(await nextTotp(secret));
  } else {
    // Email codes are the only second factor left, so the password needs an emailed code.
    await fillEmailedStepUpCode(page, `account-${method}-disable-code`);
  }
  await page
    .locator(`[data-cy="account-${method}-disable"]`)
    .click({ timeout: 10000 });
  await expect(page.locator(`[data-cy="account-${method}-toggle"]`)).toHaveText(
    'Turn on',
  );
}

async function signInWithSavedPasskey(page: Page): Promise<void> {
  await preparePage(page);
  await page.goto('/login');
  const button = page.locator('[data-cy="login-form-passkey"]');
  try {
    await button.click({ timeout: 5000 });
  } catch {
    // A saved passkey can sign in from the email field before the button is used.
  }
  await expect(page).not.toHaveURL(/\/login/);
  await expectSession(page);
}

async function signInWithEmailedCode(
  page: Page,
  email: string,
  password: string,
  requestCode = false,
): Promise<void> {
  const offset = mailLogOffset();
  const result = await submitLogin(page, email, password);
  expect(result.message).toBe('LOGIN_TWO_FACTOR_REQUIRED');
  if (requestCode) {
    await page.locator('[data-cy="two-factor-email"]').click();
  }
  const code = mailCode(await waitForMailContaining(offset, 'member member'));
  await submitTwoFactorCode(page, code);
}

async function signInWithAuthenticator(
  page: Page,
  email: string,
  password: string,
  secret: string,
): Promise<void> {
  const result = await submitLogin(page, email, password);
  expect(result.message).toBe('LOGIN_TWO_FACTOR_REQUIRED');
  await submitTwoFactorCode(page, await nextTotp(secret));
}

async function submitTwoFactorCode(page: Page, code: string): Promise<void> {
  const responsePromise = page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      new URL(response.url()).pathname.endsWith('/api/login/two-factor'),
  );
  await page.locator('[data-cy="two-factor-code"]').fill(code);
  await page.locator('[data-cy="two-factor-submit"]').click();
  expect((await responsePromise).status()).toBe(202);
  await expectSession(page);
  await expect(page).not.toHaveURL(/\/login/);
}
