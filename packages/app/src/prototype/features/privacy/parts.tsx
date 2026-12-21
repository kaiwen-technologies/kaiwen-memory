import * as React from 'react';

/** A titled section (level-2 heading, no card: sections are separated by a rule, not boxed). */
export function Section({
  title,
  description,
  children,
  id,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
  id?: string;
}) {
  return (
    <section
      data-section={id}
      className="flex flex-col gap-3 border-t pt-5 first:border-t-0 first:pt-0"
    >
      <div className="flex flex-col gap-1">
        <h2 className="text-base font-medium">{title}</h2>
        {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
      </div>
      {children}
    </section>
  );
}

/** Term and value pairs. */
export function Facts({
  items,
}: {
  items: { term: string; value: React.ReactNode; hint?: string }[];
}) {
  return (
    <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-[minmax(0,18rem)_minmax(0,1fr)]">
      {items.map((i) => (
        <div key={i.term} className="contents">
          <dt className="font-medium">{i.term}</dt>
          <dd className="min-w-0 wrap-break-word text-muted-foreground">
            {i.value}
            {i.hint ? <span className="mt-1 block text-xs">{i.hint}</span> : null}
          </dd>
        </div>
      ))}
    </dl>
  );
}
