import type { ReactNode } from 'react';
import { Logo } from '../../components/Logo';
import { ZelligePhoto } from '../../components/ZelligePhoto';

// The frame of the login, sign-up and 2FA pages (design 06 §4): bordered, tight corners.
//  - Desktop: split layout — the form on a white card on the start side, a zellige photo panel on
//    the end side (logical sides: they swap in Arabic; the photo itself is never mirrored).
//  - Phone: a 120 px zellige strip on top of the card.
// The photo is decoration (alt="", aria-hidden): the form never sits on it.
export function AuthCard({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  return (
    <div className="mx-auto grid max-w-5xl overflow-hidden rounded-md border border-line bg-white lg:grid-cols-2">
      <ZelligePhoto
        name="green"
        sizes="(min-width: 1024px) 512px, 100vw"
        className="h-[120px] w-full lg:order-last lg:h-full lg:min-h-[36rem]"
      />
      <section className="p-6 sm:p-10">
        <div className="flex flex-col items-start">
          <Logo />
          <h1 className="mt-6 text-title">{title}</h1>
          {subtitle && <p className="mt-2 text-muted">{subtitle}</p>}
        </div>
        {children}
      </section>
    </div>
  );
}
