import { useState } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import i18n, { changeLanguage } from '../src/i18n';
import {
  Checkbox,
  ConditionBadge,
  Dialog,
  Field,
  Input,
  ListingCard,
  Pagination,
  PriceTag,
  StatusBadge,
  Tabs,
  pageWindow,
} from '../src/components/ui';
import { formatPrice, sortedCities, timeAgo } from '../src/lib/format';

// jsdom does not implement the native <dialog> methods: a tiny stand-in is enough for the tests.
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute('open');
  };
});

afterEach(async () => {
  cleanup();
  await changeLanguage('en');
});

// \s also matches the no-break spaces that ICU puts inside prices.
const plain = (text: string | null) => (text ?? '').replace(/\s+/g, ' ');

describe('PriceTag', () => {
  it('formats whole MAD amounts in each language', async () => {
    await changeLanguage('en');
    const { unmount } = render(<PriceTag amount={1500} />);
    expect(plain(document.body.textContent)).toBe('MAD 1,500');
    unmount();

    await changeLanguage('fr');
    const fr = render(<PriceTag amount={1500} />);
    expect(plain(document.body.textContent)).toMatch(/^1 500 MAD$/);
    fr.unmount();

    await changeLanguage('ar');
    render(<PriceTag amount={1500} />);
    expect(document.body.textContent).toBe(formatPrice(1500, 'ar'));
    expect(document.body.textContent).toMatch(/1[.,٬]?500/);
  });

  it('shows the "negotiable" mark only when asked', async () => {
    const { rerender } = render(<PriceTag amount={20} />);
    expect(screen.queryByText('Negotiable')).toBeNull();
    rerender(<PriceTag amount={20} negotiable />);
    expect(screen.getByText('Negotiable')).toBeTruthy();
  });
});

describe('badges', () => {
  it('ConditionBadge shows the translated label', async () => {
    render(<ConditionBadge condition="LIKE_NEW" />);
    expect(screen.getByText('Like new')).toBeTruthy();
    cleanup();
    await changeLanguage('fr');
    render(<ConditionBadge condition="FOR_PARTS" />);
    expect(screen.getByText('Pour pièces')).toBeTruthy();
  });

  it('StatusBadge shows Reserved / Sold but nothing for Available', () => {
    const { container, rerender } = render(<StatusBadge status="RESERVED" />);
    expect(screen.getByText('Reserved')).toBeTruthy();
    rerender(<StatusBadge status="AVAILABLE" />);
    expect(container.textContent).toBe('');
  });
});

describe('Dialog', () => {
  function Demo({ onClosed }: { onClosed: () => void }) {
    const [open, setOpen] = useState(true);
    return (
      <Dialog
        open={open}
        title="Remove listing"
        onClose={() => {
          setOpen(false);
          onClosed();
        }}
      >
        <p>Are you sure?</p>
      </Dialog>
    );
  }

  it('opens, is named by its title, and closes with Escape (cancel event)', () => {
    const onClosed = vi.fn();
    const { container } = render(<Demo onClosed={onClosed} />);
    const dialog = container.querySelector('dialog')!;
    expect(dialog.hasAttribute('open')).toBe(true);
    expect(screen.getByRole('dialog', { name: 'Remove listing' })).toBeTruthy();
    // The browser fires "cancel" when the user presses Escape.
    fireEvent(dialog, new Event('cancel', { cancelable: true }));
    expect(onClosed).toHaveBeenCalledTimes(1);
    expect(dialog.hasAttribute('open')).toBe(false);
  });

  it('closes with the close button', () => {
    const onClosed = vi.fn();
    render(<Demo onClosed={onClosed} />);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClosed).toHaveBeenCalledTimes(1);
  });
});

describe('Pagination', () => {
  it('marks the current page, calls onPageChange and disables the ends', () => {
    const onPageChange = vi.fn();
    render(<Pagination page={1} pageCount={5} onPageChange={onPageChange} />);
    expect(screen.getByRole('button', { name: 'Page 1' }).getAttribute('aria-current')).toBe(
      'page',
    );
    expect(
      (screen.getByRole('button', { name: 'Previous page' }) as HTMLButtonElement).disabled,
    ).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
    expect(onPageChange).toHaveBeenCalledWith(2);
    fireEvent.click(screen.getByRole('button', { name: 'Page 3' }));
    expect(onPageChange).toHaveBeenCalledWith(3);
  });

  it('renders nothing for a single page', () => {
    const { container } = render(<Pagination page={1} pageCount={1} onPageChange={() => {}} />);
    expect(container.textContent).toBe('');
  });

  it('shortens long ranges with gaps', () => {
    expect(pageWindow(10, 20)).toEqual([1, 'gap', 8, 9, 10, 11, 12, 'gap', 20]);
    expect(pageWindow(2, 3)).toEqual([1, 2, 3]);
  });

  it('prev/next icons carry the rtl:rotate-180 class so they mirror in Arabic', () => {
    render(<Pagination page={2} pageCount={5} onPageChange={() => {}} />);
    const previous = screen.getByRole('button', { name: 'Previous page' }).querySelector('svg')!;
    const next = screen.getByRole('button', { name: 'Next page' }).querySelector('svg')!;
    expect(previous.getAttribute('class')).toContain('rtl:rotate-180');
    expect(next.getAttribute('class')).toContain('rtl:rotate-180');
  });
});

describe('Field', () => {
  it('connects label, hint and error to the control', () => {
    render(
      <Field label="Title" hint="At most 80 characters" error="Required.">
        {(control) => <Input {...control} />}
      </Field>,
    );
    const input = screen.getByLabelText('Title');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    const describedBy = input.getAttribute('aria-describedby')!.split(' ');
    expect(describedBy).toHaveLength(2);
    const text = describedBy.map((id) => document.getElementById(id)?.textContent);
    expect(text).toEqual(['At most 80 characters', 'Required.']);
  });

  it('has no aria-invalid / aria-describedby when everything is fine', () => {
    render(<Field label="Title">{(control) => <Input {...control} />}</Field>);
    const input = screen.getByLabelText('Title');
    expect(input.hasAttribute('aria-invalid')).toBe(false);
    expect(input.hasAttribute('aria-describedby')).toBe(false);
  });

  it('Checkbox label is clickable', () => {
    render(<Checkbox label="Negotiable" />);
    const box = screen.getByLabelText('Negotiable') as HTMLInputElement;
    fireEvent.click(screen.getByText('Negotiable'));
    expect(box.checked).toBe(true);
  });
});

describe('Tabs', () => {
  const tabs = [
    { id: 'a', label: 'First' },
    { id: 'b', label: 'Second' },
  ];

  it('arrow keys move the selection (reversed in RTL)', async () => {
    const onChange = vi.fn();
    const { unmount } = render(
      <Tabs label="Demo" tabs={tabs} value="a" onChange={onChange}>
        content
      </Tabs>,
    );
    fireEvent.keyDown(screen.getByRole('tab', { name: 'First' }), { key: 'ArrowRight' });
    expect(onChange).toHaveBeenLastCalledWith('b');
    unmount();

    await changeLanguage('ar');
    render(
      <Tabs label="Demo" tabs={tabs} value="a" onChange={onChange}>
        content
      </Tabs>,
    );
    fireEvent.keyDown(screen.getAllByRole('tab')[0], { key: 'ArrowLeft' });
    expect(onChange).toHaveBeenLastCalledWith('b');
  });
});

describe('ListingCard', () => {
  const listing = {
    id: 'abc',
    title: 'Blue bicycle',
    price: 800,
    negotiable: true,
    condition: 'GOOD' as const,
    status: 'RESERVED' as const,
    cityKey: 'rabat',
    thumbUrl: null,
    createdAt: new Date(Date.now() - 3 * 3600 * 1000).toISOString(),
  };

  it('is one link with price, translated city, time ago, condition and status', () => {
    render(
      <MemoryRouter>
        <ListingCard listing={listing} />
      </MemoryRouter>,
    );
    const link = screen.getByRole('link');
    expect(link.getAttribute('href')).toBe('/listings/abc');
    expect(link.textContent).toContain('Blue bicycle');
    expect(link.textContent).toContain('Rabat');
    expect(link.textContent).toContain('3 hours ago');
    expect(link.textContent).toContain('Good');
    expect(link.textContent).toContain('Reserved');
    // no photo → a grey placeholder with a camera icon, no <img> to download
    expect(link.querySelector('img')).toBeNull();
    expect(link.querySelector('svg.lucide-camera')).not.toBeNull();
  });
});

describe('format helpers', () => {
  it('timeAgo follows the language', () => {
    const now = new Date('2026-12-01T12:00:00Z');
    const past = new Date('2026-11-28T12:00:00Z');
    expect(timeAgo(past, 'en', now)).toBe('3 days ago');
    expect(timeAgo(past, 'fr', now)).toBe('il y a 3 jours');
  });

  it('sortedCities sorts in the current language and puts "other" last', async () => {
    await changeLanguage('fr');
    const fr = sortedCities(i18n.t.bind(i18n), 'fr').map((city) => city.label);
    expect(fr[0]).toBe('Agadir');
    expect(fr.at(-1)).toBe('Autre');
    expect(fr.indexOf('Fès')).toBeLessThan(fr.indexOf('Guelmim')); // accents sorted like the letter
    await changeLanguage('ar');
    const ar = sortedCities(i18n.t.bind(i18n), 'ar').map((city) => city.label);
    expect(ar.at(-1)).toBe('أخرى');
    expect(ar).toHaveLength(41);
  });
});
