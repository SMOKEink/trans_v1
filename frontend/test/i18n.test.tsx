import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import i18n, { changeLanguage } from '../src/i18n';
import { fieldErrorMessage, errorMessage } from '../src/lib/errors';
import { ApiError } from '../src/lib/api';
import { NotFoundPage } from '../src/pages/NotFoundPage';

describe('languages', () => {
  it('switching to Arabic sets dir="rtl" and lang="ar"; back to French is ltr', async () => {
    await changeLanguage('ar');
    expect(document.documentElement.dir).toBe('rtl');
    expect(document.documentElement.lang).toBe('ar');
    await changeLanguage('fr');
    expect(document.documentElement.dir).toBe('ltr');
  });

  it('renders a page in the current language', async () => {
    await changeLanguage('ar');
    render(
      <MemoryRouter>
        <NotFoundPage />
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('الصفحة غير موجودة');
    await changeLanguage('en');
  });
});

describe('error messages', () => {
  it('translates server codes, with a fallback for unknown codes', async () => {
    await changeLanguage('en');
    const t = i18n.t.bind(i18n);
    expect(errorMessage(t, new ApiError(429, 'RATE_LIMITED'))).toBe(
      'Too many attempts. Please wait a moment.',
    );
    expect(errorMessage(t, new ApiError(400, 'SOMETHING_NEW'))).toBe(
      'Something went wrong. Please try again.',
    );
  });

  it('translates field codes with their limit', async () => {
    await changeLanguage('fr');
    const t = i18n.t.bind(i18n);
    expect(fieldErrorMessage(t, 'TOO_SHORT:8')).toBe('Au moins 8 caractères.');
    expect(fieldErrorMessage(t, undefined)).toBeUndefined();
    await changeLanguage('en');
  });
});
