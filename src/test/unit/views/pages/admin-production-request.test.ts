import { describe, expect, test } from '@jest/globals';

import { env } from '../helpers/nunjucksEnv';

const request = {
  reference: 'AMP-7K2MHQ4D',
  status: 'Submitted',
  submitted: '8 September 2026',
  requester: { id: 5, name: 'Priya Shah', email: 'priya.shah@example.com' },
  organisation: 'Northshire Police, custody team',
  applicationId: 10,
  applicationName: 'Custody listings feed',
  apis: ['Court Schedule', 'Courthouse Reference Data'],
};
const answers = [
  { key: 'Go-live date', value: '1 December 2026' },
  { key: 'Expected call volume', value: 'Medium' },
  { key: 'Data request', value: 'Daily hearing lists' },
  { key: 'Proposed outputs', value: 'A morning production list' },
];

const render = (extra: Record<string, unknown> = {}) =>
  env.render('admin/production-request.njk', { request, answers, couldNotLoad: false, ...extra });

const keysIn = (html: string, id: string) => {
  const section = html.slice(html.indexOf(`id="${id}"`));
  const list = section.slice(0, section.indexOf('</dl>'));
  return [...list.matchAll(/<dt class="govuk-summary-list__key">\s*([^<]+?)\s*<\/dt>/g)].map(m => m[1]);
};

const itemsIn = (html: string, id: string) => {
  const section = html.slice(html.indexOf(`id="${id}"`));
  const list = section.slice(0, section.indexOf('</ul>'));
  return [...list.matchAll(/<li>\s*([^<]+?)\s*<\/li>/g)].map(m => m[1]);
};

describe('Admin production request page', () => {
  test('the_request_should_be_headed_by_reference_with_its_status_and_date', () => {
    const html = render();

    expect(html).toContain('<span class="govuk-caption-l">Production credentials request</span>');
    expect(html).toContain('<h1 class="govuk-heading-xl">AMP-7K2MHQ4D</h1>');
    expect(html).toMatch(/Status: <strong class="govuk-tag govuk-tag--blue"\s+id="request-status">\s*Submitted/);
    expect(html).toContain('Submitted 8 September 2026');
  });

  test('who_asked_should_list_the_requester_organisation_and_application', () => {
    const html = render();

    expect(html).toContain('<h2 class="govuk-heading-m">Who asked</h2>');
    expect(keysIn(html, 'request-who-asked')).toEqual(['Requested by', 'Organisation or team name', 'Application']);
    expect(html).toContain('<a class="govuk-link" href="/admin/users/5">Priya Shah</a><br>priya.shah@example.com');
    expect(html).toContain('<a class="govuk-link" href="/admin/applications/10">Custody listings feed</a>');
  });

  test('apis_in_this_request_should_name_every_api_the_request_is_for', () => {
    const html = render();

    expect(html).toContain('<h2 class="govuk-heading-m">APIs in this request</h2>');
    expect(itemsIn(html, 'request-apis')).toEqual(['Court Schedule', 'Courthouse Reference Data']);
  });

  test('a_request_for_no_apis_should_say_none', () => {
    const html = render({ request: { ...request, apis: [] } });

    expect(html).toContain('<p class="govuk-body" id="request-apis">None</p>');
  });

  test('an_organisation_type_should_be_listed_when_given', () => {
    const html = render({ request: { ...request, organisationType: 'HMCTS' } });

    expect(keysIn(html, 'request-who-asked')).toContain('Organisation');
  });

  test('their_answers_should_list_every_answer_in_order', () => {
    const html = render();

    expect(html).toContain('<h2 class="govuk-heading-m">Their answers</h2>');
    expect(keysIn(html, 'request-answers')).toEqual([
      'Go-live date',
      'Expected call volume',
      'Data request',
      'Proposed outputs',
    ]);
  });

  test('a_requester_or_application_that_is_gone_should_read_without_links', () => {
    const html = render({ request: { ...request, requester: undefined, applicationId: undefined } });

    expect(html).toContain('Not known');
    expect(html).not.toContain('href="/admin/users/');
    expect(html).not.toContain('href="/admin/applications/10"');
    expect(html).toContain('Custody listings feed');
  });

  test('the_breadcrumbs_should_lead_back_to_the_requests', () => {
    expect(render()).toContain('href="/admin/production-requests"');
  });

  test('an_unreachable_backend_should_say_the_request_could_not_be_loaded', () => {
    const html = render({ request: undefined, couldNotLoad: true });

    expect(html).toContain('This production credentials request could not be loaded just now.');
    expect(html).not.toContain('govuk-summary-list');
  });

  test('recording_a_decision_should_offer_every_outcome_and_a_message_to_the_requester', () => {
    const html = render({ canRecordDecision: true });

    expect(html).toContain('Record the decision');
    expect(html).toContain('value="APPROVED"');
    expect(html).toContain('value="MORE_INFORMATION_NEEDED"');
    expect(html).toContain('value="DECLINED"');
    expect(html).toContain('value="IN_REVIEW"');
    expect(html).toContain('Message to the requester');
    expect(html).toContain('Record decision and email Priya Shah');
  });

  test('the_decision_form_should_post_to_the_requests_own_address', () => {
    expect(render({ canRecordDecision: true })).toContain('action="/admin/production-requests/AMP-7K2MHQ4D"');
  });

  test('a_refused_decision_should_come_back_with_the_reason_and_what_was_chosen', () => {
    const html = render({
      canRecordDecision: true,
      decision: { decision: 'DECLINED', message: '' },
      errors: [{ name: 'decision-message', text: 'Tell the requester what you need or why you turned them down' }],
      errorFor: { 'decision-message': 'Tell the requester what you need or why you turned them down' },
    });

    expect(html).toContain('There is a problem');
    expect(html).toContain('href="#decision-message"');
    expect(html).toContain('value="DECLINED" checked');
  });

  test('a_recorded_decision_should_be_confirmed_on_the_page', () => {
    const html = render({ canRecordDecision: true, decided: true });

    expect(html).toContain('Decision recorded');
    expect(html).toContain('The requester has been emailed.');
    expect(html).toContain('id="decision-recorded"');
  });

  test('a_decision_that_could_not_be_recorded_should_say_nothing_has_changed', () => {
    const html = render({ request: undefined, couldNotRecord: true });

    expect(html).toContain(
      'The decision could not be recorded just now. Nothing has changed and nobody has been emailed.'
    );
    expect(html).not.toContain('Record the decision');
  });

  test('recording_a_decision_should_be_hidden_when_the_feature_is_off', () => {
    const html = render({ canRecordDecision: false });

    expect(html).not.toContain('Record the decision');
    expect(html).not.toContain('value="APPROVED"');
    expect(html).not.toContain('Message to the requester');
  });

  test('a_page_that_never_sets_the_flag_should_not_show_the_decision_form', () => {
    expect(render()).not.toContain('Record the decision');
  });
});
