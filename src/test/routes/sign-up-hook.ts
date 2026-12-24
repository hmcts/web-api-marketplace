import fs from 'node:fs';

import { expect } from 'chai';
import { Application } from 'express';
import { generateKeyPair } from 'jose';
import request from 'supertest';
import { parse } from 'yaml';

import { StubClaims, TokenOverrides } from '../stubs/entra';

import { stubEntra } from './helpers/entra';

const HOOK_PATH = '/entra/validate-email-domain';
const HOOK_CLIENT_ID = '11111111-1111-1111-1111-111111111111';
const ENTRA_CALLER = '99045fe1-7639-4a75-9d4a-577b6ca3810f';
const SETTINGS = {
  SIGN_UP_HOOK_CLIENT_ID: HOOK_CLIENT_ID,
};

describe('Entra asking whether a sign-up may continue', () => {
  let app: Application;

  beforeAll(() => {
    app = appWith(SETTINGS);
  });

  test('accepted_domain_should_continue', async () => {
    const res = await ask(signUpFrom('ada@hmcts.net'), await token()).expect(200);

    expect(res.body).to.deep.equal({
      data: {
        '@odata.type': 'microsoft.graph.onAttributeCollectionStartResponseData',
        actions: [{ '@odata.type': 'microsoft.graph.attributeCollectionStart.continueWithDefaultBehavior' }],
      },
    });
  });

  test.each(['hmcts.net', 'justice.gov.uk', 'digital.justice.gov.uk', 'scrumconnect.com'])(
    '%s_should_be_an_accepted_domain',
    async domain => {
      const res = await ask(signUpFrom(`ada@${domain}`), await token());

      expect(res.text).to.contain('continueWithDefaultBehavior');
    }
  );

  test('any_other_domain_should_show_the_block_page', async () => {
    const res = await ask(signUpFrom('ada@example.com'), await token()).expect(200);

    expect(res.body).to.deep.equal({
      data: {
        '@odata.type': 'microsoft.graph.onAttributeCollectionStartResponseData',
        actions: [
          {
            '@odata.type': 'microsoft.graph.attributeCollectionStart.showBlockPage',
            title: 'You cannot register with this email address',
            message:
              'Use a work email address from a government organisation, such as one ending in .gov.uk or hmcts.net. If you do not have one, contact the API Marketplace team.',
          },
        ],
      },
    });
  });

  test('email_should_be_found_under_the_type_microsoft_documents', async () => {
    const res = await ask(signUpFrom('ada@hmcts.net', 'email'), await token()).expect(200);

    expect(res.text).to.contain('continueWithDefaultBehavior');
  });

  test.each([{}, { data: { userSignUpInfo: { identities: [] } } }, signUpFrom('ada@hmcts.net', 'federated')])(
    'request_without_an_email_should_show_the_block_page',
    async body => {
      const res = await ask(body, await token()).expect(200);

      expect(res.text).to.contain('showBlockPage');
    }
  );

  test('call_without_a_token_should_be_refused', async () => {
    const res = await request(app).post(HOOK_PATH).send(signUpFrom('ada@hmcts.net'));

    expect(res.status).to.equal(401);
  });

  test.each<[string, TokenOverrides]>([
    ['another_audience', { aud: 'test-client' }],
    ['another_tenant', { iss: 'https://entra.example/other/v2.0' }],
    ['an_expired_token', { exp: Math.floor(Date.now() / 1000) - 120 }],
  ])('token_with_%s_should_be_refused', async (_reason, overrides) => {
    const res = await ask(signUpFrom('ada@hmcts.net'), await token(ENTRA_CALLER, overrides));

    expect(res.status).to.equal(401);
  });

  test('token_signed_by_someone_else_should_be_refused', async () => {
    const { privateKey } = await generateKeyPair('RS256');

    const res = await ask(signUpFrom('ada@hmcts.net'), await token(ENTRA_CALLER, { key: privateKey }));

    expect(res.status).to.equal(401);
  });

  test.each(['22222222-2222-2222-2222-222222222222', null])(
    'token_issued_to_app_%s_should_be_refused',
    async caller => {
      const res = await ask(signUpFrom('ada@hmcts.net'), await token(caller));

      expect(res.status).to.equal(401);
    }
  );

  test('body_should_not_be_read_until_the_caller_is_verified', async () => {
    const res = await request(app).post(HOOK_PATH).set('Content-Type', 'application/json').send('{not json');

    expect(res.status).to.equal(401);
  });

  test('malformed_body_from_a_verified_caller_should_be_a_bad_request', async () => {
    const res = await request(app)
      .post(HOOK_PATH)
      .set('Authorization', `Bearer ${await token()}`)
      .set('Content-Type', 'application/json')
      .send('{not json');

    expect(res.status).to.equal(400);
  });

  test.each([
    ['continue', 'ada@hmcts.net'],
    ['block', 'ada@example.com'],
  ])('%s_answer_should_match_the_example_in_the_spec', async (example, email) => {
    const spec = parse(fs.readFileSync('docs/validate-email-domain.openapi.yaml', 'utf8'));
    const { examples } = spec.paths[HOOK_PATH].post.responses['200'].content['application/json'];

    const res = await ask(signUpFrom(email), await token());

    expect(res.body).to.deep.equal(examples[example].value);
  });

  test('call_should_not_start_a_session', async () => {
    const res = await ask(signUpFrom('ada@hmcts.net'), await token()).expect(200);

    expect(res.headers['set-cookie']).to.equal(undefined);
  });

  test.each([HOOK_CLIENT_ID, ''])('environment_without_a_hook_should_refuse_a_token_for_"%s"', async aud => {
    const withoutHook = appWith({ SIGN_UP_HOOK_CLIENT_ID: '' });

    const res = await request(withoutHook)
      .post(HOOK_PATH)
      .set('Authorization', `Bearer ${await token(ENTRA_CALLER, { aud })}`)
      .send(signUpFrom('ada@hmcts.net'));

    expect(res.status).to.equal(401);
  });

  function ask(body: object, bearer: string) {
    return request(app).post(HOOK_PATH).set('Authorization', `Bearer ${bearer}`).send(body);
  }
});

function appWith(settings: Record<string, string>): Application {
  const saved = { ...process.env };
  Object.assign(process.env, settings);
  try {
    let app: Application | undefined;
    jest.isolateModules(() => {
      app = require('../../main/app').app;
    });
    return app as Application;
  } finally {
    Object.keys(settings).forEach(name => delete process.env[name]);
    Object.assign(process.env, saved);
  }
}

function signUpFrom(email: string, signInType = 'emailAddress'): object {
  return {
    type: 'microsoft.graph.authenticationEvent.attributeCollectionStart',
    data: {
      '@odata.type': 'microsoft.graph.onAttributeCollectionStartCalloutData',
      userSignUpInfo: {
        attributes: {},
        identities: [{ signInType, issuer: 'hmctsextsbox.onmicrosoft.com', issuerAssignedId: email }],
      },
    },
  };
}

function token(azp: string | null = ENTRA_CALLER, overrides: TokenOverrides = {}): Promise<string> {
  return stubEntra().idToken({ azp } as unknown as StubClaims, 'unused', { aud: HOOK_CLIENT_ID, ...overrides });
}
