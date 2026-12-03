import { createServer } from 'node:http';
import { config } from './lib/config';
import { logger } from './lib/logger';
import { prisma } from './lib/db';
import { createApp } from './app';
import { closeSocketServer, createSocketServer, startConnectionCheck } from './lib/socket';
import { startMetricsServer } from './lib/metrics';
import { startCleanupJob } from './lib/cleanup';

const app = createApp();
const httpServer = createServer(app);
createSocketServer(httpServer);
const metricsServer = startMetricsServer(config.METRICS_PORT);
const stopCleanup = startCleanupJob();
const stopConnectionCheck = startConnectionCheck();

httpServer.listen(config.PORT, () => {
  logger.info(`jotia backend listening on port ${config.PORT}`);
});

// Graceful shutdown (docker stop sends SIGTERM): stop accepting, finish in-flight requests
// (max 10 s), close live connections and the database, then exit.
let shuttingDown = false;
async function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, 'shutting down');
  setTimeout(() => process.exit(1), 10_000).unref();
  stopCleanup();
  stopConnectionCheck();
  await closeSocketServer();
  await new Promise<void>((resolve) => httpServer.close(() => resolve()));
  await new Promise<void>((resolve) => metricsServer.close(() => resolve()));
  await prisma.$disconnect();
  logger.info('bye');
  process.exit(0);
}

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
