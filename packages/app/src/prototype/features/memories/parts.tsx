import { formatDateTime, formatRelativeTime, useTranslation } from '@kaiwen-technologies/i18n';
import type { Memory } from '@kaiwen-technologies/api-client';
import { Badge, StatusIndicator, type Status } from '@kaiwen-technologies/ui';
import { ShieldCheckIcon, ShieldQuestionIcon } from 'lucide-react';
import * as React from 'react';
import { useLocale } from '../../../state/appearance';
import { DEMO_NOW } from '../../data';

type Loose = (key: string, options?: Record<string, unknown>) => string;

/** Label of a shared enumeration value (kind, validity, op, ...); an unknown value is shown as it is. */
export function useEnumLabel(): (group: string, value: string) => string {
  const { t, i18n } = useTranslation();
  return React.useCallback(
    (group, value) => {
      const key = `product.shell.enums.${group}.${value}`;
      return i18n.exists(key) ? (t as unknown as Loose)(key) : value;
    },
    [t, i18n],
  );
}

/** The reference clock of the demo: the fixtures are dated against it, so relative times are deterministic. */
export function useTimeFormat() {
  const { locale } = useLocale();
  return React.useMemo(
    () => ({
      relative: (iso: string) => {
        // a time after the demo clock (a freshly simulated write) reads as "now", never as the future
        const at = Math.min(Date.parse(iso), Date.parse(DEMO_NOW));
        return formatRelativeTime(locale, at, DEMO_NOW);
      },
      absolute: (iso: string) => formatDateTime(locale, iso),
    }),
    [locale],
  );
}

/** A time as relative text with the absolute time as its tooltip and machine-readable value. */
export function TimeText({ value, className }: { value: string; className?: string }) {
  const fmt = useTimeFormat();
  return (
    <time dateTime={value} title={fmt.absolute(value)} className={className}>
      {fmt.relative(value)}
    </time>
  );
}

/** `plain`: just the text (lists show the kind and revision of every row; a pill per cell is noise). */
export function KindBadge({ kind, plain = false }: { kind: string; plain?: boolean }) {
  const label = useEnumLabel();
  if (plain) return <span>{label('kind', kind)}</span>;
  return <Badge variant="outline">{label('kind', kind)}</Badge>;
}

const VALIDITY_TONE: Record<string, Status> = {
  current: 'success',
  needs_review: 'warning',
  disputed: 'danger',
  superseded: 'neutral',
};

export function ValidityBadge({ validity }: { validity: string }) {
  const label = useEnumLabel();
  return (
    <StatusIndicator
      status={VALIDITY_TONE[validity] ?? 'neutral'}
      label={label('validity', validity)}
    />
  );
}

export function RevisionBadge({ revision, plain = false }: { revision: number; plain?: boolean }) {
  const { t } = useTranslation();
  if (plain) return <span>{t('product.shell.common.revision', { revision })}</span>;
  return <Badge variant="secondary">{t('product.shell.common.revision', { revision })}</Badge>;
}

/** Evidence count and how much of it was checked. Text and icon, never colour alone. */
export function EvidenceIndicator({ memory }: { memory: Memory }) {
  const { t } = useTranslation();
  const total = memory.evidence_summary?.total ?? memory.evidence.length;
  if (total === 0)
    return (
      <span className="inline-flex items-center gap-1 text-muted-foreground">
        <ShieldQuestionIcon aria-hidden="true" className="size-3.5" />
        {t('product.memories.evidence.none')}
      </span>
    );
  const s = memory.evidence_summary;
  const checked = s ? s.verified + s.user_approved : 0;
  return (
    <span className="inline-flex items-center gap-1">
      <ShieldCheckIcon aria-hidden="true" className="size-3.5" />
      {t('product.memories.evidence.summary', { total, checked })}
    </span>
  );
}

/** Content is shown as plain text, never interpreted. */
export function PlainText({ children, className }: { children: string; className?: string }) {
  return (
    <pre
      className={`font-sans text-sm leading-relaxed wrap-break-word whitespace-pre-wrap ${className ?? ''}`}
    >
      {children}
    </pre>
  );
}
