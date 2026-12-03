import { forwardRef, type InputHTMLAttributes, type ReactNode } from 'react';

// A checkbox with its label. The whole label is clickable.
interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label: ReactNode;
}

export const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(function Checkbox(
  { label, className = '', ...rest },
  ref,
) {
  return (
    <label className={`inline-flex min-h-11 cursor-pointer items-center gap-2 ${className}`}>
      <input ref={ref} type="checkbox" className="size-5 shrink-0 accent-green-700" {...rest} />
      <span className="text-base text-ink">{label}</span>
    </label>
  );
});
