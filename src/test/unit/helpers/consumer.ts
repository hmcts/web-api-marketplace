import { SessionData } from 'express-session';

import { AppRequest } from '../../../main/interfaces/AppRequest';
import { mockRequest } from '../mocks/mockRequest';

export const LOCAL_USER = {
  id: 0,
  userReference: 'user001',
  oid: '11111111-2222-3333-4444-555555555555',
  email: 'ada@example.com',
  name: 'Ada Lovelace',
};

export const CATALOGUE = [
  { shortCode: 'one', title: 'API one', summary: 'The first API.', team: 'team-one', domain: 'Reference data' },
  { shortCode: 'two', title: 'API two' },
];

interface RequestParts {
  body?: Record<string, unknown>;
  params?: Record<string, string>;
  query?: Record<string, string>;
  session?: Partial<SessionData>;
}

export function asUser(parts: RequestParts = {}): AppRequest {
  return build({ ...parts, session: { user: LOCAL_USER as never, ...parts.session } });
}

export function anonymous(parts: RequestParts = {}): AppRequest {
  return build(parts);
}

function build({ body = {}, params = {}, query = {}, session = {} }: RequestParts): AppRequest {
  const req = mockRequest({}, session);
  req.body = body;
  req.params = params;
  req.query = query;
  return req;
}
