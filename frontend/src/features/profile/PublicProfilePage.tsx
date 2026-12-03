import { useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { PackageOpen } from 'lucide-react';
import { Avatar, ButtonLink, Card, EmptyState, PageSkeleton } from '../../components/ui';
import { ApiError } from '../../lib/api';
import { useCurrentUser } from '../../lib/current-user';
import { errorMessage } from '../../lib/errors';
import { formatDate } from '../../lib/format';
import { usePageTitle } from '../../lib/use-page-title';
import { NotFoundPage } from '../../pages/NotFoundPage';
import { FriendActions, FriendsSection } from '../friends/ProfileSocial';
import { ListingGrid } from '../listings/ListingGrid';
import { RatingSummary } from '../ratings/RatingSummary';
import { RatingsList } from '../ratings/RatingsList';
import { ReportButton } from '../reports/ReportDialog';
import { fetchPublicProfile, profileKey } from './profile-api';

// /u/:username — what anybody (even a guest) sees: avatar, name, bio, member since, rating, listings.
export default function PublicProfilePage() {
  const { t, i18n } = useTranslation();
  const { username = '' } = useParams();
  const { data: viewer } = useCurrentUser();
  const { data: profile, error } = useQuery({
    queryKey: profileKey(username.toLowerCase()),
    queryFn: () => fetchPublicProfile(username),
  });
  usePageTitle(profile?.username ?? t('pages.profile'));

  // 404 (unknown, deleted or banned user) or a name that cannot exist (400): the usual 404 page.
  if (error instanceof ApiError && (error.status === 404 || error.status === 400)) {
    return <NotFoundPage />;
  }
  if (error) {
    return (
      <p role="alert" className="py-10 text-center text-danger">
        {errorMessage(t, error)}
      </p>
    );
  }
  if (!profile) {
    return <PageSkeleton />;
  }

  const isMe = viewer?.id === profile.id;
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-8">
      {/* A plain green cover band (no photo: photos are kept for the places of design §5), then
          the avatar overlapping it. */}
      <Card className="overflow-hidden">
        <div aria-hidden="true" className="-mx-5 -mt-5 h-24 bg-green-50" />
        <div className="flex flex-wrap items-start gap-5 px-1">
          <div className="relative -mt-12 rounded-full bg-white p-1">
            <Avatar src={profile.avatarUrl} name={profile.username} size="xl" />
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-2 pt-3">
            <h1 className="break-words text-2xl font-bold">{profile.username}</h1>
            <p className="text-sm text-muted">
              {t('profile.memberSince', { date: formatDate(profile.memberSince, i18n.language) })}
            </p>
            <RatingSummary rating={profile.rating} />
            {profile.bio ? (
              <p dir="auto" className="mt-2 whitespace-pre-line break-words text-text">
                {profile.bio}
              </p>
            ) : (
              <p className="mt-2 text-muted">{t('profile.noBio')}</p>
            )}
          </div>
          {isMe && (
            <ButtonLink className="mt-3" to="/settings/profile" variant="secondary" size="sm">
              {t('profile.edit')}
            </ButtonLink>
          )}
          {/* Logged-in visitors only (friend buttons, online dot); renders nothing for guests. */}
          {viewer && !isMe && (
            <div className="pt-3">
              <FriendActions profileId={profile.id} username={profile.username} />
            </div>
          )}
        </div>
      </Card>

      {viewer && !isMe && (
        <div>
          <ReportButton target={{ targetUserId: profile.id }} />
        </div>
      )}

      {/* Friends of this member: only for the member and their friends. */}
      {viewer && <FriendsSection profileId={profile.id} username={profile.username} isMe={isMe} />}

      <section aria-labelledby="listings-title" className="flex flex-col gap-3">
        <h2 id="listings-title" className="text-xl font-semibold">
          {t('profile.listings')}
        </h2>
        {profile.listings.length > 0 ? (
          <ListingGrid listings={profile.listings} />
        ) : (
          <EmptyState
            icon={PackageOpen}
            title={t('profile.noListings')}
            text={t('profile.noListingsText')}
          />
        )}
      </section>

      <RatingsList username={profile.username} />
    </div>
  );
}
