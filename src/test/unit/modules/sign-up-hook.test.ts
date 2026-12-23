import express, { json } from 'express';
import request from 'supertest';

import { Logger } from '../../../main/modules/logging';
import { SIGN_UP_HOOK_PATH, SignUpHook, isAllowed } from '../../../main/modules/sign-up-hook';
import { signUpHookConfig } from '../../../main/modules/sign-up-hook/config';
import { verifiedApiCaller } from '../../../main/services/Entra';

let settings: Record<string, unknown> = {};

jest.mock('config', () => ({ get: (name: string) => settings[name.replace('signUpHook.', '')] }));
jest.mock('../../../main/services/Entra', () => ({ verifiedApiCaller: jest.fn() }));

const DOMAINS = ['hmcts.net', 'justice.gov.uk'];

describe('sign-up domain check', () => {
  test.each(['ada@hmcts.net', 'ADA@HMCTS.NET', 'ada@justice.gov.uk'])(
    'listed_domain_should_be_allowed_whatever_its_case_%s',
    email => {
      expect(isAllowed(email, DOMAINS)).toBe(true);
    }
  );

  test.each([
    'ada@example.com',
    'ada@evilhmcts.net',
    'ada@sub.hmcts.net',
    'ada@hmcts.net.example.com',
    'ada@hmcts.net@example.com',
    'hmcts.net',
    '@hmcts.net',
    'ada@',
    '',
    undefined,
  ])('anything_else_should_be_blocked_%s', email => {
    expect(isAllowed(email, DOMAINS)).toBe(false);
  });

  test('check_should_log_the_outcome_and_domain_but_never_the_address', async () => {
    const event = jest.spyOn(Logger.getLogger('sign-up-hook'), 'event').mockImplementation();
    jest.mocked(verifiedApiCaller).mockResolvedValue('99045fe1-7639-4a75-9d4a-577b6ca3810f');
    const app = express();
    new SignUpHook({ clientId: 'hook', allowedDomains: DOMAINS }).enableFor(app);
    app.use(json());

    await request(app)
      .post(SIGN_UP_HOOK_PATH)
      .set('Authorization', 'Bearer a-token')
      .send({
        data: { userSignUpInfo: { identities: [{ signInType: 'emailAddress', issuerAssignedId: 'ada@Example.com' }] } },
      })
      .expect(200);

    expect(event).toHaveBeenCalledWith('info', 'Sign-up blocked: domain "example.com"', {
      event: 'SIGN_UP_CHECKED',
      outcome: 'blocked',
      domain: 'example.com',
    });
    expect(JSON.stringify(event.mock.calls)).not.toContain('ada');
  });
});

describe('sign-up hook settings', () => {
  test('switched_off_hook_should_need_no_settings', () => {
    settings = { enabled: false };

    expect(signUpHookConfig()).toBeUndefined();
  });

  test('domains_should_be_trimmed_and_lower_cased', () => {
    settings = { enabled: true, clientId: 'hook', allowedDomains: ' HMCTS.net, justice.gov.uk ,' };

    expect(signUpHookConfig()).toEqual({ clientId: 'hook', allowedDomains: DOMAINS });
  });

  test('missing_client_id_should_stop_the_app_starting', () => {
    settings = { enabled: true, clientId: '', allowedDomains: 'hmcts.net' };

    expect(() => signUpHookConfig()).toThrow('SIGN_UP_HOOK_CLIENT_ID');
  });

  test('empty_domain_list_should_stop_the_app_starting', () => {
    settings = { enabled: true, clientId: 'hook', allowedDomains: ' , ' };

    expect(() => signUpHookConfig()).toThrow('SIGN_UP_HOOK_ALLOWED_DOMAINS');
  });
});
