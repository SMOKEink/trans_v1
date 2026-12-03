import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { ChevronDown } from 'lucide-react';
import type { CurrentUserDto } from '@jotia/shared';
import { Avatar, ButtonLink } from '../components/ui';
import { useToast } from '../components/toast/toast-context';
import { CURRENT_USER_KEY, logout } from '../lib/current-user';
import { errorMessage } from '../lib/errors';

// Guest → "Log in" / "Sign up". Logged in → avatar button that opens a list of links.
// It is a simple "disclosure" (button + list of real links): Tab moves through the links,
// Escape or a click outside closes it.
export function UserMenu({ user }: { user: CurrentUserDto | null | undefined }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: MouseEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!user) {
    return (
      <div className="flex items-center gap-1">
        <ButtonLink to="/login" variant="ghost" size="sm">
          {t('layout.login')}
        </ButtonLink>
        <span className="hidden sm:block">
          <ButtonLink to="/signup" variant="secondary" size="sm">
            {t('layout.signup')}
          </ButtonLink>
        </span>
      </div>
    );
  }

  const isModerator = ['MODERATOR', 'ADMIN', 'SUPER_ADMIN'].includes(user.role);
  const isAdmin = ['ADMIN', 'SUPER_ADMIN'].includes(user.role);

  async function onLogout() {
    setOpen(false);
    try {
      await logout();
    } catch (error) {
      toast.error(errorMessage(t, error));
      return;
    }
    await queryClient.invalidateQueries({ queryKey: CURRENT_USER_KEY });
    toast.success(t('layout.loggedOut'));
    void navigate('/');
  }

  const links = [
    { to: `/u/${user.username}`, label: t('layout.myProfile') },
    { to: '/me/listings', label: t('layout.myListings') },
    { to: '/settings/profile', label: t('layout.settings') },
    { to: '/settings/security', label: t('layout.security') },
    { to: '/settings/api-keys', label: t('layout.apiKeys') },
    ...(isModerator ? [{ to: '/mod/reports', label: t('layout.reports') }] : []),
    ...(isAdmin ? [{ to: '/admin/users', label: t('layout.adminUsers') }] : []),
    // Moderators ban people: they get the users list too (the label has no "Administration").
    ...(isModerator && !isAdmin ? [{ to: '/admin/users', label: t('layout.users') }] : []),
  ];
  const itemClass = 'block w-full rounded-md px-3 py-2 text-start text-ink hover:bg-surface';

  return (
    <div ref={root} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-label={t('layout.accountMenu')}
        onClick={() => setOpen((value) => !value)}
        className="flex min-h-11 items-center gap-1 rounded-md px-1 hover:bg-surface"
      >
        <Avatar src={user.avatarUrl} name={user.username} size="sm" />
        <ChevronDown aria-hidden="true" className="size-4 text-text" />
      </button>
      {open && (
        <div className="absolute end-0 top-full z-40 mt-1 w-64 rounded-md border border-line bg-white p-2 shadow-[var(--shadow-float)]">
          <p className="truncate px-3 py-2 text-sm font-semibold text-text">@{user.username}</p>
          <ul>
            {links.map((link) => (
              <li key={link.to}>
                <Link to={link.to} className={itemClass} onClick={() => setOpen(false)}>
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={() => void onLogout()}
            className={`${itemClass} mt-1 border-t border-line pt-3`}
          >
            {t('layout.logout')}
          </button>
        </div>
      )}
    </div>
  );
}
