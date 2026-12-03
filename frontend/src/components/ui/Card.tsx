import type { HTMLAttributes } from 'react';

// A white box (6 px corners, thin border, no shadow): the base of lists, forms and settings.
export function Card({ className = '', ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={`rounded-md border border-line bg-white p-5 ${className}`} {...rest} />;
}
