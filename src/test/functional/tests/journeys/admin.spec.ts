import { expect, test } from '../../fixtures';
import { accountEmail, signIn } from '../../utils/sign-in';

test.describe('Admin, signed in', () => {
  test(
    'an_admin_should_be_offered_the_admin_tab_and_open_the_admin_page',
    { tag: '@a11y' },
    async ({ page, axeUtils }) => {
      await signIn(page, 'admin');

      await page.getByRole('link', { name: 'Admin', exact: true }).click();

      await expect(page.locator('h1')).toHaveText('Admin');
      await expect(page.locator('#counts-unavailable')).toHaveCount(0);
      await expect(page.locator('#count-users')).toBeVisible();
      await axeUtils.audit();
    }
  );

  test('an_admin_should_find_a_user_and_open_their_details', { tag: '@a11y' }, async ({ page, axeUtils }) => {
    await signIn(page, 'admin');
    const email = accountEmail('admin');

    await page.goto('/admin');
    await page.locator('#count-users').click();
    await expect(page.locator('h1')).toHaveText('Users');
    await axeUtils.audit();

    await page.getByLabel('Search by name or email').fill(email);
    await page.locator('#users-search').click();
    const row = page.locator('#users-table tbody tr', { hasText: email });
    await expect(row).toHaveCount(1);
    await row.getByRole('link').click();

    await expect(page.locator('.govuk-summary-list')).toContainText(email);
    await expect(page.locator('#user-unavailable')).toHaveCount(0);
    await axeUtils.audit();
  });

  test('an_admin_should_list_applications_and_open_one', { tag: '@a11y' }, async ({ page, axeUtils }) => {
    await signIn(page, 'admin');

    await page.goto('/admin');
    await page.locator('#count-applications').click();
    await expect(page.locator('h1')).toHaveText('Applications');
    await expect(page.locator('#applications-unavailable')).toHaveCount(0);
    await axeUtils.audit();
    test.skip((await page.locator('#applications-none').count()) > 0, 'No applications to open');

    const link = page.locator('#applications-table tbody tr td:first-child a').first();
    const name = (await link.innerText()).trim();
    await link.click();

    await expect(page.locator('h1')).toHaveText(name);
    await expect(page.locator('#client-id')).toBeVisible();
    await expect(page.locator('#production-credentials-request')).toBeVisible();
    await axeUtils.audit();
  });

  test('an_admin_should_list_production_requests_and_open_one', { tag: '@a11y' }, async ({ page, axeUtils }) => {
    await signIn(page, 'admin');

    await page.goto('/admin');
    await page.locator('#count-production-requests').click();
    await expect(page.locator('h1')).toHaveText('Production credentials requests');
    await expect(page.locator('#requests-unavailable')).toHaveCount(0);
    await axeUtils.audit();
    test.skip((await page.locator('#requests-table').count()) === 0, 'No production requests to open');

    const link = page.locator('#requests-table tbody tr td:first-child a').first();
    const reference = (await link.innerText()).trim();
    await link.click();

    await expect(page.locator('h1')).toHaveText(reference);
    await expect(page.locator('#request-status')).toBeVisible();
    await expect(page.locator('#request-who-asked')).toBeVisible();
    await expect(page.locator('#request-apis')).toBeVisible();
    await axeUtils.audit();
  });

  test('a_signed_in_user_without_the_admin_role_should_not_be_offered_the_admin_tab', async ({ page }) => {
    await signIn(page);

    await expect(page.getByRole('link', { name: 'Admin', exact: true })).toHaveCount(0);
  });

  test('a_signed_in_user_without_the_admin_role_should_be_told_the_admin_page_does_not_exist', async ({ page }) => {
    await signIn(page);

    const response = await page.goto('/admin');

    expect(response?.status()).toBe(404);
    await expect(page.locator('h1')).toHaveText('Page not found');
  });
});
