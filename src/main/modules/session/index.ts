import crypto from 'node:crypto';

import { RedisStore } from 'connect-redis';
import express, { Response } from 'express';
import session from 'express-session';
import { createClient } from 'redis';

import { AppRequest } from '../../interfaces/AppRequest';
import { Logger } from '../logging';
import { REDIS_CONNECT_TIMEOUT_MS, REDIS_PING_INTERVAL_MS, trackRedisClient } from '../store';

const logger = Logger.getLogger('session');

export interface RedisOptions {
  host: string;
  port: string;
  key: string;
  tls: boolean;
}

export interface SessionOptions {
  secret: string;
  maxAgeMinutes: number;
  redis: RedisOptions;
}

export class Session {
  constructor(private readonly options: SessionOptions) {}

  public enableFor(app: express.Express): void {
    app.use(
      session({
        secret: this.secret(),
        store: this.store(),
        resave: false,
        saveUninitialized: false,
        rolling: true,
        name: 'connect.sid',
        cookie: {
          httpOnly: true,
          sameSite: 'lax',
          secure: 'auto',
          maxAge: this.options.maxAgeMinutes * 60 * 1000,
        },
      })
    );
  }

  private store(): session.Store | undefined {
    const { host, port, key, tls } = this.options.redis;

    if (!host) {
      logger.info('No REDIS_HOST configured, holding sessions in memory for this process only');
      return undefined;
    }

    const client = createClient({
      url: `${tls ? 'rediss' : 'redis'}://${host}:${port}`,
      password: key || undefined,
      socket: tls
        ? { tls: true, servername: host, connectTimeout: REDIS_CONNECT_TIMEOUT_MS }
        : { connectTimeout: REDIS_CONNECT_TIMEOUT_MS },
      pingInterval: REDIS_PING_INTERVAL_MS,
      // Fail while disconnected, so a page shows an error rather than waiting for Redis to come back.
      disableOfflineQueue: true,
    });

    client.on('error', error => logger.error(`Redis connection error: ${error.message}`));
    client.on('ready', () => logger.info(`Sessions held in Redis at ${host}:${port}`));

    client.connect().catch(error => logger.error(`Could not connect to Redis at ${host}: ${error.message}`));
    trackRedisClient('sessions', client);

    return new RedisStore({ client, prefix: 'apim-marketplace-web:' });
  }

  private secret(): string {
    if (this.options.secret) {
      return this.options.secret;
    }

    logger.info('No SESSION_SECRET configured, generating one for this process');
    return crypto.randomBytes(32).toString('hex');
  }
}

export function requireSignIn(req: AppRequest, res: Response): boolean {
  if (req.session?.user && req.session.idToken) {
    return true;
  }
  if (req.session?.user) {
    logger.info(`Session for ${req.session.user.oid} holds no ID token; signing in again`);
    delete req.session.user;
  }

  // Only GETs: a POST's body is lost through sign in, so returning would show an empty form.
  if (req.method === 'GET' && req.session) {
    req.session.returnTo = req.originalUrl;
  }
  res.redirect('/sign-in');
  return false;
}

// Only a local path, so the value cannot be used to redirect off-site.
export function takeReturnTo(req: AppRequest, fallback: string): string {
  const returnTo = req.session?.returnTo;
  delete req.session?.returnTo;

  return returnTo?.startsWith('/') && !returnTo.startsWith('//') && !returnTo.startsWith('/\\') ? returnTo : fallback;
}

export function takeNotice(req: AppRequest): { success: boolean; title: string; text: string } | undefined {
  const notice = req.session?.notice;
  delete req.session?.notice;
  return notice;
}
