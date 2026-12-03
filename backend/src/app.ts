import express from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { randomUUID } from 'node:crypto';
import { config } from './lib/config';
import { logger } from './lib/logger';
import { prisma } from './lib/db';
import { notFound } from './lib/errors';
import { loadSession } from './middleware/auth';
import { metricsMiddleware } from './middleware/metrics';
import { originCheck } from './middleware/origin';
import { rejectNulCharacters } from './middleware/reject-nul';
import { errorHandler } from './middleware/error-handler';
import { apiRouter } from './routes';
import { publicApiRouter } from './modules/public-api/routes';

// Builds the Express application (no network listening here, so tests can use it directly).
export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  // One proxy in front of us (nginx): trust its X-Forwarded-For, so req.ip is the real client IP.
  app.set('trust proxy', 1);

  app.use(
    helmet({
      // HSTS only for a real domain (on localhost it would break other local sites).
      strictTransportSecurity: config.HSTS_ENABLED ? { maxAge: 15_552_000 } : false,
      // Content Security Policy for what the backend serves (JSON + the Swagger docs page).
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"], // Swagger UI uses inline styles
          imgSrc: ["'self'", 'data:'],
          connectSrc: ["'self'"],
          fontSrc: ["'self'"],
          objectSrc: ["'none'"],
          frameAncestors: ["'none'"],
        },
      },
    }),
  );

  // Request logs with the request ID made by nginx (same ID in nginx and backend logs).
  app.use(
    pinoHttp({
      logger,
      genReqId: (req, res) => {
        const id = (req.headers['x-request-id'] as string | undefined) ?? randomUUID();
        res.setHeader('X-Request-Id', id);
        return id;
      },
      autoLogging: { ignore: (req) => req.url === '/api/health' },
      serializers: {
        // The 42 callback URL carries the one-time `code` and the `state`: never log them.
        req: (req) => ({
          id: req.id,
          method: req.method,
          url: req.url?.startsWith('/api/auth/42/callback') ? '/api/auth/42/callback' : req.url,
        }),
        res: (res) => ({ statusCode: res.statusCode }),
      },
    }),
  );

  app.use(metricsMiddleware); // counts + times every request (Prometheus)

  // Health: only "ok" / "error" (used by Docker and monitoring). Checks the database is reachable.
  app.get('/api/health', async (_req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.json({ status: 'ok' });
    } catch {
      res.status(503).json({ status: 'error' });
    }
  });

  app.use('/api', express.json({ limit: '100kb' }));
  app.use('/api', rejectNulCharacters);
  // The public API (X-API-Key) is mounted BEFORE the cookie middlewares: it never sees a session.
  app.use('/api/public', publicApiRouter);
  app.use('/api', originCheck);
  app.use('/api', loadSession);
  app.use('/api', apiRouter);

  // Unknown route → JSON 404 (never an HTML page).
  app.use((_req, _res, next) => next(notFound()));
  app.use(errorHandler);

  return app;
}
