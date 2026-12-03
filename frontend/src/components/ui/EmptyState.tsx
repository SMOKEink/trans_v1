import type { ElementType, ReactNode } from 'react';
import { ZelligeFrame } from '../ZelligePhoto';
import type { ZelligeName } from '../../assets/zellige/photos';

// "Nothing here yet" box: a zellige photo in a rounded frame next to the message (design §5).
// The text sits on the white card, never on the photo. Used for empty lists and the 404 page.
// `headingLevel` lets a page choose h1 (full-page states) or h2/h3 (a section of a page).
// `photo` lets a page pick another zellige so two pages don't show the same image.
interface EmptyStateProps {
  icon?: ElementType;
  title: string;
  text?: string;
  action?: ReactNode; // usually a <ButtonLink>
  headingLevel?: 'h1' | 'h2' | 'h3';
  photo?: ZelligeName;
}

export function EmptyState({
  icon: Icon,
  title,
  text,
  action,
  headingLevel = 'h2',
  photo = 'detail',
}: EmptyStateProps) {
  const Heading = headingLevel;
  return (
    <div className="flex flex-col items-center gap-6 rounded-md border border-line bg-white p-6 text-center sm:flex-row sm:p-8 sm:text-start">
      <ZelligeFrame name={photo} className="h-28 w-40 shrink-0 sm:h-36 sm:w-28" />
      <div className="flex flex-col items-center sm:items-start">
        {Icon && (
          <span className="mb-3 inline-flex size-10 items-center justify-center rounded-md bg-green-50 text-green-700">
            <Icon aria-hidden="true" className="size-5" />
          </span>
        )}
        <Heading className="text-section font-semibold">{title}</Heading>
        {text && <p className="mt-2 max-w-md text-muted">{text}</p>}
        {action && <div className="mt-5">{action}</div>}
      </div>
    </div>
  );
}
