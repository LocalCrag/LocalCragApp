import { expect, Page } from '@playwright/test';
import path from 'path';

/** Sample portrait used by create/edit form specs. */
export const sampleImagePath = path.join(
  __dirname,
  '../fixtures/images/peter.jpeg',
);

/**
 * Stores cookie choices before Angular boots.
 * Version must match TRACKING_CONSENT_VERSION in tracking-consent.service.ts.
 */
export async function preparePage(page: Page): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem(
      'trackingConsent',
      JSON.stringify({
        version: 2,
        errorTracking: false,
        analytics: false,
      }),
    );
  });
}

/**
 * Chromium virtual authenticator for passkey signup and login.
 * Call before the first navigation that starts a WebAuthn ceremony.
 */
export async function installVirtualAuthenticator(page: Page): Promise<{
  authenticatorId: string;
  setAutomaticPresence: (enabled: boolean) => Promise<void>;
}> {
  const session = await page.context().newCDPSession(page);
  await session.send('WebAuthn.enable');
  const created = await session.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
  return {
    authenticatorId: created.authenticatorId,
    setAutomaticPresence: (enabled: boolean) =>
      session.send('WebAuthn.setAutomaticPresenceSimulation', {
        authenticatorId: created.authenticatorId,
        enabled,
      }),
  };
}

export async function fillPassword(
  page: Page,
  dataCy: string,
  value: string,
): Promise<void> {
  await page.locator(`[data-cy="${dataCy}"] input`).fill(value);
}

/**
 * Submits the login form and returns the JSON body.
 * A two-factor challenge has message LOGIN_TWO_FACTOR_REQUIRED and no session yet.
 */
export async function submitLogin(
  page: Page,
  email: string,
  password: string,
): Promise<{ message?: string; status: number }> {
  await preparePage(page);
  await page.goto('/login');
  await page.locator('[data-cy="login-form-email"]').fill(email);
  await fillPassword(page, 'login-form-password', password);

  const loginResponsePromise = page.waitForResponse(
    (response) =>
      response.url().includes('/api/login') &&
      !response.url().includes('/api/login/two-factor') &&
      response.request().method() === 'POST',
  );
  await page.locator('[data-cy="login-form-submit"]').click();
  const loginResponse = await loginResponsePromise;
  const body = (await loginResponse.json()) as { message?: string };
  return { ...body, status: loginResponse.status() };
}

/**
 * Logs in as the seeded admin via the login form.
 * Uses /login directly so we do not depend on navbar timing.
 */
export async function login(
  page: Page,
  email = 'admin@localcrag.invalid.org',
  password = 'admin',
): Promise<void> {
  const result = await submitLogin(page, email, password);
  expect(result.status).toBe(202);
  expect(result.message).not.toBe('LOGIN_TWO_FACTOR_REQUIRED');
  await expectSession(page);
  await expect(page).not.toHaveURL(/\/login/);
}

export async function logout(page: Page): Promise<void> {
  const button = page.locator('[data-cy="auth-menu-button"]');
  const item = page.locator('[data-cy="auth-menu-logout"]');
  // The header slides off screen while the page is scrolled down.
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(button).toBeInViewport();
  await button.click();
  // Start both waits before the click. With a saved passkey and a virtual authenticator
  // that approves on its own, the login page can sign the user in again right away and
  // move on, so the page may have left /login by the time a later URL check runs.
  const loggedOut = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname.endsWith('/api/logout') &&
      response.request().method() === 'POST',
  );
  const reachedLogin = page.waitForURL(/\/login/, { waitUntil: 'commit' });
  await item.click();
  expect((await loggedOut).status()).toBe(200);
  await reachedLogin;
}

export async function expectSession(page: Page): Promise<void> {
  const cookies = await page.context().cookies();
  expect(cookies.some((cookie) => cookie.name === 'lc_session')).toBeTruthy();
  expect(cookies.some((cookie) => cookie.name === 'lc_csrf')).toBeTruthy();
}

export async function expectNoSession(page: Page): Promise<void> {
  const cookies = await page.context().cookies();
  expect(cookies.some((cookie) => cookie.name === 'lc_session')).toBeFalsy();
}

/** Ignore benign ResizeObserver noise from PrimeNG / browser. */
export function ignoreResizeObserverErrors(page: Page): void {
  page.on('pageerror', (err) => {
    if (
      err.message.includes(
        'ResizeObserver loop completed with undelivered notifications',
      )
    ) {
      return;
    }
    // Other page errors are still reported via Playwright's default handling.
    console.warn(`pageerror: ${err.message}`);
  });
}
