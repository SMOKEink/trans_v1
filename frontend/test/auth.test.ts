import { describe, expect, it } from 'vitest';
import { safeNext } from '../src/features/auth/auth-api';

describe('safeNext (?next= after login)', () => {
  it('follows a path on our own site', () => {
    expect(safeNext('/settings/security')).toBe('/settings/security');
    expect(safeNext('/search?q=bike')).toBe('/search?q=bike');
  });

  it('falls back to the home page for anything else', () => {
    for (const bad of [
      null,
      '',
      'https://evil.com',
      '//evil.com',
      '/\\evil.com',
      'javascript:alert(1)',
    ]) {
      expect(safeNext(bad)).toBe('/');
    }
  });
});
