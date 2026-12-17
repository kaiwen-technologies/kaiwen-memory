import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@kaiwen-technologies/ui";
import * as React from "react";

/** A titled card whose title is a level-2 heading (the page's h1 is the PageHeader). */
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
    <Card data-section={id}>
      <CardHeader>
        <CardTitle role="heading" aria-level={2} className="text-base">
          {title}
        </CardTitle>
        {description ? <CardDescription>{description}</CardDescription> : null}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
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
            {i.hint ? (
              <span className="mt-1 block text-xs">{i.hint}</span>
            ) : null}
          </dd>
        </div>
      ))}
    </dl>
  );
}
