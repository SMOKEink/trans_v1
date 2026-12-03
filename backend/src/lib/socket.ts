import type { Server as HttpServer } from 'node:http';
import { Server, type Socket } from 'socket.io';
import { type ClientToServerEvents, type ServerToClientEvents, userRoom } from '@jotia/shared';
import { SESSION_ABSOLUTE_MS, SESSION_COOKIE, findValidSession, readCookie } from './sessions';
import { isAllowedOrigin } from '../middleware/origin';
import { logger } from './logger';
import { socketConnections } from './metrics';
import { prisma } from './db';
import { connectionClosed, connectionOpened } from './presence';

// Socket.IO = live pushes from the server to the browser (never the other way, design §4).
// A connection is only accepted with a valid session cookie (same check as HTTP), and remembers
// that session so logout / ban can close it.

interface SocketData {
  userId: string;
  sessionId: string;
}
type IoServer = Server<
  ClientToServerEvents,
  ServerToClientEvents,
  Record<string, never>,
  SocketData
>;
export type IoSocket = Socket<
  ClientToServerEvents,
  ServerToClientEvents,
  Record<string, never>,
  SocketData
>;

const sessionRoom = (sessionId: string) => `session:${sessionId}`;

let io: IoServer | null = null;
const connectHandlers: ((socket: IoSocket) => void)[] = [];

// Features (e.g. presence in F04) register what to do when a user connects.
export function onSocketConnect(handler: (socket: IoSocket) => void) {
  connectHandlers.push(handler);
}

export function createSocketServer(httpServer: HttpServer): IoServer {
  io = new Server(httpServer, {
    path: '/socket.io',
    serveClient: false,
    // Refuse handshakes from other websites (same rule as the HTTP Origin check).
    // A browser always sends Origin on cross-site requests, so "another website" = an Origin that is
    // not ours. Same-origin GETs (Socket.IO's first polling request) carry no Origin: allowed.
    allowRequest: (req, callback) => {
      const origin = req.headers.origin;
      callback(null, origin === undefined || isAllowedOrigin(origin, req.headers.host));
    },
  });

  io.use(async (socket, next) => {
    try {
      const token = readCookie(socket.request, SESSION_COOKIE);
      const session = token ? await findValidSession(token) : null;
      if (!session || session.twoFactorPending) return next(new Error('UNAUTHENTICATED'));
      socket.data.userId = session.user.id;
      socket.data.sessionId = session.id;
      next();
    } catch (error) {
      logger.error({ err: error }, 'socket authentication failed');
      next(new Error('SERVICE_UNAVAILABLE'));
    }
  });

  io.on('connection', (socket) => {
    void socket.join([userRoom(socket.data.userId), sessionRoom(socket.data.sessionId)]);
    socketConnections.inc();
    // Presence: +1 open connection now, −1 when it closes (for ANY reason: tab closed, network lost,
    // logout, ban, 5-minute check…).
    connectionOpened(socket.data.userId);
    socket.on('disconnect', () => {
      socketConnections.dec();
      connectionClosed(socket.data.userId);
    });
    for (const handler of connectHandlers) handler(socket);
  });

  return io;
}

export function getIo(): IoServer | null {
  return io;
}

// Sends an event to every open tab of a user. Call it only AFTER the transaction committed.
export function emitToUser<E extends keyof ServerToClientEvents>(
  userId: string,
  event: E,
  ...args: Parameters<ServerToClientEvents[E]>
) {
  io?.to(userRoom(userId)).emit(event, ...args);
}

// Logout → close the connections of that session. Ban / delete / "log out everywhere" → all of them.
export function closeSessionConnections(sessionId: string) {
  io?.in(sessionRoom(sessionId)).disconnectSockets(true);
}

export function closeUserConnections(userId: string) {
  io?.in(userRoom(userId)).disconnectSockets(true);
}

// Every 5 minutes (design A3): ONE query tells which sessions behind the open connections are still
// valid (exists, not expired, under the 30-day limit, user not banned / deleted, not waiting for
// 2FA); the other connections are closed. Returns how many were closed.
export const CONNECTION_CHECK_MS = 5 * 60 * 1000;

export async function checkOpenConnections(): Promise<number> {
  if (!io) return 0;
  const sockets = await io.fetchSockets();
  const sessionIds = [...new Set(sockets.map((socket) => socket.data.sessionId))];
  if (sessionIds.length === 0) return 0;
  const now = new Date();
  const valid = await prisma.session.findMany({
    where: {
      id: { in: sessionIds },
      expiresAt: { gt: now },
      createdAt: { gt: new Date(now.getTime() - SESSION_ABSOLUTE_MS) },
      twoFactorPending: false,
      user: { bannedAt: null, deletedAt: null },
    },
    select: { id: true },
  });
  const validIds = new Set(valid.map((session) => session.id));
  let closed = 0;
  for (const socket of sockets) {
    if (validIds.has(socket.data.sessionId)) continue;
    socket.disconnect(true);
    closed += 1;
  }
  return closed;
}

export function startConnectionCheck(): () => void {
  const timer = setInterval(() => {
    checkOpenConnections().catch((error) =>
      logger.error({ err: error }, 'connection check failed'),
    );
  }, CONNECTION_CHECK_MS);
  timer.unref();
  return () => clearInterval(timer);
}

export async function closeSocketServer() {
  if (!io) return;
  io.disconnectSockets(true);
  await new Promise<void>((resolve) => io!.close(() => resolve()));
  io = null;
}
