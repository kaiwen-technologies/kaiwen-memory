import {
  FormField,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Table,
  cn,
} from '@kaiwen-technologies/ui';
import * as React from 'react';
import { AdaptiveTable } from './AdaptiveTable';

/*
 * Shared page layout of the prototype. One set of rules instead of a grid per page:
 *  - every section is a panel with an edge, so neighbours never read as one text (Section, PANEL);
 *  - every table has a frame and a tinted header row, so it never reads as plain text (FramedTable);
 *  - a table that does not fit becomes cards, never a sideways scroll (AdaptiveTable);
 *  - tabs that do not fit go on in the next row, none is cut off (TABS);
 *  - filters sit in one row and are as wide as their content (FilterBar, SelectField);
 *  - a few short numbers are tiles in a row (Stats);
 *  - term and value pairs flow into as many columns as fit, or into ruled rows in a narrow panel (Facts);
 *  - texts side by side have a rule between them (Columns); a procedure is numbered tiles (Steps);
 *  - one setting is one ruled row: name and help first, control beside it (SettingRow);
 *  - a list beside a detail panel is only for LONG lists; a short list goes above its detail at full width;
 *  - a detail panel takes space only while something is selected.
 */

/**
 * For a detail that opens under its row: another detail above may close at the same time and move the
 * page, so the opened row is brought back into view. Put the ref on the row.
 */
export function useReveal<T extends HTMLElement>(open: boolean) {
  const ref = React.useRef<T>(null);
  React.useEffect(() => {
    // absent in the test DOM
    if (open) ref.current?.scrollIntoView?.({ block: 'nearest' });
  }, [open]);
  return ref;
}

/** For a `TabsList`: tabs that do not fit continue in the next row, so none is cut off on a narrow screen. */
export const TABS = cn(
  'min-h-9 max-w-full flex-wrap gap-y-0.5 group-data-horizontal/tabs:h-auto',
  '[&>[data-slot=tabs-trigger]]:h-[29px]',
);

/** The edge and padding of a panel (the same look as `Card`). */
export const PANEL =
  'rounded-xl bg-card p-5 text-card-foreground shadow-xs ring-1 ring-foreground/10';

/** Two blocks side by side with a rule between them (stacked on narrow screens); goes on their container. */
export const SPLIT = cn(
  'grid gap-6 lg:grid-cols-2 lg:gap-x-12',
  'lg:[&>*:nth-child(2)]:relative lg:[&>*:nth-child(2)]:before:absolute lg:[&>*:nth-child(2)]:before:inset-y-0',
  'lg:[&>*:nth-child(2)]:before:-start-6 lg:[&>*:nth-child(2)]:before:border-s lg:[&>*:nth-child(2)]:before:border-border',
);

/** A titled section (level-2 heading) in its own panel. `plain`: no panel, for content with its own frame. */
export function Section({
  title,
  description,
  children,
  id,
  plain = false,
  className,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
  id?: string;
  plain?: boolean;
  className?: string;
}) {
  return (
    <section
      data-section={id}
      className={cn('flex min-w-0 flex-col gap-4', plain ? 'gap-3 pt-2' : PANEL, className)}
    >
      <div className="flex flex-col gap-1">
        <h2 className="text-base font-semibold">{title}</h2>
        {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
      </div>
      {children}
    </section>
  );
}

/** A table with a frame and a tinted header row; its rows become cards where it does not fit (AdaptiveTable). */
export function FramedTable(props: React.ComponentProps<typeof Table>) {
  return (
    <AdaptiveTable className="overflow-hidden rounded-lg border bg-card [&_td]:px-3 [&_th]:bg-muted/60 [&_th]:px-3">
      <Table {...props} />
    </AdaptiveTable>
  );
}

/**
 * Titled texts. Up to three stand side by side with a rule between them (stacked on narrow screens);
 * more than three become ruled rows, title first, so texts of different length leave no holes.
 */
export function Columns({
  items,
  heading: Heading = 'h3',
}: {
  items: { title: string; body: React.ReactNode }[];
  /** `h4` when the list itself has a level-3 heading. */
  heading?: 'h3' | 'h4';
}) {
  const rows = items.length > 3;
  return (
    <ul
      className={cn('grid divide-y text-sm', !rows && 'lg:grid-cols-3 lg:divide-x lg:divide-y-0')}
    >
      {items.map((i) => (
        <li
          key={i.title}
          className={cn(
            'min-w-0 gap-x-8 gap-y-1 py-4 first:pt-0 last:pb-0',
            rows
              ? 'grid md:grid-cols-[minmax(0,1fr)_minmax(0,3fr)]'
              : 'flex flex-col lg:px-5 lg:py-0 lg:first:pl-0 lg:last:pr-0',
          )}
        >
          <Heading className="font-medium wrap-break-word">{i.title}</Heading>
          <p className="text-muted-foreground">{i.body}</p>
        </li>
      ))}
    </ul>
  );
}

/** A numbered procedure as equal tiles. `className` sets the columns. */
export function Steps({ items, className }: { items: string[]; className?: string }) {
  return (
    <ol className={cn('grid gap-3 text-sm', className)}>
      {items.map((text, i) => (
        <li key={text} className="flex min-w-0 gap-3 rounded-lg border bg-muted/30 p-3">
          <span
            aria-hidden="true"
            className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-medium text-primary-foreground"
          >
            {i + 1}
          </span>
          <span className="min-w-0 pt-0.5">{text}</span>
        </li>
      ))}
    </ol>
  );
}

/** Wraps `SettingRow`s with a rule between them. */
export function SettingRows({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-col divide-y border-y">{children}</div>;
}

/** One setting: its name and help on the left, its control on the right. */
export function SettingRow({
  label,
  help,
  children,
}: {
  label: React.ReactNode;
  help?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="grid items-center gap-x-8 gap-y-3 py-4 text-sm md:grid-cols-2">
      <div className="flex min-w-0 flex-col gap-1">
        {label}
        {help}
      </div>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export interface FactItem {
  term: string;
  value: React.ReactNode;
  hint?: string;
  /** For long values (digests, notes): takes the whole row. */
  wide?: boolean;
}

/** Term and value pairs, in as many columns as the available width allows; `rows`: one ruled row per pair. */
export function Facts({
  items,
  rows = false,
  className,
}: {
  items: FactItem[];
  rows?: boolean;
  className?: string;
}) {
  return (
    <div className="@container min-w-0">
      <dl
        className={cn(
          'text-sm',
          rows
            ? 'flex flex-col divide-y'
            : 'grid grid-cols-[repeat(auto-fill,minmax(min(100%,14rem),1fr))] gap-x-6 gap-y-4 max-lg:@max-lg:grid-cols-2 max-lg:@max-lg:gap-x-4',
          className,
        )}
      >
        {items.map((i) => (
          <div
            key={i.term}
            className={cn(
              'min-w-0',
              rows && 'grid grid-cols-2 items-center gap-4 py-2.5 first:pt-0 last:pb-0',
              !rows && i.wide && 'col-span-full',
            )}
          >
            <dt className="text-muted-foreground">{i.term}</dt>
            <dd className={cn('min-w-0 wrap-break-word', !rows && 'mt-0.5')}>
              {i.value}
              {i.hint ? (
                <span className="mt-1 block text-xs text-muted-foreground">{i.hint}</span>
              ) : null}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** A few short numbers as equal tiles across the page. */
export function Stats({ items }: { items: { label: string; value: React.ReactNode }[] }) {
  return (
    <div className="@container min-w-0">
      <dl className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] gap-3 max-lg:@max-2xl:grid-cols-2 max-lg:@max-2xl:[&>:last-child:nth-child(odd)]:col-span-2">
        {items.map((i) => (
          <div
            key={i.label}
            className="flex min-w-0 flex-col justify-between gap-1 rounded-lg border bg-card px-4 py-3 text-card-foreground"
          >
            <dt className="text-xs text-muted-foreground">{i.label}</dt>
            <dd className="text-lg font-semibold wrap-break-word tabular-nums">{i.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** Filters in one row; they wrap on narrow screens. */
export function FilterBar({ className, ...props }: React.ComponentProps<'div'>) {
  return <div className={cn('flex flex-wrap items-end gap-x-4 gap-y-3', className)} {...props} />;
}

/** A labelled select sized to its content (full width on a phone). */
export function SelectField({
  label,
  items,
  value,
  onChange,
  error,
  fill = false,
  className,
}: {
  label: string;
  items: { value: string; label: string }[];
  value: string;
  onChange: (value: string) => void;
  /** Validation message: marks the control invalid and is announced with it. */
  error?: string | undefined;
  /** Shares the free width of the row instead of being as wide as its content. */
  fill?: boolean;
  className?: string;
}) {
  return (
    <FormField
      label={label}
      error={error}
      className={cn('gap-1.5 sm:w-auto', fill && 'min-w-0 sm:flex-1', className)}
    >
      {(control) => (
        <Select
          items={items}
          // a value that left the list (a record that is no longer visible) shows as empty, never as its raw id
          value={items.some((i) => i.value === value) ? value : null}
          onValueChange={(v) => {
            if (typeof v === 'string') onChange(v);
          }}
        >
          <SelectTrigger
            {...control}
            className={cn('w-full max-w-full', !fill && 'sm:w-auto sm:min-w-48')}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent alignItemWithTrigger={false}>
            {items.map((i) => (
              <SelectItem key={i.value} value={i.value}>
                {i.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </FormField>
  );
}
