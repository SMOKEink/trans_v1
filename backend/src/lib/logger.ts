import { pino } from 'pino';
import { config } from './config';

// Structured logs (JSON lines on stdout, `make logs`). Readable colors in `make dev`.
// Secrets are NEVER logged: pino replaces these paths with "[Redacted]".
export const logger = pino({
  level: config.NODE_ENV === 'test' ? 'silent' : config.LOG_LEVEL,
  redact: {
    paths: [
      'req.headers.cookie',
      'req.headers.authorization',
      'req.headers["x-api-key"]',
      'res.headers["set-cookie"]',
      '*.password',
      '*.currentPassword',
      '*.newPassword',
      '*.token',
      '*.code',
      '*.backupCode',
      '*.secret',
      '*.apiKey',
    ],
    censor: '[Redacted]',
  },
  transport:
    config.NODE_ENV === 'development'
      ? { target: 'pino-pretty', options: { colorize: true, translateTime: 'HH:MM:ss' } }
      : undefined,
});
