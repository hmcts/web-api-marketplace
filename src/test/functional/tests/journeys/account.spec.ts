import { Page } from '@playwright/test';

import { expect, test } from '../../fixtures';
import { config } from '../../utils/config.utils';
import { gatewayResolves } from '../../utils/gateway';
import { signIn } from '../../utils/sign-in';

// Every project signs in as one user capped at 5 applications, and every journey writes to Entra,
// so they run serially in Chrome alone: two browsers at once only made Entra refuse concurrent writes.
const JOURNEY_PROJECTS = ['chrome'];
let appName: string;

async function deleteTestApplication(page: Page): Promise<void> {
  await page.goto('/account/applications');
  const link = page.getByRole('link', { name: appName });
  if ((await link.count()) === 0) {
    return;
  }
  await link.first().click();
  await page.getByRole('button', { name: 'Delete application' }).click();
  await page.getByRole('button', { name: 'Yes, delete application' }).click();
}

// A short code picks that API; a number picks that many from the top of the list.
async function createTestApplication(page: Page, api: string | number = 1): Promise<void> {
  await page.goto('/account/applications/new/details');
  await page.getByLabel('What is your application name?').fill(appName);
  await page.getByRole('button', { name: 'Continue' }).click();
  const apis = page.locator('input[name="apis"]');
  if (typeof api === 'string') {
    await apis.and(page.locator(`[value="${api}"]`)).check();
  } else {
    for (let i = 0; i < api; i++) {
      await apis.nth(i).check();
    }
  }
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Create application' }).click();
}

async function openTestApplication(page: Page): Promise<void> {
  await page.goto('/account/applications');
  await page.getByRole('link', { name: appName, exact: true }).click();
  await expect(page.locator('h1')).toHaveText(appName);
}

async function tokenRequestFor(page: Page, shortCode: string): Promise<{ url: string; scope: string }> {
  const curl = (await page.locator(`#token-request-${shortCode}`).textContent()) ?? '';
  const url = /--url\s+(\S+)/.exec(curl)?.[1];
  const scope = /scope=(\S+)/.exec(curl)?.[1];
  expect(url, `token URL for ${shortCode}`).toBeTruthy();
  expect(scope, `scope for ${shortCode}`).toBeTruthy();
  return { url: url!, scope: scope! };
}

function issuedByEntra(tokenUrl: string): boolean {
  const host = new URL(tokenUrl).hostname;
  return host.endsWith('login.microsoftonline.com') || host.endsWith('ciamlogin.com');
}

async function requestToken(
  page: Page,
  token: { url: string; scope: string },
  clientId: string,
  clientSecret: string
): Promise<{ status: number; body: Record<string, unknown> }> {
  const response = await page.request.post(token.url, {
    form: { grant_type: 'client_credentials', client_id: clientId, client_secret: clientSecret, scope: token.scope },
  });
  return { status: response.status(), body: (await response.json().catch(() => ({}))) as Record<string, unknown> };
}

test.describe('Signed in', () => {
  test.describe.configure({ mode: 'serial' });

  test.beforeEach(async ({ page }, testInfo) => {
    // Skipped outside Chrome on purpose: the journeys share one test user and write to Entra,
    // so running them in a second browser at the same time only makes Entra refuse the writes.
    test.skip(!JOURNEY_PROJECTS.includes(testInfo.project.name), 'Signed-in journeys run in chrome only');
    appName = `Web Functional ${testInfo.project.name}`;
    await signIn(page);
    await deleteTestApplication(page);
  });

  // Playwright runs afterEach for a test skipped in beforeEach, when appName is still unset.
  test.afterEach(async ({ page }, testInfo) => {
    if (testInfo.expectedStatus === 'skipped') {
      return;
    }
    await deleteTestApplication(page);
  });

  test('an_application_should_be_created_listed_and_deleted', { tag: '@a11y' }, async ({ page, axeUtils }) => {
    await page.goto('/account/applications/new');
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page.locator('h1')).toHaveText('Application details');
    await axeUtils.audit();
    await page.getByLabel('What is your application name?').fill(appName);
    await page.getByRole('button', { name: 'Continue' }).click();

    await expect(page.locator('h1')).toHaveText('Choose APIs');
    await axeUtils.audit();
    await page.locator('input[name="apis"]').first().check();
    await page.getByRole('button', { name: 'Continue' }).click();

    await expect(page.locator('h1')).toHaveText('Check your answers before creating your application');
    await axeUtils.audit();
    await page.getByRole('button', { name: 'Create application' }).click();

    await expect(page.locator('.govuk-panel__title')).toHaveText('Application created');
    await expect(page.locator('#client-id')).not.toBeEmpty();

    await page.goto('/account/applications');
    await expect(page.getByRole('link', { name: appName })).toBeVisible();

    await deleteTestApplication(page);
    await expect(page.getByRole('link', { name: appName })).toHaveCount(0);
  });

  test(
    'an_application_should_show_its_details_and_its_slc_key_should_return_try_it_now_scenarios',
    { tag: '@a11y' },
    async ({ page, axeUtils }) => {
      await createTestApplication(page, 'slc');
      await page.goto('/account/applications');
      await page.getByRole('link', { name: appName }).click();

      await expect(page.locator('h1')).toHaveText(appName);
      await expect(page.locator('#client-id')).not.toBeEmpty();
      await expect(page.locator('#masked-secret')).not.toBeEmpty();
      await expect(page.locator('#application-apis')).toBeVisible();
      await axeUtils.audit();

      await page.locator('#application-apis a[href$="/apis/slc"]').click();

      await expect(page.locator('#subscription-key-unavailable')).toHaveCount(0);
      await page.locator('#show-subscription-key summary').click();
      await expect(page.locator('#subscription-key')).not.toBeEmpty();
      await axeUtils.audit();

      // Only a real APIM gateway accepts the key; stack, preview and local keys are made up.
      const gateway = config.apiGatewayHost;
      if (gateway) {
        const key = (await page.locator('#subscription-key').innerText()).trim();
        const scenarios = () =>
          page.request.get(`https://${gateway}/amp/try/slc/scenarios`, {
            headers: { 'Ocp-Apim-Subscription-Key': key },
          });

        await expect.poll(async () => (await scenarios()).status(), { timeout: 30_000 }).toBe(200);
        const body = await (await scenarios()).json();
        expect(body.api).toBe('slc');
        expect(Array.isArray(body.scenarios)).toBe(true);
        expect(body.description).toContain('no Common Platform data is reachable');
      }
    }
  );

  // Nightly only, like every journey that waits minutes on Entra: a merge should not fail on a slow day there
  test(
    'access_to_an_application_with_two_apis_should_finish_being_set_up_however_often_access_is_checked',
    {
      tag: '@nightly',
    },
    async ({ page }) => {
      // Entra can take a couple of minutes to accept the role grants for a new application
      test.setTimeout(5 * 60_000);
      await createTestApplication(page, 2);
      await page.goto('/account/applications');
      await page.getByRole('link', { name: appName }).click();

      await expect
        .poll(
          async () => {
            if ((await page.locator('#access-granted').count()) > 0) {
              return true;
            }
            // The page's own retries remove the button once access is set up; a reload then shows it.
            const checkAccess = page.locator('#check-access');
            if (await checkAccess.isVisible()) {
              await checkAccess.click();
            } else {
              await page.reload();
            }
            await page.waitForLoadState();
            return (await page.locator('#access-granted').count()) > 0;
          },
          { timeout: 4 * 60_000, intervals: [15_000] }
        )
        .toBe(true);
      await expect(page.locator('#access-granted')).toHaveText('Set up');
    }
  );

  test('a_name_that_is_too_short_should_show_an_error', { tag: '@a11y' }, async ({ page, axeUtils }) => {
    await page.goto('/account/applications/new/details');
    await page.getByLabel('What is your application name?').fill('Short');
    await page.getByRole('button', { name: 'Continue' }).click();

    await expect(page.locator('.govuk-error-summary')).toContainText('There is a problem');
    await axeUtils.audit();
  });

  test('choosing_no_api_should_show_an_error', async ({ page }) => {
    await page.goto('/account/applications/new/details');
    await page.getByLabel('What is your application name?').fill(appName);
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByRole('button', { name: 'Continue' }).click();

    await expect(page.locator('.govuk-error-summary')).toContainText('There is a problem');
  });

  test(
    'production_credentials_should_be_requested_viewed_and_not_offered_again_for_an_application',
    { tag: '@a11y' },
    async ({ page, axeUtils }) => {
      await createTestApplication(page);

      await page.goto('/account/production-credentials');
      await expect(page.locator('h1')).toHaveText('Request production credentials');
      await axeUtils.audit();
      await page.getByRole('radio', { name: appName }).check();
      await page.getByRole('radio', { name: 'Other external organisation' }).check();
      await page.getByLabel('Team name (and organisation if external to HMCTS?)').fill('Web Functional Test Ltd');
      const goLive = new Date();
      goLive.setFullYear(goLive.getFullYear() + 1);
      await page.getByLabel('Day').fill(String(goLive.getDate()));
      await page.getByLabel('Month').fill(String(goLive.getMonth() + 1));
      await page.getByLabel('Year').fill(String(goLive.getFullYear()));
      await page.locator('input[name="call-volume"]').first().check();
      await page.locator('textarea').nth(0).fill('Court schedules for an automated functional test.');
      await page.getByLabel('Me/my immediate team only').check();
      await page.getByRole('radio', { name: 'No', exact: true }).check();
      await page.getByRole('button', { name: 'Continue' }).click();

      await expect(page.locator('h1')).toHaveText('Check your answers before submitting');
      await axeUtils.audit();
      await page.getByRole('button', { name: 'Accept and submit' }).click();

      await expect(page.locator('.govuk-panel__title')).toHaveText('Request submitted');
      const reference = (await page.locator('#confirmation-reference').innerText()).trim();
      expect(reference).toMatch(/^AMP-[A-HJ-NP-Z2-9]{8}$/);
      await axeUtils.audit();

      await page.getByRole('link', { name: 'View your request' }).click();
      await expect(page.locator('h1')).toHaveText(reference);
      await expect(page.locator('#request-status')).toHaveText('Submitted');
      const answers = page.locator('.govuk-summary-list');
      await expect(answers).toContainText(appName);
      await expect(answers).toContainText('Web Functional Test Ltd');
      await axeUtils.audit();

      await page.goto('/account/applications');
      await page.getByRole('link', { name: appName }).click();
      await expect(page.locator('#production-request')).toContainText(reference);

      await page.goto('/account/production-credentials');
      await expect(page.getByRole('radio', { name: appName })).toHaveCount(0);
    }
  );

  test(
    'a_production_request_answer_should_allow_2000_characters_and_refuse_2001',
    { tag: '@a11y' },
    async ({ page, axeUtils }) => {
      await createTestApplication(page);

      await page.goto('/account/production-credentials');
      await page.getByRole('radio', { name: appName }).check();
      await page.getByRole('radio', { name: 'Other external organisation' }).check();
      await page.getByLabel('Team name (and organisation if external to HMCTS?)').fill('Web Functional Test Ltd');
      const goLive = new Date();
      goLive.setFullYear(goLive.getFullYear() + 1);
      await page.getByLabel('Day').fill(String(goLive.getDate()));
      await page.getByLabel('Month').fill(String(goLive.getMonth() + 1));
      await page.getByLabel('Year').fill(String(goLive.getFullYear()));
      await page.locator('input[name="call-volume"]').first().check();
      await page.locator('textarea[name="data-request"]').fill('a'.repeat(2001));
      await page.getByLabel('Me/my immediate team only').check();
      await page.getByRole('radio', { name: 'No', exact: true }).check();
      await page.getByRole('button', { name: 'Continue' }).click();

      await expect(page.locator('.govuk-error-summary')).toContainText(
        'Your description must be 2000 characters or fewer'
      );
      await axeUtils.audit();

      await page.locator('textarea[name="data-request"]').fill('a'.repeat(2000));
      await page.getByRole('button', { name: 'Continue' }).click();
      await expect(page.locator('h1')).toHaveText('Check your answers before submitting');
    }
  );

  test(
    'adding_and_then_removing_an_api_on_an_existing_application_should_say_what_changed',
    { tag: '@a11y' },
    async ({ page, axeUtils }) => {
      await createTestApplication(page, 'slc');
      await openTestApplication(page);

      await page.locator('#change-apis').click();
      await expect(page.locator('h1')).toHaveText('Add or remove APIs');
      await axeUtils.audit();
      const apis = page.locator('input[name="apis"]');
      const other = apis.and(page.locator(':not([value="slc"])')).first();
      const added = (await other.getAttribute('value'))!;
      await other.check();
      await page.locator('#save-apis').click();

      await expect(page.locator('h1')).toHaveText(appName);
      await expect(page.locator('#main-content')).toContainText('APIs updated: 1 added, 0 removed');
      await page.locator(`#application-apis a[href$="/apis/${added}"]`).click();
      await expect(page.locator('#subscription-key-unavailable')).toHaveCount(0);

      await openTestApplication(page);
      await page.locator('#change-apis').click();
      await apis.and(page.locator(`[value="${added}"]`)).uncheck();
      await page.locator('#save-apis').click();

      await expect(page.locator('#main-content')).toContainText('APIs updated: 0 added, 1 removed');
      await expect(page.locator(`#application-apis a[href$="/apis/${added}"]`)).toHaveCount(0);
      await expect(page.locator('#application-apis a[href$="/apis/slc"]')).toBeVisible();
    }
  );

  test(
    'regenerating_the_secret_should_show_a_new_one_once_that_gets_a_token_while_the_old_one_is_refused',
    { tag: ['@a11y', '@nightly'] },
    async ({ page, axeUtils }) => {
      // Entra can take a few minutes to accept a new secret and to stop accepting the old one
      test.setTimeout(7 * 60_000);
      await createTestApplication(page, 'slc');
      const oldSecret = (await page.locator('#client-secret').innerText()).trim();
      await openTestApplication(page);
      const clientId = (await page.locator('#client-id').innerText()).trim();
      const token = await tokenRequestFor(page, 'slc');

      await page.locator('#regenerate-secret').click();
      await expect(page.locator('h1')).toHaveText('Regenerate client secret');
      await axeUtils.audit();
      await page.locator('#confirm-regenerate').click();

      const newSecret = (await page.locator('#client-secret').innerText()).trim();
      expect(newSecret).not.toBe(oldSecret);
      await axeUtils.audit();

      await page.reload();
      await expect(page.locator('#client-secret')).toHaveCount(0);

      // A local stack makes up "local~" secrets that Entra does not know
      if (issuedByEntra(token.url) && !oldSecret.startsWith('local~')) {
        await expect
          .poll(async () => (await requestToken(page, token, clientId, newSecret)).status, {
            timeout: 3 * 60_000,
            intervals: [10_000],
          })
          .toBe(200);
        await expect
          .poll(async () => (await requestToken(page, token, clientId, oldSecret)).status, {
            timeout: 3 * 60_000,
            intervals: [10_000],
          })
          .toBe(401);
      }
    }
  );

  test(
    'every_api_should_answer_try_it_now_with_the_applications_key_and_token',
    { tag: '@nightly' },
    async ({ page }) => {
      // Entra can take a few minutes to accept a new application
      test.setTimeout(8 * 60_000);
      const gateway = config.apiGatewayHost;
      test.skip(!gateway || !(await gatewayResolves(gateway)), 'Try It Now needs a real APIM gateway');

      await page.goto('/api-catalogue');
      await createTestApplication(
        page,
        await page.locator('#main-content a.govuk-link[href^="/api-catalogue/"]').count()
      );
      const secret = (await page.locator('#client-secret').innerText()).trim();
      await openTestApplication(page);
      const clientId = (await page.locator('#client-id').innerText()).trim();
      const shortCodes = await page
        .locator('#application-apis a[href*="/apis/"]')
        .evaluateAll(links => links.map(link => link.getAttribute('href')!.split('/').pop()!));
      expect(shortCodes.length).toBeGreaterThan(0);

      for (const shortCode of shortCodes) {
        await test.step(shortCode, async () => {
          await openTestApplication(page);
          const token = await tokenRequestFor(page, shortCode);
          await page.locator(`#application-apis a[href$="/apis/${shortCode}"]`).click();
          await page.locator('#show-subscription-key summary').click();
          const key = (await page.locator('#subscription-key').innerText()).trim();

          const getScenarios = () =>
            page.request.get(`https://${gateway}/amp/try/${shortCode}/scenarios`, {
              headers: { 'Ocp-Apim-Subscription-Key': key },
            });
          // A new subscription key takes a moment to be accepted
          await expect
            .poll(async () => (await getScenarios()).status(), { timeout: 60_000, intervals: [10_000] })
            .not.toBe(401);
          const scenarios = await getScenarios();
          expect.soft(scenarios.status(), `${shortCode} /scenarios`).toBe(200);
          if (scenarios.status() !== 200) {
            return;
          }
          const scenario = ((await scenarios.json()).scenarios as { request: string; status: number }[]).find(
            s => s.status === 200 && s.request.startsWith('GET ')
          );
          expect(scenario, `${shortCode} has a recorded GET that answers 200`).toBeTruthy();
          const url = `https://${gateway}/amp/try${scenario!.request.replace(/^GET /, '')}`;

          // A fresh token each time, so it carries the API's role once Entra has granted it
          await expect.soft
            .poll(
              async () => {
                const response = await requestToken(page, token, clientId, secret);
                if (response.status !== 200) {
                  return response.status;
                }
                const call = await page.request.get(url, {
                  headers: { 'Ocp-Apim-Subscription-Key': key, Authorization: `Bearer ${response.body.access_token}` },
                });
                return call.status();
              },
              { message: scenario!.request, timeout: 3 * 60_000, intervals: [15_000] }
            )
            .toBe(200);
        });
      }
    }
  );

  test('signing_out_should_end_the_session', async ({ page }) => {
    await page.goto('/account');
    await page.getByRole('button', { name: 'Sign out' }).click();

    const response = await page.request.get('/account', { maxRedirects: 0 });
    expect(response.headers()['location']).toBe('/sign-in');
  });
});
