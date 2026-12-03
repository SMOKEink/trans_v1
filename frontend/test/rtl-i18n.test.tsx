import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { changeLanguage } from '../src/i18n';
import { ListingCard, Pagination, Textarea } from '../src/components/ui';
import { MessageBubble } from '../src/features/chat/MessageBubble';
import {
  formatDateTime,
  formatDate,
  formatDay,
  formatFileSize,
  formatMessageTime,
  formatNumber,
  formatPrice,
  isolate,
  localeOf,
  timeAgo,
} from '../src/lib/format';
// Plain JavaScript scripts (run by `make check`, no build step): tested here with the other tests.
// @ts-expect-error -- no type declarations for a .mjs script
import { findHardcodedText } from '../../scripts/lib/hardcoded-text.mjs';
import {
  hasKey,
  missingKeys,
  parseAuditActions,
  parseObjectKeys,
  parseStringArray,
  parseValidationCodes,
  // @ts-expect-error -- no type declarations for a .mjs script
} from '../../scripts/lib/i18n-checks.mjs';

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = vi.fn();
});
afterEach(async () => {
  cleanup();
  await changeLanguage('en');
});

// ICU puts no-break spaces and direction marks inside numbers: compare with plain spaces.
const plain = (text: string) => text.replace(/[\s‎‏]+/g, ' ').trim();

describe('format.ts in three languages', () => {
  const day = new Date('2026-12-01T14:05:00');

  it('uses one locale per language', () => {
    expect([localeOf('en'), localeOf('fr'), localeOf('ar'), localeOf('xx')]).toEqual([
      'en-GB',
      'fr-FR',
      'ar-MA',
      'en-GB',
    ]);
  });

  it('prices', () => {
    expect(plain(formatPrice(1500, 'en'))).toBe('MAD 1,500');
    expect(plain(formatPrice(1500, 'fr'))).toBe('1 500 MAD');
    expect(formatPrice(1500, 'ar')).toContain('د.م.');
    expect(formatPrice(1500, 'ar')).toMatch(/1.500/); // Western digits
  });

  it('numbers', () => {
    expect(formatNumber(1234567, 'en')).toBe('1,234,567');
    expect(plain(formatNumber(1234567, 'fr'))).toBe('1 234 567');
    expect(formatNumber(1234567, 'ar')).not.toMatch(/[٠-٩]/); // never Arabic-Indic digits
  });

  it('long and medium dates', () => {
    expect(formatDate(day, 'en')).toBe('1 December 2026');
    expect(formatDate(day, 'fr')).toBe('1 décembre 2026');
    expect(formatDate(day, 'ar')).toContain('2026');
    expect(formatDate(day, 'ar')).toMatch(/[؀-ۿ]/); // Arabic month name
    expect(formatDay(day, 'fr')).toBe('1 déc. 2026');
    expect(formatDateTime(day, 'en')).toContain('14:05');
  });

  it('relative time', () => {
    const now = new Date('2026-12-01T12:00:00');
    const threeHoursAgo = new Date('2026-12-01T09:00:00');
    expect(timeAgo(threeHoursAgo, 'en', now)).toBe('3 hours ago');
    expect(timeAgo(threeHoursAgo, 'fr', now)).toBe('il y a 3 heures');
    expect(timeAgo(threeHoursAgo, 'ar', now)).toMatch(/[؀-ۿ]/);
  });

  it('chat time: only the hour today, day and hour otherwise', () => {
    const now = new Date('2026-12-01T20:00:00');
    expect(formatMessageTime(day, 'en', now)).toBe('14:05');
    expect(formatMessageTime(new Date('2026-11-20T09:30:00'), 'fr', now)).toContain('09:30');
  });

  it('file sizes use the unit of the language', () => {
    expect(plain(formatFileSize(340 * 1024, 'en'))).toBe('340 kB');
    expect(plain(formatFileSize(1.5 * 1024 * 1024, 'en'))).toBe('1.5 MB');
    expect(plain(formatFileSize(1.5 * 1024 * 1024, 'fr'))).toBe('1,5 Mo');
  });

  it('isolate() only wraps text that needs it', () => {
    expect(isolate('Blue bicycle', 'en')).toBe('Blue bicycle');
    expect(isolate('دراجة', 'fr')).toBe('⁨دراجة⁩');
    expect(isolate('Blue bicycle', 'ar')).toBe('⁨Blue bicycle⁩');
    expect(isolate('', 'ar')).toBe('');
  });
});

describe('user content is not translated and aligns by itself', () => {
  it('a listing title and a chat message use dir="auto"', async () => {
    await changeLanguage('fr');
    const listing = {
      id: 'a',
      title: 'دراجة هوائية زرقاء',
      price: 800,
      negotiable: false,
      condition: 'GOOD' as const,
      status: 'AVAILABLE' as const,
      cityKey: 'rabat',
      thumbUrl: null,
      createdAt: new Date().toISOString(),
    };
    render(
      <MemoryRouter>
        <ListingCard listing={listing} />
      </MemoryRouter>,
    );
    expect(screen.getByText('دراجة هوائية زرقاء').getAttribute('dir')).toBe('auto');
    cleanup();

    render(
      <MessageBubble
        mine={false}
        message={{
          id: 'm',
          conversationId: 'c',
          senderId: 'u',
          body: 'Salut, est-il disponible ?',
          createdAt: new Date().toISOString(),
          attachment: null,
        }}
      />,
    );
    expect(screen.getByText('Salut, est-il disponible ?').getAttribute('dir')).toBe('auto');
  });

  it('textareas (descriptions, bios, comments, messages) use dir="auto"', () => {
    render(<Textarea aria-label="x" />);
    expect(screen.getByLabelText('x').getAttribute('dir')).toBe('auto');
  });
});

describe('mirroring', () => {
  it('pagination arrows are rotated in Arabic (rtl: variant) and the page is rtl', async () => {
    await changeLanguage('ar');
    expect(document.documentElement.dir).toBe('rtl');
    const { container } = render(<Pagination page={2} pageCount={5} onPageChange={() => {}} />);
    const arrows = container.querySelectorAll('button svg');
    expect(arrows.length).toBe(2);
    for (const arrow of arrows) expect(arrow.getAttribute('class')).toContain('rtl:rotate-180');
  });

  // The CSS `rtl:` variant cannot run in jsdom, so we check the SOURCE: every directional icon
  // (arrows, chevrons left/right, the "send" paper plane) must carry an `rtl:` class.
  it('every directional icon in the source is mirrored', () => {
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const full = join(dir, name);
        if (statSync(full).isDirectory()) walk(full);
        else if (full.endsWith('.tsx')) files.push(full);
      }
    };
    walk(join(__dirname, '../src'));
    const directional = /<(ArrowLeft|ArrowRight|ChevronLeft|ChevronRight|Send)\b[^>]*>/g;
    let found = 0;
    for (const file of files) {
      for (const match of readFileSync(file, 'utf8').matchAll(directional)) {
        found += 1;
        expect(match[0], `${file}: ${match[1]}`).toMatch(/rtl:(rotate-180|-scale-x-100)/);
      }
    }
    expect(found).toBeGreaterThanOrEqual(4);
  });
});

describe('check-hardcoded-text detection', () => {
  const run = (source: string) => findHardcodedText(source).map((f: { text: string }) => f.text);

  it('flags JSX text, string children and visible attributes', () => {
    const source = `
      export const A = () => (
        <div>
          <h1>Welcome</h1>
          <p>{'Hello'}</p>
          <img alt="A bicycle" />
          <button aria-label="Close" title="Close" />
          <input placeholder="Your name" />
          <p>مرحبا</p>
        </div>
      );`;
    expect(run(source)).toEqual([
      'Welcome',
      'Hello',
      'A bicycle',
      'Close',
      'Close',
      'Your name',
      'مرحبا',
    ]);
  });

  it('accepts translations, numbers, punctuation, the brand and i18n-ignore', () => {
    const source = `
      export const A = () => (
        <div className="p-2 text-start" aria-label={t('a.b')}>
          <h1>{t('a.title')}</h1>
          <span>© 2026 · 12 / 50</span>
          <span>jotia</span>
          {/* i18n-ignore: code sample */}
          <code>curl -H</code>
          <code>npm run dev</code> {/* i18n-ignore: command */}
        </div>
      );`;
    expect(run(source)).toEqual([]);
  });
});

describe('check-i18n helpers', () => {
  it('reads arrays and object keys from TypeScript text, ignoring comments', () => {
    const source = `
      // export const FAKE = ['nope'] as const;
      export const LIST = [
        'a', // first
        'b_c',
      ] as const;
  export const MAP = {
  ONE: z.string(),
  TWO: z.number(),
  nested: z.object({
      deep: 1,
  }),
  } as const;`;
    expect(parseStringArray(source, 'LIST')).toEqual(['a', 'b_c']);
    expect(parseObjectKeys(source, 'MAP')).toEqual(['ONE', 'TWO', 'nested']);
    expect(() => parseStringArray(source, 'FAKE')).toThrow();
  });

  it('finds validation codes and audit actions', () => {
    const zod = "case 'x': return 'REQUIRED'; case 'y': return `TOO_SHORT:${n}`;";
    expect(parseValidationCodes(zod, ["z.refine(f, { message: 'PRICE_RANGE' })"]).sort()).toEqual(
      ['PRICE_RANGE', 'REQUIRED', 'TOO_SHORT'].sort(),
    );
    expect(parseAuditActions(["audit(tx, { action: 'USER_BANNED', x: 1 })"])).toEqual([
      'USER_BANNED',
    ]);
  });

  it('reports a missing key, and accepts plural forms', () => {
    const flat = { 'errors.A': 'a', 'n.msg_other': 'x' };
    expect(hasKey(flat, 'n.msg')).toBe(true);
    expect(
      missingKeys(flat, [
        { prefix: 'errors', values: ['A', 'B'] },
        { prefix: 'n', values: ['msg'] },
      ]),
    ).toEqual(['errors.B']);
  });
});
