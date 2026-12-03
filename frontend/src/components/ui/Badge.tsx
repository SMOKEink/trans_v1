import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { ListingCondition, ListingStatus } from '@jotia/shared';

// Small label with tight corners and a thin border. Every tone keeps AA contrast between its
// text and its background.
const tones = {
  neutral: 'border-line bg-surface text-ink',
  outline: 'border-muted/50 bg-white text-muted',
  green: 'border-green-700/20 bg-green-50 text-green-700',
  solidGreen: 'border-green-700 bg-green-700 text-white',
  amber: 'border-amber/40 bg-white text-amber',
  ink: 'border-ink bg-ink text-white',
  danger: 'border-danger/60 bg-white text-danger',
};
export type BadgeTone = keyof typeof tones;

export function Badge({ tone = 'neutral', children }: { tone?: BadgeTone; children: ReactNode }) {
  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-semibold ${tones[tone]}`}
    >
      {children}
    </span>
  );
}

// Condition (design 06 §3): new → solid green; like new → light green; good / fair → neutral;
// for parts → outlined grey. The word is always there, the colour only helps.
const conditionTone: Record<ListingCondition, BadgeTone> = {
  NEW: 'solidGreen',
  LIKE_NEW: 'green',
  GOOD: 'neutral',
  FAIR: 'neutral',
  FOR_PARTS: 'outline',
};

export function ConditionBadge({ condition }: { condition: ListingCondition }) {
  const { t } = useTranslation();
  return <Badge tone={conditionTone[condition]}>{t(`conditions.${condition}`)}</Badge>;
}

// Status: Reserved → amber, Sold → ink, Removed → danger outline. (Available needs no badge.)
const statusTone: Partial<Record<ListingStatus, BadgeTone>> = {
  RESERVED: 'amber',
  SOLD: 'ink',
  REMOVED: 'danger',
};

export function StatusBadge({ status }: { status: ListingStatus }) {
  const { t } = useTranslation();
  const tone = statusTone[status];
  if (!tone) return null;
  return <Badge tone={tone}>{t(`statuses.${status}`)}</Badge>;
}
