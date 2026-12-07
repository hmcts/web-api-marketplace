import { GET, route } from 'awilix-express';
import { Response } from 'express';

import { AppRequest } from '../interfaces/AppRequest';
import { Logger } from '../modules/logging';
import { requireSignIn } from '../modules/session';
import { ownerOf } from '../services/Applications';
import { formatDate } from '../services/Dates';
import { listProductionRequests } from '../services/ProductionRequests';
import { statusText } from '../services/RequestStatus';
import { SignedInUser } from '../services/SignIn';

const logger = Logger.getLogger('account');

interface Row {
  reference: string;
  type: 'PRODUCTION';
  submittedAt: string;
  status: string;
  href: string;
}

@route('/account')
export default class AccountController {
  @GET()
  public async get(req: AppRequest, res: Response): Promise<void> {
    if (!requireSignIn(req, res)) {
      return;
    }

    const user = req.session.user as SignedInUser;
    const production = await this.productionRequests(user, req.session.idToken);
    const requests: Row[] = production.requests
      .map(request => ({
        reference: request.reference,
        type: 'PRODUCTION' as const,
        submittedAt: request.submittedAt,
        status: statusText(request.status),
        href: `/account/production-credentials/${request.reference}`,
      }))
      .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
    res.render('account', {
      ...req.i18n?.getDataByLanguage(req.lng)?.account,
      user,
      myRequests: requests.map(request => this.forDisplay(request)),
      couldNotLoad: !production.ok,
    });
  }

  private async productionRequests(
    user: SignedInUser,
    token?: string
  ): Promise<{ ok: boolean; requests: { reference: string; status: string; submittedAt: string }[] }> {
    try {
      return { ok: true, requests: await listProductionRequests(ownerOf(user, token)) };
    } catch (error) {
      logger.error(`Could not list production requests: ${(error as Error).message}`);
      return { ok: false, requests: [] };
    }
  }

  private forDisplay(request: Row) {
    return { ...request, submittedOn: formatDate(request.submittedAt) ?? request.submittedAt };
  }
}
