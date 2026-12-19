import { useTranslation } from '@kaiwen-technologies/i18n';
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@kaiwen-technologies/ui';
import * as React from 'react';
import { useEnumLabel } from '../memories/parts';

type Loose = (key: string, options?: Record<string, unknown>) => string;

export interface FieldChange {
  field: string;
  before: unknown;
  after: unknown;
}

export interface DiffLine {
  op: 'equal' | 'add' | 'remove';
  text: string;
}

/** Longest-common-subsequence line diff (bounded: a very long text falls back to a positional comparison). */
export function lineDiff(before: string, after: string): DiffLine[] {
  const a = before === '' ? [] : before.split('\n');
  const b = after === '' ? [] : after.split('\n');
  if (a.length * b.length > 250_000) {
    const out: DiffLine[] = [];
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      if (a[i] === b[i]) out.push({ op: 'equal', text: a[i] ?? '' });
      else {
        if (a[i] !== undefined) out.push({ op: 'remove', text: a[i]! });
        if (b[i] !== undefined) out.push({ op: 'add', text: b[i]! });
      }
    }
    return out;
  }
  const n = a.length;
  const m = b.length;
  const table: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      table[i]![j] =
        a[i] === b[j] ? table[i + 1]![j + 1]! + 1 : Math.max(table[i + 1]![j]!, table[i]![j + 1]!);
  const out: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      out.push({ op: 'equal', text: a[i]! });
      i++;
      j++;
    } else if (table[i + 1]![j]! >= table[i]![j + 1]!) out.push({ op: 'remove', text: a[i++]! });
    else out.push({ op: 'add', text: b[j++]! });
  }
  while (i < n) out.push({ op: 'remove', text: a[i++]! });
  while (j < m) out.push({ op: 'add', text: b[j++]! });
  return out;
}

const MAX_LINES = 200;

/** Text of a comparison, line by line. Added and removed lines carry a sign and a hidden word, not only a colour. */
export function LineDiff({ lines, label }: { lines: DiffLine[]; label: string }) {
  const { t } = useTranslation();
  const shown = lines.slice(0, MAX_LINES);
  return (
    <div className="flex flex-col gap-1">
      <ul
        aria-label={label}
        className="overflow-x-auto rounded-md border bg-muted/30 font-mono text-xs leading-relaxed"
      >
        {shown.map((line, i) => (
          <li
            key={i}
            data-op={line.op}
            className={
              line.op === 'add'
                ? 'flex gap-2 bg-success-subtle px-2 whitespace-pre-wrap'
                : line.op === 'remove'
                  ? 'flex gap-2 bg-danger-subtle px-2 whitespace-pre-wrap'
                  : 'flex gap-2 px-2 whitespace-pre-wrap text-muted-foreground'
            }
          >
            <span aria-hidden="true" className="select-none">
              {line.op === 'add' ? '+' : line.op === 'remove' ? '-' : ' '}
            </span>
            {line.op !== 'equal' ? (
              <span className="sr-only">
                {line.op === 'add'
                  ? t('product.history.diff.added')
                  : t('product.history.diff.removed')}
              </span>
            ) : null}
            <span className="min-w-0 wrap-break-word">{line.text === '' ? ' ' : line.text}</span>
          </li>
        ))}
      </ul>
      {lines.length > MAX_LINES ? (
        <p className="text-xs text-muted-foreground">
          {t('product.history.diff.omitted', { count: lines.length - MAX_LINES })}
        </p>
      ) : null}
    </div>
  );
}

const ENUM_FIELDS: Record<string, string> = {
  kind: 'kind',
  status: 'status',
  verification: 'verification',
};

/** The changed fields of a revision as a table: field, before, after. Long text goes to `LineDiff`. */
export function FieldDiffTable({ fields, caption }: { fields: FieldChange[]; caption: string }) {
  const { t, i18n } = useTranslation();
  const enumLabel = useEnumLabel();
  const fieldLabel = (f: string) => {
    const key = `product.history.fields.${f}`;
    return i18n.exists(key) ? (t as unknown as Loose)(key) : f;
  };
  const value = (f: FieldChange['field'], v: unknown): React.ReactNode => {
    if (v === null || v === undefined || v === '')
      return <span className="text-muted-foreground">{t('product.history.diff.none')}</span>;
    if (typeof v === 'boolean')
      return v ? t('product.history.diff.yes') : t('product.history.diff.no');
    if (typeof v === 'string' && ENUM_FIELDS[f]) return enumLabel(ENUM_FIELDS[f]!, v);
    return String(v);
  };
  return (
    <Table>
      <TableCaption className="sr-only">{caption}</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead scope="col">{t('product.history.diff.field')}</TableHead>
          <TableHead scope="col">{t('product.history.diff.before')}</TableHead>
          <TableHead scope="col">{t('product.history.diff.after')}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {fields.map((f) => (
          <TableRow key={f.field}>
            <TableCell className="font-medium">{fieldLabel(f.field)}</TableCell>
            {f.field === 'content' ? (
              <TableCell colSpan={2} className="text-muted-foreground">
                {t('product.history.diff.seeLines')}
              </TableCell>
            ) : (
              <>
                <TableCell className="wrap-break-word whitespace-normal">
                  {value(f.field, f.before)}
                </TableCell>
                <TableCell className="wrap-break-word whitespace-normal">
                  {value(f.field, f.after)}
                </TableCell>
              </>
            )}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
