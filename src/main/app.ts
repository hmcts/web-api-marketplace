import * as path from 'path';

import { loadControllers, scopePerRequest } from 'awilix-express';
import * as bodyParser from 'body-parser';
import config = require('config');
import cookieParser from 'cookie-parser';
import express from 'express';
import RateLimit from 'express-rate-limit';

import { HTTPError } from './HttpError';
import { setupDev } from './development';
import { AppRequest } from './interfaces/AppRequest';
import { AppInsights } from './modules/appinsights';
import { Container } from './modules/awilix';
import { Correlation } from './modules/correlation';
import { Csrf } from './modules/csrf';
import { Helmet } from './modules/helmet';
import { I18next } from './modules/i18next';
import { Logger } from './modules/logging';
import { Nunjucks } from './modules/nunjucks';
import { PropertiesVolume } from './modules/properties-volume';
import { Session } from './modules/session';
import { SignUpHook } from './modules/sign-up-hook';
import { signUpHookConfig } from './modules/sign-up-hook/config';
import { configureDataStore } from './modules/store';
import { isMarketplaceAdmin } from './services/AdminRole';
import { builds } from './services/BuildInfo';
import { refreshExpiringToken } from './services/TokenRefresh';

const env = process.env.NODE_ENV || 'development';
const developmentMode = env === 'development';

const limiter = RateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
});

export const app = express();
app.locals.ENV = env;
// Must run first: config locks on its first get(), so mounted secrets can only be added before.
new PropertiesVolume().enableFor(app);

app.locals.showEmailsOnPage = config.get<boolean>('notify.showEmailsOnPage');

const logger = Logger.getLogger('app');

new AppInsights().enable();
new Nunjucks(
  config.get('dynatrace'),
  developmentMode,
  config.get('analytics.gtmContainerId'),
  config.get('marketplaceSite.url')
).enableFor(app);
new Helmet(config.get('security'), developmentMode).enableFor(app);
new Container().enableFor(app);

app.get('/favicon.ico', limiter, (req, res) => {
  res.sendFile(path.join(__dirname, '/public/assets/rebrand/images/favicon.ico'));
});

// Ahead of the session, so static files skip body parsing, the session and token refresh.
app.use(express.static(path.join(__dirname, 'public')));

new SignUpHook(signUpHookConfig()).enableFor(app);

app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: false }));

app.set('trust proxy', 1);

app.use(cookieParser());
new Session(config.get('session')).enableFor(app);
configureDataStore(config.get('session.redis'));

// Before anything reads the session, so a page and its API calls share a token that stays valid.
app.use(((req: AppRequest, _res: express.Response, next: express.NextFunction) => {
  refreshExpiringToken(req).then(() => next(), next);
}) as express.RequestHandler);

app.use(((req: AppRequest, res: express.Response, next: express.NextFunction) => {
  res.locals.user = req.session?.user;
  next();
}) as express.RequestHandler);

// Only admins get the builds, so the layout can render them without its own role check.
app.use('/admin', ((req: AppRequest, res: express.Response, next: express.NextFunction) => {
  if (!isMarketplaceAdmin(req.session?.user)) {
    next();
    return;
  }
  builds().then(found => {
    res.locals.build = found;
    next();
  }, next);
}) as express.RequestHandler);

new Csrf(config.get<boolean>('useCSRFProtection')).enableFor(app);

new I18next().enableFor(app);

// Must run before the controllers, which end the middleware chain.
app.use((req, res, next) => {
  res.setHeader('Cache-Control', 'no-cache, max-age=0, must-revalidate, no-store');
  next();
});

new Correlation().enableFor(app);

app.use((req: express.Request, res: express.Response, next: express.NextFunction) => {
  const startedAt = Date.now();
  res.on('finish', () => {
    logger.info(`${req.method} ${req.path} ${res.statusCode} in ${Date.now() - startedAt}ms`);
  });
  next();
});

app.use(scopePerRequest(app.locals.container));
app.use(loadControllers('controllers/**/*.+(ts|js)', { cwd: __dirname }));

setupDev(app, developmentMode);
app.use((req: express.Request, res: express.Response) => {
  const appReq = req as AppRequest;
  res.status(404);
  const data = appReq.i18n?.getDataByLanguage(appReq.lng)['not-found'];
  res.render('not-found', data ?? {});
});

app.use((err: HTTPError, req: express.Request, res: express.Response, _next: express.NextFunction) => {
  const appReq = req as AppRequest;
  logger.error(`${err.stack || err}`);

  res.locals.message = err.message;
  res.locals.error = env === 'development' ? err : {};
  res.status(err.status || 500);
  const data = appReq.i18n?.getDataByLanguage(appReq.lng)?.error;
  res.render('error', data);
});
