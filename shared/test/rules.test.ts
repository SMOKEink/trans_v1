import { describe, expect, it } from 'vitest';
import { emailSchema, passwordSchema, usernameSchema } from '../src';

function codes(result: { success: boolean; error?: { issues: { message: string }[] } }) {
  return result.success ? [] : result.error!.issues.map((issue) => issue.message);
}

describe('usernameSchema', () => {
  it('accepts a valid username and lowercases it', () => {
    expect(usernameSchema.parse('  Karim_99 ')).toBe('karim_99');
  });

  it('refuses names that are too short or too long', () => {
    expect(codes(usernameSchema.safeParse('ab'))).toContain('TOO_SHORT:3');
    expect(codes(usernameSchema.safeParse('a'.repeat(21)))).toContain('TOO_LONG:20');
  });

  it('must start with a letter and use allowed characters only', () => {
    expect(codes(usernameSchema.safeParse('9lives'))).toContain('USERNAME_CHARACTERS');
    expect(codes(usernameSchema.safeParse('bad name'))).toContain('USERNAME_CHARACTERS');
    expect(codes(usernameSchema.safeParse('مرحبا'))).toContain('USERNAME_CHARACTERS');
  });

  it('refuses reserved words anywhere and the deleted- prefix', () => {
    for (const name of ['superadmin', 'the_jotia', 'staffer', 'mysupport', 'moderator1']) {
      expect(codes(usernameSchema.safeParse(name))).toContain('USERNAME_RESERVED');
    }
    expect(codes(usernameSchema.safeParse('deleted-abc'))).toContain('USERNAME_RESERVED');
  });

  it('refuses a non-string with a code, never a sentence', () => {
    expect(codes(usernameSchema.safeParse(42))).toEqual(['INVALID_TYPE']);
    expect(codes(usernameSchema.safeParse(undefined))).toEqual(['REQUIRED']);
  });
});

describe('passwordSchema', () => {
  it('accepts 8+ characters with one special character (any language)', () => {
    expect(passwordSchema.safeParse('hello123!').success).toBe(true);
    expect(passwordSchema.safeParse('كلمةسر سرية').success).toBe(true); // space is special
  });

  it('may contain the username', () => {
    expect(passwordSchema.safeParse('karim_99-pass').success).toBe(true);
  });

  it('refuses short passwords and passwords without a special character', () => {
    expect(codes(passwordSchema.safeParse('a!b'))).toContain('TOO_SHORT:8');
    expect(codes(passwordSchema.safeParse('abcdefgh1'))).toContain('PASSWORD_NEEDS_SPECIAL');
    expect(codes(passwordSchema.safeParse('motdepasséé'))).toContain('PASSWORD_NEEDS_SPECIAL');
  });

  it('refuses more than 72 bytes (bcrypt limit), counting bytes not characters', () => {
    expect(passwordSchema.safeParse('!'.repeat(72)).success).toBe(true);
    expect(codes(passwordSchema.safeParse('!'.repeat(73)))).toContain('TOO_LONG_BYTES:72');
    // Arabic letters take 2 bytes each in UTF-8: 37 letters = 74 bytes.
    expect(codes(passwordSchema.safeParse('!' + 'س'.repeat(36)))).toContain('TOO_LONG_BYTES:72');
  });
});

describe('emailSchema', () => {
  it('trims and lowercases', () => {
    expect(emailSchema.parse('  Karim@Example.MA ')).toBe('karim@example.ma');
  });

  it('refuses invalid or too long emails', () => {
    expect(codes(emailSchema.safeParse('not-an-email'))).toContain('INVALID_EMAIL');
    expect(codes(emailSchema.safeParse(`${'a'.repeat(250)}@x.ma`))).toContain('TOO_LONG:254');
  });
});
