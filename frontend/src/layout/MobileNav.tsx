import { NavLink } from 'react-router';
import { useTranslation } from 'react-i18next';
import { CircleUser, Heart, House, MessageCircle, Plus } from 'lucide-react';
import { UnreadBadge } from '../features/chat/UnreadBadge';
import { useUnreadCount } from '../features/chat/use-unread';
import { useCurrentUser } from '../lib/current-user';

// Bottom bar on phones: the red "Sell" button is always visible in the middle (design §7); it is
// the one red call to action on phones (the navbar's is hidden below `md`).
// Hidden from the `md` breakpoint up, where the navbar has the same links.
export function MobileNav() {
  const { t } = useTranslation();
  const { data: user } = useCurrentUser();
  const unread = useUnreadCount();
  const item = ({ isActive }: { isActive: boolean }) =>
    `flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs font-medium ${
      isActive ? 'text-green-700' : 'text-muted'
    }`;
  return (
    <nav
      aria-label={t('layout.mobileNav')}
      className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-sm md:hidden"
    >
      <ul className="grid grid-cols-5 items-center">
        <li>
          <NavLink to="/" end className={item}>
            <House aria-hidden="true" className="size-6" />
            {t('layout.home')}
          </NavLink>
        </li>
        <li>
          <NavLink to="/me/favorites" className={item}>
            <Heart aria-hidden="true" className="size-6" />
            {t('layout.favorites')}
          </NavLink>
        </li>
        <li className="flex justify-center">
          <NavLink
            to="/sell"
            aria-label={t('layout.sellItem')}
            className="-mt-5 flex size-13 flex-col items-center justify-center rounded-md bg-red-600 text-white ring-4 ring-white transition-colors duration-150 hover:bg-red-700"
          >
            <Plus aria-hidden="true" className="size-7" />
          </NavLink>
        </li>
        <li>
          <NavLink
            to="/messages"
            className={item}
            aria-label={unread ? t('chat.unreadNav', { count: unread }) : t('layout.messages')}
          >
            <span className="relative">
              <MessageCircle aria-hidden="true" className="size-6" />
              <UnreadBadge count={unread} />
            </span>
            {t('layout.messages')}
          </NavLink>
        </li>
        <li>
          <NavLink to={user ? `/u/${user.username}` : '/login'} className={item}>
            <CircleUser aria-hidden="true" className="size-6" />
            {user ? t('layout.account') : t('layout.login')}
          </NavLink>
        </li>
      </ul>
    </nav>
  );
}
