import { useTranslation } from '@kaiwen-technologies/i18n';
import {
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@kaiwen-technologies/ui';
import * as React from 'react';
import { useEnumLabel } from '../memories/parts';
import type { DiffLine } from './lineDiff';
import { FramedTable } from '../../shell';

type Loose = (key: string, options?: Record<string, unknown>) => string;

export interface FieldChange {
  field: string;
  before: unknown;
  after: unknown;
}

export type { DiffLine };
export { lineDiff } from './lineDiff';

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
    <FramedTable>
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
    </FramedTable>
  );
}
