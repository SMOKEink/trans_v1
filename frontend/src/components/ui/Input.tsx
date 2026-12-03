import { forwardRef } from 'react';
import type { InputHTMLAttributes, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react';
import { ChevronDown } from 'lucide-react';

// Text controls share one look (6 px corners; the border keeps 3:1 contrast with white, WCAG
// 1.4.11). They are plain HTML elements, so React Hook Form's `register`
// works on them (forwardRef) and the browser keeps all its built-in accessibility.
const control =
  'w-full rounded-md border border-muted/80 bg-white px-3.5 py-2 text-base text-text transition-colors duration-150 placeholder:text-muted hover:border-text focus:border-green-700 focus-visible:outline-2 focus-visible:outline-offset-0 disabled:cursor-not-allowed disabled:bg-surface disabled:opacity-60 aria-[invalid=true]:border-2 aria-[invalid=true]:border-danger';

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  function Input({ className = '', ...rest }, ref) {
    return <input ref={ref} className={`${control} min-h-11 ${className}`} {...rest} />;
  },
);

export const Textarea = forwardRef<
  HTMLTextAreaElement,
  TextareaHTMLAttributes<HTMLTextAreaElement>
>(function Textarea({ className = '', rows = 4, ...rest }, ref) {
  // dir="auto": a textarea holds user content (any language): it aligns by what is typed.
  return (
    <textarea ref={ref} rows={rows} dir="auto" className={`${control} ${className}`} {...rest} />
  );
});

// Native <select> with our arrow (the arrow sits at the END side: it flips in Arabic).
export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(
  function Select({ className = '', children, ...rest }, ref) {
    return (
      <span className="relative block">
        <select
          ref={ref}
          className={`${control} min-h-11 appearance-none pe-10 ${className}`}
          {...rest}
        >
          {children}
        </select>
        <ChevronDown
          aria-hidden="true"
          className="pointer-events-none absolute end-3 top-1/2 size-5 -translate-y-1/2 text-text"
        />
      </span>
    );
  },
);
