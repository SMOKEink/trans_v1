import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router';
import { QueryClientProvider } from '@tanstack/react-query';
import './styles.css';
import './i18n';
import { queryClient } from './lib/query-client';
import { router } from './router';
import { ToastProvider } from './components/toast/ToastProvider';
import { SocketProvider } from './lib/socket-provider';
import { FriendsLive } from './features/friends/FriendsLive';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <SocketProvider>
          <FriendsLive />
          <RouterProvider router={router} />
        </SocketProvider>
      </ToastProvider>
    </QueryClientProvider>
  </StrictMode>,
);
