import { Browser, Page } from '@playwright/test';
import { login } from './auth';

/**
 * Seeded accounts. Most come from server/tests/conftest.py
 * (fill_db_with_sample_data). The `e2e*` ones are added by
 * server/scripts/setup_e2e_db.py: auth.spec.ts changes the moderator's
 * password and toggles two-factor for the member, so specs that need a plain
 * moderator or member should use these instead.
 */
export const seededUsers = {
  superadmin: {
    email: 'superadmin@localcrag.invalid.org',
    password: 'superadmin',
    name: 'superadmin superadmin',
  },
  admin: {
    email: 'admin@localcrag.invalid.org',
    password: 'admin',
    name: 'admin admin',
  },
  moderator: {
    email: 'moderator@localcrag.invalid.org',
    password: 'moderator',
    name: 'moderator moderator',
  },
  member: {
    email: 'member@localcrag.invalid.org',
    password: 'member',
    name: 'member member',
  },
  user: {
    email: 'user@localcrag.invalid.org',
    password: 'user',
    name: 'user user',
  },
  e2eModerator: {
    email: 'e2e-moderator@localcrag.invalid.org',
    password: 'e2e-password',
    name: 'Mona Moderata',
  },
  e2eMember: {
    email: 'e2e-member@localcrag.invalid.org',
    password: 'e2e-password',
    name: 'Max Memberson',
  },
} as const;

export type SeededRole = keyof typeof seededUsers;

/** Logs in a seeded user. */
export async function loginAs(page: Page, role: SeededRole): Promise<void> {
  const { email, password } = seededUsers[role];
  await login(page, email, password);
}

/**
 * Opens a separate browser context for a second user, so two sessions can
 * act in the same test without sharing cookies.
 */
export async function pageForRole(
  browser: Browser,
  role: SeededRole,
): Promise<Page> {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
  });
  const page = await context.newPage();
  await loginAs(page, role);
  return page;
}
