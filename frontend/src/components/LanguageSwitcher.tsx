import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { Languages } from 'lucide-react';
import type { Language } from '@jotia/shared';
import { useToast } from './toast/toast-context';
import { errorMessage } from '../lib/errors';
import { saveLanguageRequest } from '../features/auth/auth-api';
import { CURRENT_USER_KEY, useCurrentUser } from '../lib/current-user';
import { type AppLanguage, SUPPORTED_LANGUAGES, changeLanguage, currentLanguage } from '../i18n';

// Language switcher: saves the choice in the browser (and in the profile when logged in — F01/F15).
export function LanguageSwitcher({ onChange }: { onChange?: (language: AppLanguage) => void }) {
  const { t } = useTranslation();
  const { data: user } = useCurrentUser();
  const queryClient = useQueryClient();
  const toast = useToast();
  return (
    <label className="inline-flex items-center gap-1.5 text-sm">
      <Languages aria-hidden="true" className="size-4 text-text" />
      <span className="sr-only">{t('language.label')}</span>
      <select
        value={currentLanguage()}
        onChange={(event) => {
          const language = event.target.value as AppLanguage;
          void changeLanguage(language);
          onChange?.(language);
          if (user) {
            // Logged in: remember the choice in the profile too. The page already switched, so
            // only a failure is announced (success is visible: the whole page changed).
            saveLanguageRequest(language.toUpperCase() as Language)
              .then((updated) => queryClient.setQueryData(CURRENT_USER_KEY, updated))
              .catch((error) => toast.error(errorMessage(t, error)));
          }
        }}
        className="min-h-9 cursor-pointer rounded-md border border-muted bg-white py-1 ps-2.5 pe-3 text-sm font-medium text-ink transition-colors hover:border-ink"
      >
        {SUPPORTED_LANGUAGES.map((language) => (
          <option key={language} value={language}>
            {t(`language.${language}`)}
          </option>
        ))}
      </select>
    </label>
  );
}
