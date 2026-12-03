import type { ComponentType } from 'react';
import { createBrowserRouter } from 'react-router';
import { PageSkeleton } from './components/ui';
import { AppShell } from './layout/AppShell';
import { NotFoundPage } from './pages/NotFoundPage';
import {
  LoginPage,
  SecurityPage,
  SignupPage,
  TwoFactorLoginPage,
} from './features/auth/lazy-pages';

// Every page of the site (design §7). Features replace their stub with a lazy-loaded page:
//   { path: 'search', lazy: page(() => import('./features/search/SearchPage')) }
// Guards here are only for comfort: the server always checks permissions.

// Lazy route: the page's code is downloaded only when the route is visited.
const page = (load: () => Promise<{ default: ComponentType }>) => async () => ({
  Component: (await load()).default,
});

export const router = createBrowserRouter([
  {
    element: <AppShell />,
    // Shown while a lazy page loads on the very first visit (avoids a React Router console warning).
    hydrateFallbackElement: <PageSkeleton />,
    children: [
      // Browse
      { path: '/', lazy: page(() => import('./pages/HomePage')) },
      { path: 'search', lazy: page(() => import('./features/search/SearchPage')) },
      { path: 'listings/:id', lazy: page(() => import('./features/listings/ListingDetailPage')) },
      { path: 'u/:username', lazy: page(() => import('./features/profile/PublicProfilePage')) },
      // Sell
      { path: 'sell', lazy: page(() => import('./features/listings/SellPage')) },
      {
        path: 'listings/:id/edit',
        lazy: page(() => import('./features/listings/EditListingPage')),
      },
      { path: 'me/listings', lazy: page(() => import('./features/listings/MyListingsPage')) },
      { path: 'me/favorites', lazy: page(() => import('./features/listings/FavoritesPage')) },
      // Social
      { path: 'messages', lazy: page(() => import('./features/chat/ChatPage')) },
      { path: 'messages/:id', lazy: page(() => import('./features/chat/ChatPage')) },
      {
        path: 'notifications',
        lazy: page(() => import('./features/notifications/NotificationsPage')),
      },
      { path: 'friends', lazy: page(() => import('./features/friends/FriendsPage')) },
      // Account
      { path: 'login', element: <LoginPage /> },
      { path: 'signup', element: <SignupPage /> },
      { path: 'login/2fa', element: <TwoFactorLoginPage /> },
      {
        path: 'login/42-unavailable',
        lazy: page(() => import('./features/oauth42/FortyTwoUnavailablePage')),
      },
      {
        path: 'settings/profile',
        lazy: page(() => import('./features/profile/SettingsProfilePage')),
      },
      { path: 'settings/security', element: <SecurityPage /> },
      { path: 'settings/api-keys', lazy: page(() => import('./features/api-keys/ApiKeysPage')) },
      // Staff
      { path: 'mod/reports', lazy: page(() => import('./features/moderation/ModerationPage')) },
      { path: 'admin/users', lazy: page(() => import('./features/admin/AdminUsersPage')) },
      { path: 'admin/users/:id', lazy: page(() => import('./features/admin/AdminUserPage')) },
      { path: 'admin/audit', lazy: page(() => import('./features/admin/AdminAuditPage')) },
      // Required pages
      { path: 'privacy', lazy: page(() => import('./pages/PrivacyPage')) },
      { path: 'terms', lazy: page(() => import('./pages/TermsPage')) },
      { path: 'status', lazy: page(() => import('./features/status/StatusPage')) },
      // Component gallery: development only (see pages/GalleryPage.tsx).
      ...(import.meta.env.DEV
        ? [{ path: '__gallery', lazy: page(() => import('./pages/GalleryPage')) }]
        : []),
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]);
