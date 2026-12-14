import { expect } from 'chai';
import request from 'supertest';

import * as features from '../../main/services/Features';

import { createdApplication, newAgent, testServer } from './helpers/consumer';
import { claimsFor, signInThroughEntra, stubEntra } from './helpers/entra';

const ADMIN = claimsFor('admin@example.com', 'Ada Admin');
const USER = claimsFor('joe@example.com', 'Joe Bloggs');

const signedInAs = async (claims: typeof ADMIN) => {
  const agent = newAgent();
  await signInThroughEntra(agent, claims);
  return agent;
};

describe('The admin tab', () => {
  beforeEach(() => stubEntra().admins.add(ADMIN.oid));
  afterEach(() => stubEntra().reset());

  test('an_admin_should_see_the_admin_tab', async () => {
    const agent = await signedInAs(ADMIN);

    await agent.get('/').expect(res => expect(res.text).to.contain('href="/admin"'));
  });

  test('a_user_should_not_see_the_admin_tab', async () => {
    const agent = await signedInAs(USER);

    await agent.get('/').expect(res => expect(res.text).to.not.contain('href="/admin"'));
  });

  test('a_signed_out_visitor_should_not_see_the_admin_tab', async () => {
    await request(testServer())
      .get('/')
      .expect(res => expect(res.text).to.not.contain('href="/admin"'));
  });

  test('an_admin_should_reach_the_admin_page', async () => {
    const agent = await signedInAs(ADMIN);

    await agent.get('/admin').expect(res => {
      expect(res.status).to.equal(200);
      expect(res.text).to.contain('<h1 class="govuk-heading-xl">Admin</h1>');
    });
  });

  test('a_user_should_be_told_the_admin_page_is_not_found', async () => {
    const agent = await signedInAs(USER);

    await agent.get('/admin').expect(res => expect(res.status).to.equal(404));
  });

  test('a_signed_out_visitor_should_be_sent_to_sign_in', async () => {
    await request(testServer())
      .get('/admin')
      .expect(res => {
        expect(res.status).to.equal(302);
        expect(res.headers.location).to.equal('/sign-in');
      });
  });
});

describe('The registered users page', () => {
  beforeEach(() => stubEntra().admins.add(ADMIN.oid));
  afterEach(() => stubEntra().reset());

  test('an_admin_should_see_the_registered_users', async () => {
    await signedInAs(USER);
    const agent = await signedInAs(ADMIN);
    const adminId = stubEntra().savedUsers.get(ADMIN.oid)?.id;

    await agent.get('/admin/users').expect(res => {
      expect(res.status).to.equal(200);
      expect(res.text).to.contain('<h1 class="govuk-heading-xl">Users</h1>');
      expect(res.text).to.contain(`href="/admin/users/${adminId}"`);
      expect(res.text).to.contain('joe@example.com');
    });
  });

  test('admin_calls_should_carry_the_signed_in_admins_token', async () => {
    const agent = await signedInAs(ADMIN);

    await agent.get('/admin/users').expect(res => expect(res.status).to.equal(200));
    expect(stubEntra().lastBackendAuthorization).to.match(/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/);
  });

  test('a_user_should_be_told_the_users_page_is_not_found', async () => {
    const agent = await signedInAs(USER);

    await agent.get('/admin/users').expect(res => expect(res.status).to.equal(404));
  });

  test('an_admin_should_see_one_user', async () => {
    await signedInAs(USER);
    const agent = await signedInAs(ADMIN);
    const joeId = stubEntra().savedUsers.get(USER.oid)?.id;

    await agent.get(`/admin/users/${joeId}`).expect(res => {
      expect(res.status).to.equal(200);
      expect(res.text).to.contain('<h1 class="govuk-heading-xl">Joe Bloggs</h1>');
      expect(res.text).to.contain('Production credentials requests');
    });
  });

  test('a_user_should_be_told_a_user_page_is_not_found', async () => {
    const agent = await signedInAs(USER);
    const joeId = stubEntra().savedUsers.get(USER.oid)?.id;

    await agent.get(`/admin/users/${joeId}`).expect(res => expect(res.status).to.equal(404));
  });

  test('an_unknown_user_should_be_not_found', async () => {
    const agent = await signedInAs(ADMIN);

    await agent.get('/admin/users/999').expect(res => expect(res.status).to.equal(404));
  });

  test('an_admin_whose_role_was_removed_in_entra_should_be_told_both_pages_are_not_found_after_a_refresh', async () => {
    stubEntra().tokenLifetime = '60s';
    const agent = await signedInAs(ADMIN);
    const adminId = stubEntra().savedUsers.get(ADMIN.oid)?.id;
    stubEntra().admins.delete(ADMIN.oid);

    await agent.get('/admin/users').expect(res => expect(res.status).to.equal(404));
    await agent.get(`/admin/users/${adminId}`).expect(res => expect(res.status).to.equal(404));
  });

  test.each(['/admin/users', '/admin/users/1'])(
    'a_signed_out_visitor_should_be_sent_to_sign_in_from_%s',
    async path => {
      await request(testServer())
        .get(path)
        .expect(res => {
          expect(res.status).to.equal(302);
          expect(res.headers.location).to.equal('/sign-in');
        });
    }
  );
});

describe('The applications pages', () => {
  beforeEach(() => stubEntra().admins.add(ADMIN.oid));
  afterEach(() => stubEntra().reset());

  test('an_admin_should_see_the_applications_page', async () => {
    const agent = await signedInAs(ADMIN);

    await agent.get('/admin/applications').expect(res => {
      expect(res.status).to.equal(200);
      expect(res.text).to.contain('<h1 class="govuk-heading-xl">Applications</h1>');
    });
  });

  test('the_admin_page_should_link_the_applications_count', async () => {
    const agent = await signedInAs(ADMIN);

    await agent.get('/admin').expect(res => expect(res.text).to.contain('href="/admin/applications"'));
  });

  test('a_user_should_be_told_the_applications_pages_are_not_found', async () => {
    const agent = await signedInAs(USER);

    await agent.get('/admin/applications').expect(res => expect(res.status).to.equal(404));
    await agent.get('/admin/applications/1').expect(res => expect(res.status).to.equal(404));
  });

  test('an_unknown_application_should_be_not_found', async () => {
    const agent = await signedInAs(ADMIN);

    await agent.get('/admin/applications/999').expect(res => expect(res.status).to.equal(404));
  });

  test.each(['/admin/applications', '/admin/applications/1'])(
    'a_signed_out_visitor_should_be_sent_to_sign_in_from_%s',
    async path => {
      await request(testServer())
        .get(path)
        .expect(res => {
          expect(res.status).to.equal(302);
          expect(res.headers.location).to.equal('/sign-in');
        });
    }
  );

  test('an_admin_page_should_carry_the_build_it_is_running', async () => {
    const agent = await signedInAs(ADMIN);

    await agent.get('/admin').expect(res => {
      expect(res.text).to.contain('name="build:web"');
      expect(res.text).to.contain('name="build:service"');
    });
  });

  test('a_page_outside_admin_should_carry_no_build', async () => {
    const agent = await signedInAs(ADMIN);

    await agent.get('/').expect(res => expect(res.text).to.not.contain('name="build:'));
  });
});

describe('The production requests pages', () => {
  beforeEach(() => stubEntra().admins.add(ADMIN.oid));
  afterEach(() => stubEntra().reset());

  test('an_admin_should_see_the_production_requests_page', async () => {
    const agent = await signedInAs(ADMIN);

    await agent.get('/admin/production-requests').expect(res => {
      expect(res.status).to.equal(200);
      expect(res.text).to.contain('<h1 class="govuk-heading-xl">Production credentials requests</h1>');
      expect(res.text).to.contain('0 requests.');
    });
  });

  test('the_admin_page_should_link_the_production_requests_count', async () => {
    const agent = await signedInAs(ADMIN);

    await agent.get('/admin').expect(res => expect(res.text).to.contain('href="/admin/production-requests"'));
  });

  test('a_user_should_be_told_the_production_requests_pages_are_not_found', async () => {
    const agent = await signedInAs(USER);

    await agent.get('/admin/production-requests').expect(res => expect(res.status).to.equal(404));
    await agent.get('/admin/production-requests/AMP-ABCD2345').expect(res => expect(res.status).to.equal(404));
  });

  test('an_unknown_production_request_should_be_not_found', async () => {
    const agent = await signedInAs(ADMIN);

    await agent.get('/admin/production-requests/AMP-NOTHERE1').expect(res => expect(res.status).to.equal(404));
  });

  test('a_signed_out_visitor_should_be_sent_to_sign_in_from_the_production_requests_page', async () => {
    await request(testServer())
      .get('/admin/production-requests')
      .expect(res => {
        expect(res.status).to.equal(302);
        expect(res.headers.location).to.equal('/sign-in');
      });
  });
});

describe('Recording a decision', () => {
  beforeEach(() => {
    stubEntra().admins.add(ADMIN.oid);
    jest.spyOn(features, 'recordDecisionEnabled').mockReturnValue(true);
  });

  afterEach(() => {
    stubEntra().reset();
    jest.restoreAllMocks();
  });

  test('an_admin_should_record_a_decision_and_see_it_on_the_request', async () => {
    const reference = await submittedRequest();
    const admin = await signedInAs(ADMIN);

    await admin.get(`/admin/production-requests/${reference}`).expect(res => {
      expect(res.status).to.equal(200);
      expect(res.text).to.contain(`action="/admin/production-requests/${reference}"`);
    });

    await admin
      .post(`/admin/production-requests/${reference}`)
      .type('form')
      .send({ decision: 'APPROVED', 'decision-message': 'Looks fine.' })
      .expect(res => {
        expect(res.status).to.equal(302);
        expect(res.headers.location).to.equal(`/admin/production-requests/${reference}?decided`);
      });

    await admin.get(`/admin/production-requests/${reference}?decided`).expect(res => {
      expect(res.text).to.contain('Decision recorded');
      expect(res.text).to.contain('Approved');
    });
  });

  test('a_decision_the_backend_would_refuse_should_come_back_on_the_form', async () => {
    const reference = await submittedRequest();
    const admin = await signedInAs(ADMIN);

    await admin
      .post(`/admin/production-requests/${reference}`)
      .type('form')
      .send({ decision: 'DECLINED', 'decision-message': '   ' })
      .expect(res => {
        expect(res.status).to.equal(400);
        expect(res.text).to.contain('Tell the requester what you need or why you turned them down');
        expect(res.text).to.contain('value="DECLINED" checked');
      });

    await admin.get(`/admin/production-requests/${reference}`).expect(res => expect(res.text).to.contain('Submitted'));
  });

  test('a_user_should_not_be_able_to_record_a_decision', async () => {
    const reference = await submittedRequest();
    const user = await signedInAs(USER);

    await user
      .post(`/admin/production-requests/${reference}`)
      .type('form')
      .send({ decision: 'APPROVED' })
      .expect(res => expect(res.status).to.equal(404));
  });

  test('a_signed_out_visitor_should_be_sent_to_sign_in_rather_than_record_a_decision', async () => {
    await request(testServer())
      .post('/admin/production-requests/AMP-ABCD2345')
      .type('form')
      .send({ decision: 'APPROVED' })
      .expect(res => {
        expect(res.status).to.equal(302);
        expect(res.headers.location).to.equal('/sign-in');
      });
  });

  test('a_decision_on_a_request_nobody_holds_should_be_not_found', async () => {
    const admin = await signedInAs(ADMIN);

    await admin
      .post('/admin/production-requests/AMP-NOTHERE1')
      .type('form')
      .send({ decision: 'APPROVED' })
      .expect(res => expect(res.status).to.equal(404));
  });

  test('the_form_should_be_refused_where_the_feature_is_off', async () => {
    jest.spyOn(features, 'recordDecisionEnabled').mockReturnValue(false);
    const reference = await submittedRequest();
    const admin = await signedInAs(ADMIN);

    await admin.get(`/admin/production-requests/${reference}`).expect(res => {
      expect(res.text).to.not.contain('Record the decision');
    });
    await admin
      .post(`/admin/production-requests/${reference}`)
      .type('form')
      .send({ decision: 'APPROVED' })
      .expect(res => expect(res.status).to.equal(404));
  });
});

/** A production request submitted through the consumer journey, as an admin would find one. */
async function submittedRequest(): Promise<string> {
  const consumer = await signedInAs(USER);

  const id = await createdApplication(consumer);

  await consumer
    .post('/account/production-credentials')
    .type('form')
    .send({
      application: id,
      'organisation-type': 'external',
      organisation: 'Analytical Engines Ltd',
      'go-live-day': '1',
      'go-live-month': '4',
      'go-live-year': String(new Date().getFullYear() + 1),
      'call-volume': 'medium',
      'data-request': 'Hearing outcomes, used with court listings.',
      'data-recipients': ['own-team'],
      'data-combined': 'no',
    })
    .expect(302);
  const confirmation = await consumer.post('/account/production-credentials/check-answers').expect(200);
  const reference = /id="confirmation-reference">(AMP-[A-Z2-9]{8})</.exec(confirmation.text)?.[1] as string;

  expect(reference, 'the consumer journey should end on a reference').to.be.a('string');
  return reference;
}
