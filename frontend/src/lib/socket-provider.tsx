import { useEffect, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useCurrentUser } from './current-user';
import { createSocket, type AppSocket } from './socket';
import { SocketContext } from './socket-context';

// Opens ONE live connection while somebody is logged in, and closes it on logout / user change.
// Every time the connection opens, the cached server queries are refetched: events sent while we
// were not connected were missed (design §4: "refetch on reconnect"). That includes the FIRST
// connection: the page's data was loaded a moment before the socket was ready, and an event in that
// gap (e.g. a new message) would otherwise never show until the next reload.
export function SocketProvider({ children }: { children: ReactNode }) {
  const { data: user } = useCurrentUser();
  const userId = user?.id;
  const queryClient = useQueryClient();
  const [socket, setSocket] = useState<AppSocket | null>(null);

  useEffect(() => {
    if (!userId) return;
    const next = createSocket();
    next.on('connect', () => {
      void queryClient.invalidateQueries();
    });
    // Connect on the next tick: React StrictMode (dev only) mounts, unmounts and mounts again at
    // once, and this way the first, abandoned attempt never opens a socket.
    const timer = setTimeout(() => {
      next.connect();
      setSocket(next);
    }, 0);
    return () => {
      clearTimeout(timer);
      next.disconnect();
      setSocket(null);
    };
  }, [userId, queryClient]);

  return <SocketContext.Provider value={socket}>{children}</SocketContext.Provider>;
}
