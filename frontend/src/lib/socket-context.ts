import { createContext, useContext, useEffect, useRef } from 'react';
import type { ServerToClientEvents } from '@jotia/shared';
import type { AppSocket } from './socket';

// The live connection (or null: guest / not connected yet) and the hook features use to listen.
export const SocketContext = createContext<AppSocket | null>(null);

export const useSocket = () => useContext(SocketContext);

type AnyListener = (...args: unknown[]) => void;

// Subscribes a component to one server event; unsubscribes when it unmounts (or the socket changes).
// The latest `handler` is always used, without resubscribing on every render.
//   useSocketEvent('notification:new', (notification) => ...)
export function useSocketEvent<E extends keyof ServerToClientEvents>(
  event: E,
  handler: ServerToClientEvents[E],
) {
  const socket = useSocket();
  const latest = useRef(handler);
  useEffect(() => {
    latest.current = handler;
  });
  useEffect(() => {
    if (!socket) return;
    const listener: AnyListener = (...args) => (latest.current as AnyListener)(...args);
    // `event` is checked by our own signature; socket.io's listener typing is stricter than a
    // generic wrapper needs.
    const raw = socket as unknown as {
      on: (name: string, fn: AnyListener) => void;
      off: (name: string, fn: AnyListener) => void;
    };
    raw.on(event, listener);
    return () => raw.off(event, listener);
  }, [socket, event]);
}
