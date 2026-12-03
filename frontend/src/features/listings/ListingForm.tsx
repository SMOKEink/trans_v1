import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslation } from 'react-i18next';
import {
  CATEGORY_KEYS,
  LIMITS,
  LISTING_CONDITIONS,
  createListingSchema,
  type CreateListingInput,
} from '@jotia/shared';
import { Alert, Button, Checkbox, Field, Input, Select, Textarea } from '../../components/ui';
import { ApiError } from '../../lib/api';
import { errorMessage, fieldErrorMessage } from '../../lib/errors';
import { sortedCities } from '../../lib/format';

// The sell / edit form. The SAME schema as the server (shared/src/listings.ts) checks it.
// Selects start on "Choose…" (empty value): the schema answers with a code, shown translated.
// The caller decides what to do with valid values (create or update) in `onSubmit`.
export interface ListingFormValues extends Omit<CreateListingInput, 'categoryKey' | 'cityKey'> {
  categoryKey: string;
  cityKey: string;
}

const EMPTY: ListingFormValues = {
  title: '',
  description: '',
  price: undefined as unknown as number, // empty box, not 0
  negotiable: false,
  condition: 'GOOD',
  categoryKey: '',
  cityKey: '',
};

interface ListingFormProps {
  initial?: ListingFormValues;
  submitLabel: string;
  onSubmit: (values: CreateListingInput) => Promise<void>;
}

export function ListingForm({ initial = EMPTY, submitLabel, onSubmit }: ListingFormProps) {
  const { t, i18n } = useTranslation();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    control,
    formState: { errors, isSubmitting },
  } = useForm<ListingFormValues>({
    // The resolver gives the typed result; the form's own type keeps keys as plain strings
    // because the selects start empty.
    resolver: zodResolver(createListingSchema) as never,
    defaultValues: initial,
  });
  const title = useWatch({ control, name: 'title' }) ?? '';
  const description = useWatch({ control, name: 'description' }) ?? '';

  // An empty select or an empty number box is "required", not "invalid value".
  const message = (code: string | undefined, emptyMeansRequired = false) =>
    fieldErrorMessage(
      t,
      emptyMeansRequired && (code === 'INVALID_VALUE' || code === 'INVALID_TYPE')
        ? 'REQUIRED'
        : code,
    );

  const submit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      await onSubmit(values as CreateListingInput);
    } catch (error) {
      if (error instanceof ApiError && error.fields) {
        for (const [field, code] of Object.entries(error.fields)) {
          if (field in EMPTY) setError(field as keyof ListingFormValues, { message: code });
        }
      }
      setFormError(errorMessage(t, error));
    }
  });

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5">
      <Field
        label={t('listings.form.title')}
        hint={t('listings.form.count', { count: title.length, max: LIMITS.listingTitleMax })}
        error={message(errors.title?.message)}
      >
        {(input) => <Input dir="auto" {...input} {...register('title')} />}
      </Field>
      <Field
        label={t('listings.form.description')}
        hint={t('listings.form.count', {
          count: description.length,
          max: LIMITS.listingDescriptionMax,
        })}
        error={message(errors.description?.message)}
      >
        {(input) => <Textarea rows={6} {...input} {...register('description')} />}
      </Field>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field
          label={t('listings.form.price')}
          hint={t('listings.form.priceHint')}
          error={message(errors.price?.message, true)}
        >
          {(input) => (
            <Input
              type="number"
              inputMode="numeric"
              min={0}
              max={LIMITS.priceMax}
              step={1}
              {...input}
              {...register('price', { valueAsNumber: true })}
            />
          )}
        </Field>
        <div className="flex items-end">
          <Checkbox label={t('listings.form.negotiable')} {...register('negotiable')} />
        </div>
      </div>
      <div className="grid gap-5 sm:grid-cols-3">
        <Field label={t('listings.form.condition')} error={message(errors.condition?.message)}>
          {(input) => (
            <Select {...input} {...register('condition')}>
              {LISTING_CONDITIONS.map((key) => (
                <option key={key} value={key}>
                  {t(`conditions.${key}`)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field
          label={t('listings.form.category')}
          error={message(errors.categoryKey?.message, true)}
        >
          {(input) => (
            <Select {...input} {...register('categoryKey')}>
              <option value="">{t('listings.form.choose')}</option>
              {CATEGORY_KEYS.map((key) => (
                <option key={key} value={key}>
                  {t(`categories.${key}`)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label={t('listings.form.city')} error={message(errors.cityKey?.message, true)}>
          {(input) => (
            <Select {...input} {...register('cityKey')}>
              <option value="">{t('listings.form.choose')}</option>
              {sortedCities(t, i18n.language).map((city) => (
                <option key={city.key} value={city.key}>
                  {city.label}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </div>
      {formError && <Alert role="alert">{formError}</Alert>}
      <div>
        <Button type="submit" loading={isSubmitting}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
