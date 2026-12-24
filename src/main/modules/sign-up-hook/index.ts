import { Application, NextFunction, Request, RequestHandler, Response, json } from 'express';

import { verifiedApiCaller } from '../../services/Entra';
import { correlationMiddleware } from '../correlation';
import { Logger } from '../logging';

export const SIGN_UP_HOOK_PATH = '/entra/validate-email-domain';
export const SIGN_UP_CHECKED = 'SIGN_UP_CHECKED';

// Microsoft's own app, the same in every tenant, which Entra calls sign-up hooks as.
const ENTRA_CALLER_APP_ID = '99045fe1-7639-4a75-9d4a-577b6ca3810f';

// Microsoft documents `email`, but Entra sends `emailAddress`.
const EMAIL_TYPES = new Set<unknown>(['email', 'emailAddress']);

const CONTINUE = { '@odata.type': 'microsoft.graph.attributeCollectionStart.continueWithDefaultBehavior' };
const BLOCK = {
  '@odata.type': 'microsoft.graph.attributeCollectionStart.showBlockPage',
  title: 'You cannot register with this email address',
  message:
    'Use a work email address from a government organisation, such as one ending in .gov.uk or hmcts.net. If you do not have one, contact the API Marketplace team.',
};

export interface SignUpHookConfig {
  // Blank where Entra has no hook.
  clientId: string;
  allowedDomains: string[];
}

interface Identity {
  signInType?: unknown;
  issuerAssignedId?: unknown;
}

const logger = Logger.getLogger('sign-up-hook');

// Entra calls this part way through a sign-up, once the email is verified, to ask whether it may continue.
export class SignUpHook {
  public constructor(private readonly hook: SignUpHookConfig) {}

  // Register before the body parsers and session: a caller must be verified before its body is read.
  public enableFor(app: Application): void {
    app.post(
      SIGN_UP_HOOK_PATH,
      entraOnly(this.hook.clientId),
      json(),
      correlationMiddleware,
      checkDomain(this.hook.allowedDomains)
    );
  }
}

// An entry starting with a dot, such as `.gov.uk`, accepts every domain under it. Any other must match exactly.
export function isAllowed(email: string | undefined, allowedDomains: string[]): boolean {
  if (!email || email.lastIndexOf('@') < 1) {
    return false;
  }
  const domain = domainOf(email);
  return allowedDomains.some(allowed => (allowed.startsWith('.') ? domain.endsWith(allowed) : domain === allowed));
}

function entraOnly(clientId: string): RequestHandler {
  return (req: Request, res: Response, next: NextFunction): void => {
    const token = /^Bearer (.+)$/i.exec(req.get('Authorization') ?? '')?.[1];
    callerOf(token, clientId).then(
      () => next(),
      (error: Error) => {
        logger.warn(`Refused a sign-up check: ${error.message}`);
        res.status(401).set('WWW-Authenticate', 'Bearer').end();
      }
    );
  };
}

async function callerOf(token: string | undefined, clientId: string): Promise<void> {
  if (!clientId) {
    throw new Error('SIGN_UP_HOOK_CLIENT_ID is not set');
  }
  if (!token) {
    throw new Error('no bearer token');
  }
  const caller = await verifiedApiCaller(token, clientId);
  if (caller !== ENTRA_CALLER_APP_ID) {
    throw new Error('the token was not issued to Entra');
  }
}

function checkDomain(allowedDomains: string[]): RequestHandler {
  return (req: Request, res: Response): void => {
    const email = emailIn(req.body);
    const allowed = isAllowed(email, allowedDomains);
    const outcome = allowed ? 'allowed' : 'blocked';
    const domain = email ? domainOf(email) : 'none';

    logger.event('info', `Sign-up ${outcome}: domain ${JSON.stringify(domain)}`, {
      event: SIGN_UP_CHECKED,
      outcome,
      domain,
    });
    res.json({
      data: {
        '@odata.type': 'microsoft.graph.onAttributeCollectionStartResponseData',
        actions: [allowed ? CONTINUE : BLOCK],
      },
    });
  };
}

function emailIn(event: { data?: { userSignUpInfo?: { identities?: unknown } } } | undefined): string | undefined {
  const identities = event?.data?.userSignUpInfo?.identities;
  if (!Array.isArray(identities)) {
    return undefined;
  }
  const email = (identities as (Identity | null)[]).find(identity =>
    EMAIL_TYPES.has(identity?.signInType)
  )?.issuerAssignedId;
  return typeof email === 'string' ? email : undefined;
}

function domainOf(email: string): string {
  return email
    .slice(email.lastIndexOf('@') + 1)
    .trim()
    .toLowerCase();
}
