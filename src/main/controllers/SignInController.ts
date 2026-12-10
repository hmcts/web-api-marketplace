import crypto from 'node:crypto';

import { GET, route } from 'awilix-express';
import { Response } from 'express';

import { AppRequest } from '../interfaces/AppRequest';
import { entraConfig } from '../modules/entra/config';
import { Logger } from '../modules/logging';
import { authorizeUrl, isEntraPrompt, newPkce } from '../services/Entra';

const logger = Logger.getLogger('sign-in');

@route('/sign-in')
export default class SignInController {
  @GET()
  public async get(req: AppRequest, res: Response): Promise<void> {
    if (req.session?.user) {
      res.redirect('/account');
      return;
    }
    if (!entraConfig.enabled) {
      signInProblem(req, res, 503, 'unavailable');
      return;
    }

    // CSRF defence: the session proves this browser started the sign in the callback finishes.
    const state = crypto.randomBytes(16).toString('hex');
    // Entra copies the nonce into the ID token, tying the token to this sign in.
    const nonce = crypto.randomBytes(16).toString('hex');
    const pkce = newPkce();
    const prompt = isEntraPrompt(req.query.prompt) ? req.query.prompt : undefined;

    req.session.entraSignIn = { state, nonce, codeVerifier: pkce.verifier };
    logger.info(`Redirecting to Entra  state=${short(state)}  prompt=${prompt ?? 'none'}`);
    req.session.save(() => res.redirect(authorizeUrl(state, nonce, pkce.challenge, prompt)));
  }
}

// Enough to follow through the log, not enough to replay.
export function short(value: string): string {
  return `${value.slice(0, 8)}...`;
}

export type SignInProblem = 'cancelled' | 'expired' | 'unavailable' | 'rejected';

export function signInProblem(req: AppRequest, res: Response, status: number, problem: SignInProblem): void {
  const content = req.i18n?.getDataByLanguage(req.lng)?.signIn as Record<string, unknown> | undefined;
  res.status(status).render('sign-in', { ...content, problem });
}
