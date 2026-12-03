import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';

// Sets the browser tab title: "<page> · jotia".
export function usePageTitle(title: string | undefined) {
  const { t } = useTranslation();
  useEffect(() => {
    const app = t('app.name');
    document.title = title ? `${title} · ${app}` : app;
  }, [title, t]);
}
