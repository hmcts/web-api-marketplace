import express, { NextFunction, Response } from 'express';
import i18next, { Resource, init } from 'i18next';
import { handle } from 'i18next-http-middleware';
import requireDir from 'require-directory';

import { AppRequest } from '../../interfaces/AppRequest';
import { Logger } from '../logging';

const logger = Logger.getLogger('i18next');

const resources = requireDir(module, '../../', {
  include: /locales/,
}).locales as Resource;

/**
 * The page text, from locales/en. The service is in English only, so there is no language
 * to detect: no ?lng= switch and no language cookie.
 */
export class I18next {
  constructor() {
    const options = {
      lng: 'en',
      preload: ['en'],
      resources,
      fallbackLng: 'en',
      supportedLngs: ['en'],
      showSupportNotice: false,
    };

    // The resources are bundled, so this does not wait on anything, but a failure should still be logged.
    init(options).catch(error => logger.error(`Could not load the page text: ${(error as Error).message}`));
  }

  public enableFor(app: express.Express): void {
    app.use(handle(i18next));
    app.use(((req: AppRequest, res: Response, next: NextFunction) => {
      Object.assign(res.locals, req.i18n?.getDataByLanguage(req.lng)?.template);
      res.locals.htmlLang = req.lng;
      next();
    }) as express.RequestHandler);
  }
}
