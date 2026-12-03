import { prisma } from './db';
import { logger } from './logger';
import { SESSION_ABSOLUTE_MS } from './sessions';

const DAY = 24 * 60 * 60 * 1000;
export const NOTIFICATION_RETENTION_MS = 90 * DAY;

// Daily cleanup (design §5 "growth"): one DELETE per table, no long transaction.
export async function runCleanup(now = new Date()) {
  const sessions = await prisma.session.deleteMany({
    where: {
      OR: [
        { expiresAt: { lt: now } },
        { createdAt: { lt: new Date(now.getTime() - SESSION_ABSOLUTE_MS) } },
      ],
    },
  });
  const notifications = await prisma.notification.deleteMany({
    where: { updatedAt: { lt: new Date(now.getTime() - NOTIFICATION_RETENTION_MS) } },
  });
  logger.info(
    { sessions: sessions.count, notifications: notifications.count },
    'daily cleanup done',
  );
}

export function startCleanupJob() {
  const run = () => runCleanup().catch((error) => logger.error({ err: error }, 'cleanup failed'));
  const first = setTimeout(run, 60_000);
  const daily = setInterval(run, DAY);
  first.unref();
  daily.unref();
  return () => {
    clearTimeout(first);
    clearInterval(daily);
  };
}
