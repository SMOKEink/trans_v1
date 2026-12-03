import { useTranslation } from 'react-i18next';
import {
  PASSWORD_MAX_BYTES,
  PASSWORD_MIN,
  hasSpecialCharacter,
  passwordByteLength,
} from '@jotia/shared';

// Live hints under a "new password" field: each rule from shared/ turns green while you type.
// (The words "met" / "not met" are for screen readers: colour alone is not enough.)
export function PasswordRules({ password }: { password: string }) {
  const { t } = useTranslation();
  const rules = [
    {
      key: 'length',
      ok: Array.from(password).length >= PASSWORD_MIN,
      text: t('auth.rules.length', { limit: PASSWORD_MIN }),
    },
    { key: 'special', ok: hasSpecialCharacter(password), text: t('auth.rules.special') },
    {
      key: 'bytes',
      ok: passwordByteLength(password) <= PASSWORD_MAX_BYTES,
      text: t('auth.rules.bytes', { limit: PASSWORD_MAX_BYTES }),
    },
  ];
  return (
    <ul className="flex flex-col gap-0.5">
      {rules.map((rule) => (
        <li key={rule.key} className={rule.ok ? 'text-green-700' : 'text-muted'}>
          <span aria-hidden="true">{rule.ok ? '✓' : '○'} </span>
          {rule.text}
          <span className="sr-only">
            {' '}
            — {rule.ok ? t('auth.rules.met') : t('auth.rules.notMet')}
          </span>
        </li>
      ))}
    </ul>
  );
}
