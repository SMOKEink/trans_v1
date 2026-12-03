import { prisma } from './db';
import { logger } from './logger';
import { setOnlineUsers } from './metrics';
import { emitToUser } from './socket';

// Presence = "is this user online right now?" (design §8).
// - We count the open connections of each user (one per tab / device): online when the count > 0.
// - When the count falls to 0 we do NOT announce "offline" at once: we wait a grace period.
//   A page reload closes the old connection and opens a new one within a second, so nobody blinks.
// - Announcements go ONLY to the user's accepted friends.
// - Everything is in memory (one backend process). With several servers this map would move to
//   Redis (see docs/learn/part2/realtime-and-friends.md).

export const DEFAULT_GRACE_MS = 10_000;
let graceMs = DEFAULT_GRACE_MS;

const connections = new Map<string, number>(); // userId → open connections
const graceTimers = new Map<string, NodeJS.Timeout>(); // userId → pending "offline" announcement

// Tests use a short delay.
export function setPresenceGrace(ms: number) {
  graceMs = ms;
}

// A user is online while they have a connection, and during the grace period after the last one.
export function isOnline(userId: string): boolean {
  return (connections.get(userId) ?? 0) > 0 || graceTimers.has(userId);
}

// For the HTTP lists: which of these users are online?
export function onlineAmong(userIds: string[]): Set<string> {
  return new Set(userIds.filter(isOnline));
}

function updateMetric() {
  const ids = new Set([...connections.keys(), ...graceTimers.keys()]);
  setOnlineUsers(ids.size);
}

export function connectionOpened(userId: string) {
  const count = connections.get(userId) ?? 0;
  connections.set(userId, count + 1);
  const timer = graceTimers.get(userId);
  if (timer) {
    // Back within the grace period (a reload): they never looked offline, say nothing.
    clearTimeout(timer);
    graceTimers.delete(userId);
  } else if (count === 0) {
    void announce(userId, true);
  }
  updateMetric();
}

export function connectionClosed(userId: string) {
  const count = (connections.get(userId) ?? 0) - 1;
  if (count > 0) {
    connections.set(userId, count);
    return;
  }
  connections.delete(userId);
  if (graceTimers.has(userId)) return;
  const timer = setTimeout(() => {
    graceTimers.delete(userId);
    updateMetric();
    void announce(userId, false);
  }, graceMs);
  timer.unref(); // a pending timer must never keep the process alive
  graceTimers.set(userId, timer);
  updateMetric();
}

// Tells the accepted friends of `userId`. Errors are logged, never thrown (it runs in a timer).
async function announce(userId: string, online: boolean) {
  try {
    const rows = await prisma.friendship.findMany({
      where: { status: 'ACCEPTED', OR: [{ userLowId: userId }, { userHighId: userId }] },
      select: { userLowId: true, userHighId: true },
    });
    for (const row of rows) {
      const friendId = row.userLowId === userId ? row.userHighId : row.userLowId;
      emitToUser(friendId, 'presence:update', { userId, online });
    }
  } catch (error) {
    logger.error({ err: error }, 'presence announcement failed');
  }
}

// A new friendship: each one learns the other's status (only needed when the other is online).
export function shareStatusBetween(a: string, b: string) {
  if (isOnline(a)) emitToUser(b, 'presence:update', { userId: a, online: true });
  if (isOnline(b)) emitToUser(a, 'presence:update', { userId: b, online: true });
}

// For tests: forget everything.
export function resetPresence() {
  for (const timer of graceTimers.values()) clearTimeout(timer);
  graceTimers.clear();
  connections.clear();
  graceMs = DEFAULT_GRACE_MS;
  updateMetric();
}
