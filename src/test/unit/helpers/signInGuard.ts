import { AppRequest } from '../../../main/interfaces/AppRequest';
import { mockRequest } from '../mocks/mockRequest';
import { mockResponse } from '../mocks/mockResponse';

const SIGNED_IN_USER = { id: 7, email: 'joe@example.com', name: 'Joe Bloggs' };

export const signedIn = (body: Record<string, unknown> = {}): AppRequest => {
  const req = mockRequest({}, { user: SIGNED_IN_USER as never });
  req.body = body;
  return req;
};

export const signedOut = (body: Record<string, unknown> = {}): AppRequest => {
  const req = mockRequest({});
  req.body = body;
  return req;
};

interface GuardedController {
  get(req: AppRequest, res: never): void;
  post(req: AppRequest, res: never): void | Promise<void>;
  submit(req: AppRequest, res: never): Promise<void>;
}

export function describeSignInGuard(create: () => GuardedController, completeBody: Record<string, unknown>): void {
  test('a_signed_out_visitor_should_be_redirected_away_from_the_form', () => {
    const res = mockResponse();

    create().get(signedOut(), res as never);

    expect(res.redirected).toBe('/sign-in');
    expect(res.view).toBeUndefined();
  });

  test('a_signed_out_visitor_should_not_be_able_to_submit_the_form', async () => {
    // The point of the guard: hiding the navigation link does not stop a POST.
    const res = mockResponse();

    await create().post(signedOut(completeBody), res as never);

    expect(res.redirected).toBe('/sign-in');
    expect(res.view).toBeUndefined();
    expect(res.statusCode).toBeUndefined();
  });

  test('a_signed_out_visitor_should_not_be_able_to_submit_checked_answers', async () => {
    const res = mockResponse();

    await create().submit(signedOut(completeBody), res as never);

    expect(res.redirected).toBe('/sign-in');
    expect(res.view).toBeUndefined();
  });
}
