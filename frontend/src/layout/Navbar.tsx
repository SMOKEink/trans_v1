import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Heart, MessageCircle, Plus } from 'lucide-react';
import { ButtonLink } from '../components/ui';
import { LanguageSwitcher } from '../components/LanguageSwitcher';
import { Logo } from '../components/Logo';
import { UnreadBadge } from '../features/chat/UnreadBadge';
import { useUnreadCount } from '../features/chat/use-unread';
import { NotificationBell } from '../features/notifications/NotificationBell';
import { useCurrentUser } from '../lib/current-user';
import { SearchBox } from './SearchBox';
import { UserMenu } from './UserMenu';

// Top bar (design 06 §3): white, a thin bottom border, the wordmark, the search box, icon links
// and the red "Sell an item". Mobile: logo + account on the first row, search on the second
// (search first, like the big marketplaces). Desktop: one row, 64 px high.
// `user` is null for guests; undefined while loading → treated like a guest, nothing crashes.
export function Navbar() {
  const { t } = useTranslation();
  const { data: user } = useCurrentUser();
  const unread = useUnreadCount();
  const iconLink =
    'hidden size-10 items-center justify-center rounded-md text-ink transition-colors duration-150 hover:bg-green-50 hover:text-green-700 md:inline-flex';
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-white/95 backdrop-blur-sm">
      <div className="mx-auto max-w-7xl px-4">
        <div className="flex min-h-16 items-center gap-4 py-2">
          <Link to="/" aria-label={t('app.name')} className="shrink-0 rounded-md py-1">
            <Logo />
          </Link>
          <SearchBox className="hidden max-w-xl flex-1 md:flex" />
          <nav aria-label={t('layout.mainNav')} className="ms-auto flex items-center gap-1">
            {user && (
              <>
                <Link
                  to="/messages"
                  className={`${iconLink} relative`}
                  aria-label={
                    unread ? t('chat.unreadNav', { count: unread }) : t('layout.messages')
                  }
                  title={t('layout.messages')}
                >
                  <MessageCircle aria-hidden="true" className="size-5" />
                  <UnreadBadge count={unread} />
                </Link>
                <Link
                  to="/me/favorites"
                  className={iconLink}
                  aria-label={t('layout.favorites')}
                  title={t('layout.favorites')}
                >
                  <Heart aria-hidden="true" className="size-5" />
                </Link>
              </>
            )}
            {user && <NotificationBell />}
            <span className="hidden md:block">
              <LanguageSwitcher />
            </span>
            <span className="ms-2 hidden md:block">
              {/* The one red call to action of every screen (design §2). */}
              <ButtonLink to="/sell" variant="brand">
                <Plus aria-hidden="true" className="size-4" />
                {t('layout.sellItem')}
              </ButtonLink>
            </span>
            <UserMenu user={user} />
          </nav>
        </div>
        <SearchBox className="mb-3 md:hidden" />
      </div>
    </header>
  );
}
