import { POST, route } from 'awilix-express';
import { Response } from 'express';

import { AppRequest } from '../interfaces/AppRequest';
import { Logger } from '../modules/logging';
import { logoutUrl } from '../services/Entra';

const logger = Logger.getLogger('sign-out');

// POST so no link or prefetcher can sign out; ends Entra's session too, for shared computers.
@route('/sign-out')
export default class SignOutController {
  @POST()
  public async post(req: AppRequest, res: Response): Promise<void> {
    const next = await logoutUrl();

    req.session?.destroy(error => {
      if (error) {
        logger.error(`Could not destroy the session on sign out: ${error.message}`);
      }
      res.clearCookie('connect.sid');
      res.redirect(next);
    });
  }
}
