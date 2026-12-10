import { GET, route } from 'awilix-express';
import { Response } from 'express';

import { AppRequest } from '../interfaces/AppRequest';

// Entra's sign-in page handles password resets; kept so old links and bookmarks still work.
@route('/forgotten-password')
export default class ForgottenPasswordController {
  @GET()
  public get(_req: AppRequest, res: Response): void {
    res.redirect('/sign-in');
  }
}
