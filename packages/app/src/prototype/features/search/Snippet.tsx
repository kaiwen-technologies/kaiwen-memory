import * as React from 'react';

const WINDOW = 90;
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** A short excerpt of the text around the first match, with the matched words marked. Text only, never markup. */
export function Snippet({ text, tokens }: { text: string; tokens: string[] }) {
  const lower = text.toLowerCase();
  const positions = tokens.map((t) => lower.indexOf(t)).filter((p) => p >= 0);
  const first = positions.length > 0 ? Math.min(...positions) : 0;
  const start = Math.max(0, first - WINDOW / 3);
  const end = Math.min(text.length, start + WINDOW * 2);
  const excerpt = `${start > 0 ? '…' : ''}${text.slice(start, end).replace(/\s+/g, ' ')}${end < text.length ? '…' : ''}`;
  if (tokens.length === 0) return <>{excerpt}</>;
  const parts = excerpt.split(new RegExp(`(${tokens.map(escape).join('|')})`, 'gi'));
  return (
    <>
      {parts.map((part, i) =>
        tokens.includes(part.toLowerCase()) ? (
          <mark key={i} className="rounded-sm bg-accent px-0.5 text-accent-foreground">
            {part}
          </mark>
        ) : (
          <React.Fragment key={i}>{part}</React.Fragment>
        ),
      )}
    </>
  );
}
