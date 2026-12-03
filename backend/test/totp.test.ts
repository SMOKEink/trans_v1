import { describe, expect, it } from 'vitest';
import {
  base32Decode,
  base32Encode,
  generate,
  generateSecret,
  hotp,
  otpauthUrl,
  timeStep,
  verify,
} from '../src/lib/totp';
import { decryptSecret, encryptSecret } from '../src/lib/secret-box';

const RFC_KEY = Buffer.from('12345678901234567890'); // the test key of RFC 4226 / 6238 (SHA-1)
const RFC_SECRET = base32Encode(RFC_KEY);

describe('F12 HOTP (RFC 4226 appendix D)', () => {
  const expected = [
    '755224',
    '287082',
    '359152',
    '969429',
    '338314',
    '254676',
    '287922',
    '162583',
    '399871',
    '520489',
  ];
  it.each(expected.map((code, counter) => [counter, code] as const))(
    'counter %i → %s',
    (counter, code) => {
      expect(hotp(RFC_KEY, counter)).toBe(code);
    },
  );
});

describe('F12 TOTP (RFC 6238 appendix B, SHA-1)', () => {
  // The RFC gives 8 digits; our 6 digits are the last 6 of them.
  it.each([
    [59, '94287082'],
    [1111111109, '07081804'],
    [1111111111, '14050471'],
    [1234567890, '89005924'],
    [2000000000, '69279037'],
    [20000000000, '65353130'],
  ])('T=%i → %s (8 digits) and its last 6 digits', (seconds, code8) => {
    expect(generate(RFC_SECRET, seconds * 1000, 8)).toBe(code8);
    expect(generate(RFC_SECRET, seconds * 1000)).toBe(code8.slice(2));
  });

  it('accepts the previous, current and next step, refuses two steps away', () => {
    const now = 1_700_000_000_000;
    const step = timeStep(now);
    expect(verify(RFC_SECRET, generate(RFC_SECRET, now), now)).toBe(step);
    expect(verify(RFC_SECRET, generate(RFC_SECRET, now - 30_000), now)).toBe(step - 1);
    expect(verify(RFC_SECRET, generate(RFC_SECRET, now + 30_000), now)).toBe(step + 1);
    expect(verify(RFC_SECRET, generate(RFC_SECRET, now - 60_000), now)).toBeNull();
    expect(verify(RFC_SECRET, generate(RFC_SECRET, now + 60_000), now)).toBeNull();
  });

  it('refuses codes that are not exactly 6 digits, and invalid secrets', () => {
    const now = 1_700_000_000_000;
    for (const bad of ['', '12345', '1234567', 'abcdef', ' 123456', '12 3456']) {
      expect(verify(RFC_SECRET, bad, now)).toBeNull();
    }
    expect(verify('not base32 !!', '123456', now)).toBeNull();
  });
});

describe('F12 base32 (RFC 4648)', () => {
  it.each([
    ['', ''],
    ['f', 'MY'],
    ['fo', 'MZXQ'],
    ['foo', 'MZXW6'],
    ['foob', 'MZXW6YQ'],
    ['fooba', 'MZXW6YTB'],
    ['foobar', 'MZXW6YTBOI'],
  ])('%s ↔ %s (no padding)', (plain, encoded) => {
    expect(base32Encode(Buffer.from(plain))).toBe(encoded);
    expect(base32Decode(encoded)?.toString()).toBe(plain);
  });

  it('round-trips random secrets; generated secrets are 20 bytes = 32 characters', () => {
    for (let i = 0; i < 50; i++) {
      const secret = generateSecret();
      expect(secret).toMatch(/^[A-Z2-7]{32}$/);
      expect(base32Encode(base32Decode(secret)!)).toBe(secret);
    }
  });

  it('ignores case, spaces and padding; refuses other characters', () => {
    expect(base32Decode('mzxw 6ytb oi==')?.toString()).toBe('foobar');
    expect(base32Decode('MZXW1')).toBeNull(); // "1" is not in the alphabet
  });
});

describe('F12 otpauth URI', () => {
  it('has the parameters authenticator apps expect', () => {
    expect(otpauthUrl('ABCDEFGH', 'kenza')).toBe(
      'otpauth://totp/jotia:kenza?secret=ABCDEFGH&issuer=jotia&algorithm=SHA1&digits=6&period=30',
    );
  });
});

describe('F12 secret-box (AES-256-GCM)', () => {
  it('round-trips, with a new iv every time', () => {
    const a = encryptSecret('JBSWY3DPEHPK3PXP');
    const b = encryptSecret('JBSWY3DPEHPK3PXP');
    expect(a).not.toBe(b);
    expect(a.startsWith('v1:')).toBe(true);
    expect(a).not.toContain('JBSWY3DPEHPK3PXP');
    expect(decryptSecret(a)).toBe('JBSWY3DPEHPK3PXP');
  });

  it('treats tampered, truncated or foreign values as invalid (null, no exception)', () => {
    const stored = encryptSecret('JBSWY3DPEHPK3PXP');
    const [version, iv, tag, data] = stored.split(':') as [string, string, string, string];
    const flipped = (data[0] === 'A' ? 'B' : 'A') + data.slice(1);
    expect(decryptSecret([version, iv, tag, flipped].join(':'))).toBeNull();
    expect(decryptSecret([version, iv, 'AAAA', data].join(':'))).toBeNull();
    expect(decryptSecret(['v2', iv, tag, data].join(':'))).toBeNull();
    for (const junk of ['', 'plain text', 'v1:::', 'v1:a:b', stored.slice(0, 20)]) {
      expect(decryptSecret(junk)).toBeNull();
    }
  });
});
