import { io, type Socket } from 'socket.io-client';
import type { ClientToServerEvents, ServerToClientEvents } from '@jotia/shared';

// The live connection to the server (Socket.IO). It is used ONLY to RECEIVE events: the browser
// never sends application events (everything it does goes through HTTP, design §4).
// - same origin, path /socket.io (nginx forwards it to the backend)
// - `withCredentials`: the httpOnly session cookie is sent with the handshake, so the server knows who we are
// - `autoConnect: false`: the provider decides when to connect (only when somebody is logged in)
// - `transports: ['websocket', 'polling']`: open a WebSocket directly (polling only as a fallback).
//   The default (polling first, then an "upgrade probe" WebSocket) makes Chrome log a console warning
//   when the socket is closed during the probe (e.g. logout right after login).
// socket.io-client writes nothing to the console by default; do not add logging here.
export type AppSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

export function createSocket(): AppSocket {
  return io({
    path: '/socket.io',
    withCredentials: true,
    autoConnect: false,
    transports: ['websocket', 'polling'],
  });
}
