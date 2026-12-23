import {
  FormField,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  cn,
} from '@kaiwen-technologies/ui';
import * as React from 'react';

/*
 * Shared page layout of the prototype. One set of rules instead of a grid per page:
 *  - filters sit in one row and are as wide as their content (FilterBar, SelectField);
 *  - a few short numbers are tiles in a row, not a narrow list with an empty page beside it (Stats);
 *  - term and value pairs flow into as many columns as fit (Facts);
 *  - a list beside a detail panel is only for LONG lists; a short list goes above its detail at full width;
 *  - a detail panel takes space only while something is selected.
 */

/** A titled section (level-2 heading, no card: sections are separated by a rule, not boxed). */
export function Section({
  title,
  description,
  children,
  id,
  className,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
  id?: string;
  className?: string;
}) {
  return (
    <section
      data-section={id}
      className={cn('flex flex-col gap-3 border-t pt-5 first:border-t-0 first:pt-0', className)}
    >
      <div className="flex flex-col gap-1">
        <h2 className="text-base font-medium">{title}</h2>
        {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
      </div>
      {children}
    </section>
  );
}

export interface FactItem {
  term: string;
  value: React.ReactNode;
  hint?: string;
  /** For long values (digests, notes): takes the whole row. */
  wide?: boolean;
}

/** Term and value pairs, in as many columns as the available width allows. */
export function Facts({ items, className }: { items: FactItem[]; className?: string }) {
  return (
    <dl
      className={cn(
        'grid grid-cols-[repeat(auto-fill,minmax(min(100%,14rem),1fr))] gap-x-6 gap-y-4 text-sm',
        className,
      )}
    >
      {items.map((i) => (
        <div key={i.term} className={cn('min-w-0', i.wide && 'col-span-full')}>
          <dt className="text-muted-foreground">{i.term}</dt>
          <dd className="mt-0.5 min-w-0 wrap-break-word">
            {i.value}
            {i.hint ? (
              <span className="mt-1 block text-xs text-muted-foreground">{i.hint}</span>
            ) : null}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** A few short numbers as equal tiles across the page. */
export function Stats({ items }: { items: { label: string; value: React.ReactNode }[] }) {
  return (
    <dl className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] gap-3">
      {items.map((i) => (
        <div
          key={i.label}
          className="flex min-w-0 flex-col justify-between gap-1 rounded-lg border bg-card px-4 py-3 text-card-foreground"
        >
          <dt className="text-xs text-muted-foreground">{i.label}</dt>
          <dd className="text-xl font-semibold tabular-nums">{i.value}</dd>
        </div>
      ))}
    </dl>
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
  className,
}: {
  label: string;
  items: { value: string; label: string }[];
  value: string;
  onChange: (value: string) => void;
  /** Validation message: marks the control invalid and is announced with it. */
  error?: string | undefined;
  className?: string;
}) {
  return (
    <FormField label={label} error={error} className={cn('gap-1.5 sm:w-auto', className)}>
      {(control) => (
        <Select
          items={items}
          // a value that left the list (a record that is no longer visible) shows as empty, never as its raw id
          value={items.some((i) => i.value === value) ? value : null}
          onValueChange={(v) => {
            if (typeof v === 'string') onChange(v);
          }}
        >
          <SelectTrigger {...control} className="w-full max-w-full sm:w-auto sm:min-w-48">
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
