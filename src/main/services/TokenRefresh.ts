import { AppRequest } from '../interfaces/AppRequest';
import { Logger } from '../modules/logging';

import { expiryOf, refreshTokens, refreshedClaims } from './Entra';

const logger = Logger.getLogger('token-refresh');

// Renew this long before expiry, so a request in flight does not cross the line.
const RENEW_WITHIN_SECONDS = 120;

interface Renewed {
  idToken?: string;
  refreshToken?: string;
  idTokenExpiresAt?: number;
  roles?: string[];
}

// A session left without a token is sent to sign in again.
const NOTHING: Renewed = {};

// Entra spends a refresh token on first use, so concurrent requests must share one renewal.
const inFlight = new Map<string, Promise<Renewed>>();

// A refresh re-reads the directory, so a lost admin role takes effect within the renewal window.
export async function refreshExpiringToken(req: AppRequest): Promise<void> {
  const session = req.session;
  if (!session?.user || !session.refreshToken || !dueFor(session.idTokenExpiresAt)) {
    return;
  }

  const sessionId = req.sessionID;
  let renewal = inFlight.get(sessionId);
  if (!renewal) {
    renewal = renew(session.refreshToken, session.user.oid).finally(() => inFlight.delete(sessionId));
    inFlight.set(sessionId, renewal);
  }

  const renewed = await renewal;
  session.idToken = renewed.idToken;
  session.refreshToken = renewed.refreshToken;
  session.idTokenExpiresAt = renewed.idTokenExpiresAt;
  if (session.user) {
    session.user = { ...session.user, roles: renewed.roles };
  }
}

// A failed refresh drops the token and its roles, so the next page asks for sign in again.
async function renew(refreshToken: string, expectedOid: string | undefined): Promise<Renewed> {
  try {
    const tokens = await refreshTokens(refreshToken);
    const claims = await refreshedClaims(tokens.idToken);

    if (expectedOid && claims.oid !== expectedOid) {
      // Should be impossible, but adopting the roles would hand them to this session.
      throw new Error(`refreshed as ${claims.oid}, which is not who this session signed in as`);
    }

    logger.info(`Refreshed the ID token  oid=${claims.oid}`);
    return {
      idToken: tokens.idToken,
      refreshToken: tokens.refreshToken ?? refreshToken,
      idTokenExpiresAt: expiryOf(tokens.idToken),
      roles: claims.roles,
    };
  } catch (error) {
    logger.error(`Could not refresh the ID token: ${(error as Error).message}`);
    return NOTHING;
  }
}

// No expiry recorded is an older session: refresh it and find out.
function dueFor(expiresAt: number | undefined): boolean {
  return expiresAt === undefined || expiresAt - Math.floor(Date.now() / 1000) <= RENEW_WITHIN_SECONDS;
}
