import * as path from 'path';

import * as express from 'express';
import * as nunjucks from 'nunjucks';

import { csrfFieldHtml } from '../csrf';
import { Logger } from '../logging';

export interface DynatraceOptions {
  jstagKey: string;
  jstags: {
    [index: string]: string;
  };
}

const logger = Logger.getLogger('nunjucks');

export function addCsrfField(env: nunjucks.Environment): void {
  env.addGlobal('csrfField', function (this: { ctx: { csrfToken?: string } }) {
    return new nunjucks.runtime.SafeString(csrfFieldHtml(this.ctx.csrfToken ?? ''));
  });
}

export class Nunjucks {
  private readonly jstag: string;
  constructor(
    dynatrace: DynatraceOptions,
    public readonly developmentMode: boolean,
    private readonly gtmContainerId: string = '',
    private readonly marketplaceSiteUrl: string = ''
  ) {
    this.jstag = dynatrace?.jstags?.[dynatrace.jstagKey] ?? '';
  }

  enableFor(app: express.Express): void {
    app.set('view engine', 'njk');
    const govukTemplates = path.dirname(require.resolve('govuk-frontend/package.json')) + '/dist';
    const viewsPath = path.join(__dirname, '..', '..', 'views');

    const env = nunjucks.configure([govukTemplates, viewsPath], {
      autoescape: true,
      watch: this.developmentMode,
      express: app,
    });
    env.addGlobal('govukRebrand', true);
    addCsrfField(env);
    env.addFilter('date', (value: string) => {
      const date = new Date(value);
      return Number.isNaN(date.getTime())
        ? value
        : new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }).format(date);
    });
    logger.info(this.jstag ? `using jstag: ${this.jstag}` : 'no Dynatrace jstag configured');
    env.addGlobal('jstag', this.jstag);
    env.addGlobal('gtmContainerId', this.gtmContainerId);
    // Fall back to our own root so the crown never has an empty href.
    env.addGlobal('marketplaceSiteUrl', this.marketplaceSiteUrl || '/');

    app.use((req, res, next) => {
      res.locals.pagePath = req.path;
      next();
    });
  }
}
