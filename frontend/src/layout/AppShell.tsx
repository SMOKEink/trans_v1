import { Suspense, useEffect } from 'react';
import { Outlet, useLocation, useNavigate, useSearchParams } from 'react-router';
import { useToast } from '../components/toast/toast-context';
import { useTranslation } from 'react-i18next';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { PageSkeleton } from '../components/ui';
import { useCurrentUser } from '../lib/current-user';
import { type AppLanguage, changeLanguage, currentLanguage } from '../i18n';
import { Footer } from './Footer';
import { MobileNav } from './MobileNav';
import { Navbar } from './Navbar';

// The frame around every page: skip link, navbar, the page (with its own error boundary and
// loading fallback), footer, and the phone-only bottom bar.
export function AppShell() {
  const { t } = useTranslation();
  const location = useLocation();
  const fullWidth = location.pathname === '/';

  // A logged-in user's saved language wins over the browser's: also when the session was already
  // there when the page opened (reload, or coming back from 42). Runs once per account, so the
  // language switcher is never fought afterwards.
  const { data: user } = useCurrentUser();
  const userId = user?.id;
  const profileLanguage = user?.language.toLowerCase() as AppLanguage | undefined;
  useEffect(() => {
    if (userId && profileLanguage && profileLanguage !== currentLanguage()) {
      void changeLanguage(profileLanguage);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the account changes
  }, [userId]);

  // After an account deletion the page was fully reloaded on /?accountDeleted=1: say goodbye once,
  // then clean the URL.
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const accountDeleted = searchParams.get('accountDeleted') === '1';
  useEffect(() => {
    if (!accountDeleted) return;
    toast.success(t('account.delete.done'));
    void navigate(location.pathname, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the flag appears
  }, [accountDeleted]);

  return (
    <div className="flex min-h-screen flex-col">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:start-2 focus:top-2 focus:z-50 focus:rounded focus:bg-white focus:px-3 focus:py-2"
      >
        {t('app.skipToContent')}
      </a>
      <Navbar />
      {/* The home page is full width (its hero photo and zellige bands touch the edges): it
          places its own centred containers. Every other page sits in the centred column. */}
      <main
        id="main"
        className={
          fullWidth ? 'w-full flex-1' : 'mx-auto w-full max-w-7xl flex-1 px-4 py-6 pb-12 sm:py-8'
        }
      >
        <ErrorBoundary key={location.pathname}>
          <Suspense fallback={<PageSkeleton />}>
            <Outlet />
          </Suspense>
        </ErrorBoundary>
      </main>
      <Footer />
      {/* Space so the fixed bottom bar never hides the footer on phones. */}
      <div aria-hidden="true" className="h-16 md:hidden" />
      <MobileNav />
    </div>
  );
}
