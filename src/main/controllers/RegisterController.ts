import { GET, route } from 'awilix-express';
import { Response } from 'express';

import { AppRequest } from '../interfaces/AppRequest';

// Entra creates accounts; kept so old links and bookmarks still work.
@route('/register')
export default class RegisterController {
  @GET()
  public get(req: AppRequest, res: Response): void {
    res.redirect(req.session?.user ? '/account' : '/sign-in?prompt=create');
  }
}
