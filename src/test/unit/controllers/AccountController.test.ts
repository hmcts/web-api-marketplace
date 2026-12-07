import AccountController from '../../../main/controllers/AccountController';
import { mockRequest } from '../mocks/mockRequest';
import { mockResponse } from '../mocks/mockResponse';

jest.mock('../../../main/services/ProductionRequests', () => ({ listProductionRequests: jest.fn() }));

const { listProductionRequests } = require('../../../main/services/ProductionRequests');

const content = { heading: 'Your account', signOutButton: 'Sign out' };

const user = { id: 1, email: 'joe@example.com', name: 'Joe Bloggs' };

const request = { reference: 'AMP-ABCD2345', status: 'SUBMITTED', submittedAt: '2026-09-03T11:02:51' };

describe('AccountController', () => {
  beforeEach(() => {
    (listProductionRequests as jest.Mock).mockReset();
    (listProductionRequests as jest.Mock).mockResolvedValue([]);
  });

  test('a_signed_out_visitor_should_be_redirected_to_sign_in', async () => {
    const res = mockResponse();

    await new AccountController().get(mockRequest({ account: content }), res);

    expect(res.redirected).toBe('/sign-in');
    expect(res.view).toBeUndefined();
    expect(listProductionRequests).not.toHaveBeenCalled();
  });

  test('a_signed_in_user_should_see_the_account_page_with_their_details', async () => {
    const res = mockResponse();

    await new AccountController().get(mockRequest({ account: content }, { user }), res);

    expect(res.view).toBe('account');
    expect(res.data?.user).toEqual(user);
    expect(res.data?.myRequests).toEqual([]);
    expect(res.data?.couldNotLoad).toBe(false);
  });

  test('production_requests_should_be_listed_newest_first_and_linked', async () => {
    (listProductionRequests as jest.Mock).mockResolvedValue([
      request,
      { reference: 'AMP-EFGH6789', status: 'IN_REVIEW', submittedAt: '2026-09-04T09:00:00' },
    ]);
    const res = mockResponse();

    await new AccountController().get(mockRequest({ account: content }, { user: user as never }), res);

    const listed = res.data?.myRequests as { reference: string; href?: string; status: string }[];
    expect(listed.map(item => item.reference)).toEqual(['AMP-EFGH6789', 'AMP-ABCD2345']);
    expect(listed[0]).toMatchObject({ href: '/account/production-credentials/AMP-EFGH6789', status: 'In review' });
  });

  test('the_submission_date_should_be_readable_rather_than_a_timestamp', async () => {
    (listProductionRequests as jest.Mock).mockResolvedValue([request]);
    const res = mockResponse();

    await new AccountController().get(mockRequest({ account: content }, { user }), res);

    expect((res.data?.myRequests as unknown as { submittedOn: string }[])[0].submittedOn).toBe('3 September 2026');
  });

  test('an_unreadable_date_should_be_passed_through_rather_than_shown_as_invalid', async () => {
    (listProductionRequests as jest.Mock).mockResolvedValue([{ ...request, submittedAt: 'not a date' }]);
    const res = mockResponse();

    await new AccountController().get(mockRequest({ account: content }, { user }), res);

    expect((res.data?.myRequests as unknown as { submittedOn: string }[])[0].submittedOn).toBe('not a date');
  });

  test('a_backend_that_cannot_list_production_requests_should_say_so', async () => {
    // Having submitted nothing and being unable to find out are different things, and
    // only one of them is the user's own doing.
    (listProductionRequests as jest.Mock).mockRejectedValue(new Error('connect ECONNREFUSED'));
    const res = mockResponse();

    await new AccountController().get(mockRequest({ account: content }, { user: user as never }), res);

    expect(res.data?.couldNotLoad).toBe(true);
  });
});
