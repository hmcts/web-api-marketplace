import { BrowserContext, Page, expect, test } from '@playwright/test';

import { EntraSignInPage } from '../page-objects/pages/entra-sign-in.po';

import { config } from './config.utils';

export type TestAccount = 'user' | 'admin';

// Kept apart from the users people sign in as by hand; the admin holds the amp_admin app role.
const MOCK_USERNAMES: Record<TestAccount, string> = {
  user: 'functional@amp.com',
  admin: 'functional-admin@amp.com',
};

type Cookies = Awaited<ReturnType<BrowserContext['cookies']>>;

// A worker runs its tests one at a time, so each account's session is safe to reuse.
const sessions = new Map<TestAccount, Cookies>();

export async function signIn(page: Page, account: TestAccount = 'user'): Promise<void> {
  if (await reuseSession(page, account)) {
    return;
  }

  const signInPage = await page.request.get('/sign-in', { maxRedirects: 0 });
  test.skip(signInPage.status() === 503, 'Sign in is not available in this environment');

  if (isEntraExternalId(signInPage.headers()['location'])) {
    const credentials = config.accounts[account];
    test.skip(!credentials, `No ${account} test account is set for this environment`);
    await page.goto('/sign-in');
    await new EntraSignInPage(page).signIn(credentials!.email, credentials!.password);
  } else {
    await page.goto('/sign-in');
    await page.locator('input[name="username"]').fill(MOCK_USERNAMES[account]);
    await page.locator('input[type="submit"]').click();
  }

  await expect(page.locator('h1')).toContainText('Your account');
  sessions.set(account, await page.context().cookies());
}

async function reuseSession(page: Page, account: TestAccount): Promise<boolean> {
  const cookies = sessions.get(account);
  if (!cookies) {
    return false;
  }
  await page.context().addCookies(cookies);
  await page.goto('/account');
  if (
    new URL(page.url()).pathname === '/account' &&
    (await page.locator('h1').textContent())?.includes('Your account')
  ) {
    return true;
  }
  sessions.delete(account);
  await page.context().clearCookies();
  return false;
}

export function accountEmail(account: TestAccount): string {
  return config.accounts[account]?.email ?? MOCK_USERNAMES[account];
}

function isEntraExternalId(location: string | undefined): boolean {
  if (!location) {
    return false;
  }
  try {
    return new URL(location).hostname.endsWith('.ciamlogin.com');
  } catch {
    return false;
  }
}
