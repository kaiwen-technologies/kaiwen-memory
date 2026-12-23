import { cn } from '@kaiwen-technologies/ui';
import * as React from 'react';

/** Longer cell texts, and actions, take a whole line of the card. */
const LONG_TEXT = 36;
/** A long text in a column narrower than this (px) is a tall strip of single words. */
const READABLE = 160;

const isLong = (cell: HTMLElement) => (cell.textContent ?? '').length > LONG_TEXT;

const ROLES: [selector: string, role: string][] = [
  ['table', 'table'],
  ['thead, tbody', 'rowgroup'],
  ['tr', 'row'],
  ['th', 'columnheader'],
  ['td', 'cell'],
];

/** The look of a stacked table: every row is a card, its first cell the title, the others a label over a value. */
const STACKED = cn(
  '[&[data-stacked]_table]:block [&[data-stacked]_tbody]:block [&[data-stacked]_thead]:sr-only',
  '[&[data-stacked]_tbody_tr]:grid [&[data-stacked]_tbody_tr]:gap-x-4 [&[data-stacked]_tbody_tr]:gap-y-2.5 [&[data-stacked]_tbody_tr]:p-3.5',
  '[&[data-stacked]_tbody_tr]:grid-cols-[repeat(auto-fill,minmax(min(100%,8rem),1fr))]',
  '[&[data-stacked]_td]:block [&[data-stacked]_td]:min-w-0 [&[data-stacked]_td]:p-0 [&[data-stacked]_td]:wrap-break-word [&[data-stacked]_td]:whitespace-normal',
  '[&[data-stacked]_td:first-child]:col-span-full [&[data-stacked]_td:first-child]:font-medium [&[data-stacked]_td[data-wide]]:col-span-full [&[data-stacked]_td:empty]:hidden',
  '[&[data-stacked]_td:not(:first-child)]:before:mb-0.5 [&[data-stacked]_td:not(:first-child)]:before:block',
  '[&[data-stacked]_td:not(:first-child)]:before:font-sans [&[data-stacked]_td:not(:first-child)]:before:text-xs [&[data-stacked]_td:not(:first-child)]:before:font-normal [&[data-stacked]_td:not(:first-child)]:before:text-muted-foreground',
  '[&[data-stacked]_td:not(:first-child)]:before:content-[attr(data-label)]',
  // long action names wrap instead of running over the edge
  '[&[data-stacked]_td_[data-slot=button]]:h-auto [&[data-stacked]_td_[data-slot=button]]:min-h-8 [&[data-stacked]_td_[data-slot=button]]:max-w-full [&[data-stacked]_td_[data-slot=button]]:shrink [&[data-stacked]_td_[data-slot=button]]:text-left [&[data-stacked]_td_[data-slot=button]]:whitespace-normal',
);

function unstack(root: HTMLElement) {
  if (!root.hasAttribute('data-stacked')) return;
  root.removeAttribute('data-stacked');
  for (const [selector] of ROLES)
    for (const el of root.querySelectorAll(selector)) el.removeAttribute('role');
}

function stack(root: HTMLElement, table: HTMLTableElement) {
  const labels = [...table.querySelectorAll('thead th')].map((th) => th.textContent ?? '');
  for (const row of table.querySelectorAll<HTMLTableRowElement>('tbody tr')) {
    let column = 0;
    for (const cell of row.cells) {
      cell.dataset.label = labels.slice(column, column + cell.colSpan).join(' / ');
      cell.toggleAttribute(
        'data-wide',
        isLong(cell) || cell.querySelector('[data-slot=button]') !== null,
      );
      column += cell.colSpan;
    }
  }
  // a table that is not displayed as a table loses its meaning for assistive technology: say it explicitly
  for (const [selector, role] of ROLES)
    for (const el of root.querySelectorAll(selector)) el.setAttribute('role', role);
  root.setAttribute('data-stacked', '');
}

/**
 * Wraps one table. While the table fits it stays a table; when it would need sideways scrolling, or squeeze a
 * long text into a strip, its rows become cards
 * with the column names as labels, so nothing is hidden beyond the edge. The needed width is measured, not guessed
 * from the screen size: the same table can stack beside an open sidebar and stay a table without it.
 */
export function AdaptiveTable({ className, ...props }: React.ComponentProps<'div'>) {
  const ref = React.useRef<HTMLDivElement>(null);
  React.useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    let width = -1;
    let frame = 0;
    const update = () => {
      const table = root.querySelector('table');
      if (!table) return;
      // hold the height while measuring: a page that got shorter for a moment would lose its scroll position
      root.style.minHeight = `${root.offsetHeight}px`;
      unstack(root);
      const squeezed = [...table.querySelectorAll<HTMLElement>('tbody td')].some(
        (cell) => isLong(cell) && cell.clientWidth > 0 && cell.clientWidth < READABLE,
      );
      if (squeezed || table.scrollWidth > root.clientWidth + 1) stack(root, table);
      root.style.minHeight = '';
    };
    // stacking changes only the height; measuring again for that would never end
    const resize = new ResizeObserver(() => {
      if (root.clientWidth === width) return;
      width = root.clientWidth;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    });
    const content = new MutationObserver(update);
    update();
    resize.observe(root);
    content.observe(root, { childList: true, characterData: true, subtree: true });
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      content.disconnect();
    };
  }, []);
  return <div ref={ref} className={cn('min-w-0', STACKED, className)} {...props} />;
}
