import { Controller, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { RATING_COMMENT_MAX, z, type ListingDetailDto, type RatingDto } from '@jotia/shared';
import { Button, Card, Field, StarRating, StarRatingInput, Textarea } from '../../components/ui';
import { useToast } from '../../components/toast/toast-context';
import { errorMessage, fieldErrorMessage } from '../../lib/errors';
import { formatDate, isolate } from '../../lib/format';
import { listingKey } from '../listings/listings-api';
import { createRatingRequest } from './ratings-api';

// On the page of a SOLD listing, for its recorded buyer only (the server decides: `canRate`,
// `myRating`): either the form "Rate the seller", or the read-only "Your rating".
export function RateSeller({ listing }: { listing: ListingDetailDto }) {
  if (listing.myRating) return <MyRating rating={listing.myRating} />;
  if (listing.canRate) return <RateForm listing={listing} />;
  return null;
}

const formSchema = z.strictObject({
  stars: z.number().int().min(1).max(5),
  comment: z.string().trim().max(RATING_COMMENT_MAX),
});
type FormValues = z.infer<typeof formSchema>;

function RateForm({ listing }: { listing: ListingDetailDto }) {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const queryClient = useQueryClient();
  const {
    register,
    handleSubmit,
    control,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: { stars: 0, comment: '' },
  });
  const comment = useWatch({ control, name: 'comment' });
  const send = useMutation({
    mutationFn: (values: FormValues) =>
      createRatingRequest(listing.id, { stars: values.stars, comment: values.comment }),
    onSuccess: () => {
      toast.success(t('ratings.saved'));
      void queryClient.invalidateQueries({ queryKey: listingKey(listing.id) });
      void queryClient.invalidateQueries({ queryKey: ['profile'] });
    },
    onError: (error) => {
      toast.error(errorMessage(t, error));
      // e.g. ALREADY_RATED from another tab: reload the page state.
      void queryClient.invalidateQueries({ queryKey: listingKey(listing.id) });
    },
  });

  return (
    <Card role="region" aria-labelledby="rate-seller-title" className="flex flex-col gap-3">
      <h2 id="rate-seller-title" className="text-lg font-semibold">
        {t('ratings.rateTitle')}
      </h2>
      <p className="text-text">
        {t('ratings.rateText', { seller: isolate(listing.seller.username, i18n.language) })}
      </p>
      <form
        onSubmit={(event) => void handleSubmit((values) => send.mutate(values))(event)}
        noValidate
        className="flex flex-col gap-4"
      >
        <div className="flex flex-col gap-1">
          <Controller
            control={control}
            name="stars"
            render={({ field }) => (
              <StarRatingInput
                legend={t('ratings.legend')}
                value={field.value || null}
                onChange={field.onChange}
                disabled={send.isPending}
              />
            )}
          />
          {errors.stars && (
            <p role="alert" className="text-sm font-medium text-danger">
              {t('ratings.chooseStars')}
            </p>
          )}
        </div>
        <Field
          label={t('ratings.comment')}
          hint={t('ratings.count', { count: comment.length, max: RATING_COMMENT_MAX })}
          error={fieldErrorMessage(t, errors.comment?.message)}
          optional
        >
          {(input) => (
            <Textarea rows={3} maxLength={RATING_COMMENT_MAX} {...input} {...register('comment')} />
          )}
        </Field>
        <div>
          <Button type="submit" loading={send.isPending}>
            {t('ratings.send')}
          </Button>
        </div>
      </form>
    </Card>
  );
}

function MyRating({ rating }: { rating: RatingDto }) {
  const { t, i18n } = useTranslation();
  return (
    <Card role="region" aria-labelledby="my-rating-title" className="flex flex-col gap-2">
      <h2 id="my-rating-title" className="text-lg font-semibold">
        {t('ratings.yourRating')}
      </h2>
      <StarRating value={rating.stars} size="lg" />
      {rating.comment ? (
        <p dir="auto" className="whitespace-pre-line break-words text-text">
          {rating.comment}
        </p>
      ) : (
        <p className="text-muted">{t('ratings.noComment')}</p>
      )}
      <p className="text-sm text-muted">{formatDate(rating.createdAt, i18n.language)}</p>
    </Card>
  );
}
