import axios from 'axios';

import {
  getAdminProductionRequest,
  listAdminProductionRequests,
  recordAdminProductionDecision,
  validateDecision,
} from '../../../main/services/AdminProductionRequests';
import { Owner } from '../../../main/services/Applications';

jest.mock('axios');

const mockedRequest = axios.request as jest.MockedFunction<typeof axios.request>;

const ADMIN: Owner = { oid: 'aaaaaaaa-1111-2222-3333-444444444444', userReference: 'user001' };

const rejection = (status: number) => Object.assign(new Error(`status ${status}`), { response: { status } });

describe('AdminProductionRequests', () => {
  beforeEach(() => mockedRequest.mockReset());

  test('listing_should_get_admin_production_requests', async () => {
    mockedRequest.mockResolvedValue({ data: [{ reference: 'AMP-7K2MHQ4D' }] });

    await expect(listAdminProductionRequests(ADMIN)).resolves.toEqual([{ reference: 'AMP-7K2MHQ4D' }]);

    const request = mockedRequest.mock.calls[0][0];
    expect(request.method).toBe('GET');
    expect(request.url).toBe('/admin/production-requests');
  });

  test('one_request_should_be_read_by_reference', async () => {
    mockedRequest.mockResolvedValue({ data: { reference: 'AMP-7K2MHQ4D', apis: [] } });

    await expect(getAdminProductionRequest(ADMIN, 'AMP-7K2MHQ4D')).resolves.toMatchObject({
      reference: 'AMP-7K2MHQ4D',
    });
    expect(mockedRequest.mock.calls[0][0].url).toBe('/admin/production-requests/AMP-7K2MHQ4D');
  });

  test('one_request_should_be_undefined_when_the_backend_does_not_know_it', async () => {
    mockedRequest.mockRejectedValue(rejection(404));

    await expect(getAdminProductionRequest(ADMIN, 'AMP-NOTHERE1')).resolves.toBeUndefined();
  });

  test('a_refusal_should_be_undefined_for_both_calls', async () => {
    mockedRequest.mockRejectedValue(rejection(403));

    await expect(listAdminProductionRequests(ADMIN)).resolves.toBeUndefined();
    await expect(getAdminProductionRequest(ADMIN, 'AMP-7K2MHQ4D')).resolves.toBeUndefined();
  });

  test('any_other_failure_should_be_thrown', async () => {
    mockedRequest.mockRejectedValue(rejection(500));

    await expect(listAdminProductionRequests(ADMIN)).rejects.toThrow();
    await expect(getAdminProductionRequest(ADMIN, 'AMP-7K2MHQ4D')).rejects.toThrow();
  });

  test('recording_a_decision_should_post_it_to_the_decision_endpoint', async () => {
    mockedRequest.mockResolvedValue({ data: { reference: 'AMP-7K2MHQ4D', status: 'APPROVED' } });

    await expect(
      recordAdminProductionDecision(ADMIN, 'AMP-7K2MHQ4D', { decision: 'APPROVED', message: '  Looks fine.  ' })
    ).resolves.toMatchObject({ status: 'APPROVED' });

    const request = mockedRequest.mock.calls[0][0];
    expect(request.method).toBe('POST');
    expect(request.url).toBe('/admin/production-requests/AMP-7K2MHQ4D/decision');
    expect(request.data).toEqual({ decision: 'APPROVED', message: 'Looks fine.' });
  });

  test('recording_a_decision_with_no_message_should_send_null_rather_than_an_empty_string', async () => {
    mockedRequest.mockResolvedValue({ data: { reference: 'AMP-7K2MHQ4D', status: 'APPROVED' } });

    await recordAdminProductionDecision(ADMIN, 'AMP-7K2MHQ4D', { decision: 'APPROVED', message: '   ' });

    expect(mockedRequest.mock.calls[0][0].data).toEqual({ decision: 'APPROVED', message: null });
  });

  test('recording_a_decision_on_a_request_the_backend_does_not_know_should_be_undefined', async () => {
    mockedRequest.mockRejectedValue(rejection(404));

    await expect(
      recordAdminProductionDecision(ADMIN, 'AMP-NOTHERE1', { decision: 'APPROVED', message: '' })
    ).resolves.toBeUndefined();
  });

  test('choosing_nothing_should_be_refused_before_the_backend_is_called', () => {
    expect(validateDecision({ decision: '', message: '' })).toEqual([{ name: 'decision', text: 'Select a decision' }]);
    expect(validateDecision({ decision: 'SUBMITTED', message: '' })).toHaveLength(1);
  });

  test('turning_somebody_down_or_asking_for_more_should_need_a_message', () => {
    expect(validateDecision({ decision: 'DECLINED', message: '  ' })).toEqual([
      { name: 'decision-message', text: 'Tell the requester what you need or why you turned them down' },
    ]);
    expect(validateDecision({ decision: 'MORE_INFORMATION_NEEDED', message: '' })).toHaveLength(1);
    expect(validateDecision({ decision: 'DECLINED', message: 'Too broad.' })).toEqual([]);
  });

  test('approving_or_starting_a_review_should_not_need_a_message', () => {
    expect(validateDecision({ decision: 'APPROVED', message: '' })).toEqual([]);
    expect(validateDecision({ decision: 'IN_REVIEW', message: '' })).toEqual([]);
  });

  test('a_message_past_the_backend_limit_should_be_refused', () => {
    expect(validateDecision({ decision: 'APPROVED', message: 'x'.repeat(2001) })).toEqual([
      { name: 'decision-message', text: 'Message must be 2000 characters or fewer' },
    ]);
    expect(validateDecision({ decision: 'APPROVED', message: 'x'.repeat(2000) })).toEqual([]);
  });
});
