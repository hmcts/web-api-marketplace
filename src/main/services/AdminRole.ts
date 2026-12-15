import { Response } from 'express';

import { AppRequest } from '../interfaces/AppRequest';
import { Logger } from '../modules/logging';
import { requireSignIn } from '../modules/session';

import { SignedInUser } from './SignIn';

const logger = Logger.getLogger('admin-role');

// Assigned to people in Entra, never listed here; must read the same in the token and the API.
export const AMP_ADMIN = 'amp_admin';

// No roles claim is the ordinary case, not an error.
export function isMarketplaceAdmin(user: SignedInUser | undefined): boolean {
  return user?.roles?.includes(AMP_ADMIN) === true;
}

// Answers not found without the role, so the admin pages do not reveal they exist.
export function requireMarketplaceAdmin(req: AppRequest, res: Response): boolean {
  if (!requireSignIn(req, res)) {
    return false;
  }
  if (isMarketplaceAdmin(req.session?.user)) {
    return true;
  }

  logger.warn(`Admin page refused: ${req.session?.user?.oid} does not hold ${AMP_ADMIN}`);
  res.status(404);
  res.render('not-found', req.i18n?.getDataByLanguage(req.lng)?.['not-found'] ?? {});
  return false;
}

export function adminRequestHeaders(req: AppRequest): Record<string, string> {
  const token = req.session?.idToken;
  if (!token) {
    throw new Error('This session holds no ID token; requireMarketplaceAdmin should have run first');
  }
  return { Authorization: `Bearer ${token}` };
}
