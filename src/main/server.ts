#!/usr/bin/env node
import * as fs from 'fs';
import * as http from 'http';
import * as https from 'https';
import * as path from 'path';

import { app } from './app';
import { prepareEntra } from './modules/entra/startup';
import { Logger } from './modules/logging';

const logger = Logger.getLogger('server');

// Either protocol, so shutdown closes whichever server is actually listening.
let server: http.Server | https.Server | null = null;

// Set once, so repeated signals do not each schedule their own shutdown.
let shuttingDown = false;

app.locals.shutdown = false;

const port: number = parseInt(process.env.PORT || '3344', 10);

// Keeps serving after readiness goes down, so load balancers stop sending work.
const DRAIN_MS = 4000;

const FORCE_EXIT_MS = 10000;

function listen(): void {
  if (app.locals.ENV === 'development') {
    const sslDirectory = path.join(__dirname, 'resources', 'localhost-ssl');
    const sslOptions = {
      cert: fs.readFileSync(path.join(sslDirectory, 'localhost.crt')),
      key: fs.readFileSync(path.join(sslDirectory, 'localhost.key')),
    };
    server = https.createServer(sslOptions, app);
    server.listen(port, () => {
      logger.info(`Application started: https://localhost:${port}`);
    });
  } else {
    server = app.listen(port, () => {
      logger.info(`Application started: http://localhost:${port}`);
    });
  }
}

// Outside the app, so tests can build it against a stub tenant.
prepareEntra()
  .then(status => {
    logger.info(status);
    listen();
  })
  .catch(error => {
    logger.error((error as Error).message);
    process.exit(1);
  });

function gracefulShutdownHandler(signal: string) {
  if (shuttingDown) {
    logger.info(`⚠️ Caught ${signal} while already shutting down, ignoring`);
    return;
  }
  shuttingDown = true;

  logger.info(`⚠️ Caught ${signal}, gracefully shutting down. Setting readiness to DOWN`);
  app.locals.shutdown = true;

  setTimeout(() => {
    logger.info('Shutting down application');

    if (!server) {
      process.exit(0);
      return;
    }

    server.close(() => {
      logger.info('Server closed');
      process.exit(0);
    });

    // close() waits on idle keep-alive connections indefinitely.
    server.closeIdleConnections?.();

    setTimeout(() => {
      logger.error(`Connections still open after ${FORCE_EXIT_MS}ms, exiting anyway`);
      process.exit(1);
    }, FORCE_EXIT_MS).unref();
  }, DRAIN_MS);
}

process.on('SIGINT', gracefulShutdownHandler);
process.on('SIGTERM', gracefulShutdownHandler);
