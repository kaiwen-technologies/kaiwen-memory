import type { Project } from '@kaiwen-technologies/api-client';
import { tKey, useTranslation, type ParseKeys, type TFunction } from '@kaiwen-technologies/i18n';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  buttonVariants,
  cn,
} from '@kaiwen-technologies/ui';
import { CornerDownRightIcon } from 'lucide-react';
import * as React from 'react';
import { Link } from 'react-router';
import { Facts } from '../../shell';
import {
  EDGE_STYLE,
  arrange,
  type GraphModel,
  type GraphNode,
  type PlacedNode,
  type RelationGroup,
} from './layout';

/** A group shows this many memories until it is opened, so a busy memory stays readable. */
const SHOWN = 4;

export const tk = (t: TFunction, key: string): string => tKey(t, key as ParseKeys);

export function memoryTitle(t: TFunction, n: Pick<GraphNode, 'memory' | 'redacted'>): string {
  return n.redacted ? t('product.graph.diagram.redactedNode') : n.memory.title;
}

export function ringLabel(t: TFunction, ring: 0 | 1 | 2): string {
  return t(
    ring === 0
      ? 'product.graph.diagram.ringCentre'
      : ring === 1
        ? 'product.graph.diagram.ringOne'
        : 'product.graph.diagram.ringTwo',
  );
}

const relationLabel = (t: TFunction, side: 'incoming' | 'outgoing', kind: string): string =>
  tk(t, `product.graph.${side}.${kind}`);

export function EdgeSample({ kind }: { kind: string }) {
  const style = EDGE_STYLE[kind] ?? { dash: '', width: 2 };
  return (
    <svg
      width="32"
      height="10"
      viewBox="0 0 32 10"
      aria-hidden="true"
      focusable="false"
      className="shrink-0"
    >
      <line
        x1="1"
        y1="5"
        x2="31"
        y2="5"
        stroke="currentColor"
        strokeWidth={style.width}
        {...(style.dash ? { strokeDasharray: style.dash } : {})}
      />
    </svg>
  );
}

/** The facts of the selected memory. `wide`: the facts share rows (above the table). */
export function SelectedMemory({
  node,
  projects,
  title,
  wide = false,
}: {
  node: GraphNode;
  projects: Project[];
  title: React.ReactNode;
  wide?: boolean;
}) {
  const { t } = useTranslation();
  const m = node.memory;
  const facts = [
    {
      term: t('product.graph.inspector.kind'),
      value: tk(t, `product.shell.enums.kind.${m.kind}`),
    },
    {
      term: t('product.graph.inspector.status'),
      value: tk(t, `product.shell.enums.status.${m.status}`),
    },
    {
      term: t('product.graph.inspector.validity'),
      value: tk(t, `product.shell.enums.validity.${m.validity}`),
    },
    { term: t('product.graph.inspector.revision'), value: m.revision },
    {
      term: t('product.graph.inspector.project'),
      value:
        projects.find((p) => p.id === m.project_id)?.name ?? t('product.graph.inspector.noProject'),
    },
  ];
  return (
    <div className="flex min-w-0 flex-col gap-4 text-sm">
      <div className="flex flex-col gap-1">
        <h2 className="text-xs font-medium text-muted-foreground">
          {t('product.graph.inspector.title')}
        </h2>
        {title}
      </div>
      {node.redacted ? (
        <Alert>
          <AlertTitle>{t('product.graph.inspector.redactedTitle')}</AlertTitle>
          <AlertDescription>{t('product.graph.inspector.redactedBody')}</AlertDescription>
        </Alert>
      ) : (
        <>
          {wide ? (
            <Facts
              items={facts}
              className="grid-cols-[repeat(auto-fit,minmax(min(100%,8rem),1fr))]"
            />
          ) : (
            <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2">
              {facts.map((f) => (
                <React.Fragment key={f.term}>
                  <dt className="text-muted-foreground">{f.term}</dt>
                  <dd>{f.value}</dd>
                </React.Fragment>
              ))}
            </dl>
          )}
          <Link
            className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'w-fit')}
            to={`/app/memories/${m.id}`}
          >
            {t('product.graph.inspector.open')}
          </Link>
        </>
      )}
    </div>
  );
}

interface Line {
  key: string;
  kind: string;
  d: string;
}

/** Measures one line per relation group; every line runs left to right, from the source to the target. */
function useLines(
  frame: React.RefObject<HTMLDivElement | null>,
  centre: React.RefObject<HTMLDivElement | null>,
  model: GraphModel,
): Line[] {
  const [lines, setLines] = React.useState<Line[]>([]);
  React.useLayoutEffect(() => {
    const root = frame.current;
    const mid = centre.current;
    if (!root || !mid) return;
    const groups = [...root.querySelectorAll<HTMLElement>('[data-relation-group]')];
    const measure = () => {
      const o = root.getBoundingClientRect();
      const c = mid.getBoundingClientRect();
      const next: Line[] = [];
      for (const side of ['incoming', 'outgoing']) {
        const own = groups.filter((g) => g.dataset.side === side);
        own.forEach((g, i) => {
          const r = g.getBoundingClientRect();
          const out = side === 'outgoing';
          const groupY = r.top - o.top + r.height / 2;
          const centreY = c.top - o.top + (c.height * (i + 1)) / (own.length + 1);
          const [x1, y1] = out ? [c.right - o.left, centreY] : [r.right - o.left, groupY];
          const [x2, y2] = out ? [r.left - o.left, groupY] : [c.left - o.left, centreY];
          const bend = (x2 - x1) / 2;
          next.push({
            key: `${side}:${g.dataset.relationGroup}`,
            kind: g.dataset.relationGroup ?? '',
            d: `M ${x1} ${y1} C ${x1 + bend} ${y1} ${x2 - bend} ${y2} ${x2 - 2} ${y2}`,
          });
        });
      }
      setLines(next);
    };
    measure();
    const observer = new ResizeObserver(measure);
    for (const el of [root, mid, ...groups]) observer.observe(el);
    return () => observer.disconnect();
  }, [frame, centre, model]);
  return lines;
}

/**
 * The relations of one memory as a map read from left to right: what points at it, the memory itself, what it points
 * at. Memories are grouped by relation type, so more memories make a longer list, not a denser drawing.
 */
export function RelationMap({
  model,
  selected,
  projects,
  onSelect,
}: {
  model: GraphModel;
  selected: GraphNode;
  projects: Project[];
  onSelect: (id: string) => void;
}) {
  const { t } = useTranslation();
  const frame = React.useRef<HTMLDivElement>(null);
  const centre = React.useRef<HTMLDivElement>(null);
  const centreButton = React.useRef<HTMLButtonElement>(null);
  const picked = React.useRef(false);
  // the keyboard position belongs to one centre: with a new centre it starts there again
  const [focus, setFocus] = React.useState({ centre: selected.id, id: selected.id });
  const map = React.useMemo(() => arrange(model, selected.id), [model, selected.id]);
  const lines = useLines(frame, centre, model);
  const active =
    focus.centre === selected.id && model.nodes.some((n) => n.id === focus.id)
      ? focus.id
      : selected.id;

  // the picked memory moves to the centre: the focus goes with it instead of getting lost
  React.useEffect(() => {
    if (!picked.current) return;
    picked.current = false;
    centreButton.current?.focus();
  }, [selected.id]);

  const onClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const id = (e.target as HTMLElement).closest<HTMLElement>('[data-node-id]')?.dataset.nodeId;
    if (!id || id === selected.id) return;
    picked.current = true;
    onSelect(id);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const from = (e.target as HTMLElement).closest<HTMLElement>('[data-node-id]');
    if (!from) return;
    const all = [...e.currentTarget.querySelectorAll<HTMLElement>('[data-node-id]')];
    const i = all.indexOf(from);
    const to =
      e.key === 'ArrowRight' || e.key === 'ArrowDown'
        ? (i + 1) % all.length
        : e.key === 'ArrowLeft' || e.key === 'ArrowUp'
          ? (i - 1 + all.length) % all.length
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? all.length - 1
              : -1;
    if (to < 0) return;
    e.preventDefault();
    all[to]?.focus();
  };

  const nodeProps = (n: GraphNode, relations: string[] = []) => ({
    type: 'button' as const,
    'data-node-id': n.id,
    'aria-pressed': n.id === selected.id,
    'aria-label': [
      t('product.graph.diagram.nodeLabel', {
        title: memoryTitle(t, n),
        kind: n.redacted
          ? t('product.shell.common.redacted')
          : tk(t, `product.shell.enums.kind.${n.memory.kind}`),
        status: tk(t, `product.shell.enums.status.${n.memory.status}`),
        ring: ringLabel(t, n.ring),
      }),
      ...relations,
    ].join(', '),
    tabIndex: n.id === active ? 0 : -1,
    onFocus: () => setFocus({ centre: selected.id, id: n.id }),
  });

  const side = (name: 'incoming' | 'outgoing', groups: RelationGroup[]) => (
    <div
      className={cn(
        'flex min-w-0 flex-col gap-3 @4xl:row-start-1 @4xl:self-center',
        name === 'incoming' ? '@4xl:col-start-1' : '@4xl:col-start-3',
      )}
    >
      <h3 className="text-sm font-medium text-muted-foreground">
        {t(`product.graph.diagram.${name}`)}
      </h3>
      {groups.length === 0 ? (
        <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
          {t(
            map.has[name]
              ? 'product.graph.diagram.otherSide'
              : name === 'incoming'
                ? 'product.graph.diagram.noIncoming'
                : 'product.graph.diagram.noOutgoing',
          )}
        </p>
      ) : (
        groups.map((g) => (
          <Group
            key={`${selected.id}:${g.kind}`}
            side={name}
            group={g}
            nodeProps={nodeProps}
            onCollapse={() => setFocus({ centre: selected.id, id: selected.id })}
          />
        ))
      )}
    </div>
  );

  return (
    <div className="@container">
      <div
        ref={frame}
        role="group"
        aria-label={t('product.graph.diagram.title')}
        onClick={onClick}
        onKeyDown={onKeyDown}
        className="relative grid gap-6 @4xl:grid-cols-3 @4xl:gap-x-16"
      >
        <svg
          aria-hidden="true"
          focusable="false"
          className="pointer-events-none absolute inset-0 hidden size-full text-muted-foreground @4xl:block"
        >
          <defs>
            <marker
              id="graph-arrow"
              viewBox="0 0 10 10"
              refX="9"
              refY="5"
              markerWidth="9"
              markerHeight="9"
              markerUnits="userSpaceOnUse"
              orient="auto"
            >
              <path d="M 0 0 L 10 5 L 0 10 z" fill="currentColor" />
            </marker>
          </defs>
          {lines.map((l) => {
            const style = EDGE_STYLE[l.kind] ?? { dash: '', width: 2 };
            return (
              <path
                key={l.key}
                d={l.d}
                fill="none"
                stroke="currentColor"
                strokeWidth={style.width}
                {...(style.dash ? { strokeDasharray: style.dash } : {})}
                markerEnd="url(#graph-arrow)"
              />
            );
          })}
        </svg>
        <div
          ref={centre}
          className="min-w-0 rounded-xl border-2 border-foreground bg-card p-5 @4xl:col-start-2 @4xl:row-start-1 @4xl:self-center"
        >
          <SelectedMemory
            node={selected}
            projects={projects}
            title={
              <button
                {...nodeProps(selected)}
                ref={centreButton}
                className="w-fit rounded-sm text-left text-lg leading-snug font-semibold wrap-break-word outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                {memoryTitle(t, selected)}
              </button>
            }
          />
        </div>
        {side('incoming', map.incoming)}
        {side('outgoing', map.outgoing)}
      </div>
      {map.others > 0 ? (
        <p className="mt-5 text-sm text-muted-foreground">
          {t('product.graph.diagram.others', { count: map.others })}
        </p>
      ) : null}
    </div>
  );
}

interface NodeAttributes extends React.ComponentProps<'button'> {
  'data-node-id': string;
}
type NodeProps = (n: GraphNode, relations?: string[]) => NodeAttributes;

function Group({
  side,
  group,
  nodeProps,
  onCollapse,
}: {
  side: 'incoming' | 'outgoing';
  group: RelationGroup;
  nodeProps: NodeProps;
  /** Memories are about to be hidden, perhaps the one that holds the keyboard position. */
  onCollapse: () => void;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = React.useState(false);
  const shown = open ? group.items : group.items.slice(0, SHOWN);
  const label = relationLabel(t, side, group.kind);
  const toggle = open
    ? t('product.graph.diagram.showLess')
    : t('product.graph.diagram.showMore', { count: group.items.length - SHOWN });
  return (
    <section
      data-relation-group={group.kind}
      data-side={side}
      aria-label={label}
      className="overflow-hidden rounded-lg border bg-card"
    >
      <div className="flex items-center gap-2 border-b bg-muted/60 px-3 py-2">
        <EdgeSample kind={group.kind} />
        <h4 className="min-w-0 flex-1 text-sm font-medium">{label}</h4>
        <Badge variant="secondary">{group.items.length}</Badge>
      </div>
      <ul className="flex flex-col divide-y">
        {shown.map((p) => (
          <li key={p.node.id}>
            <NodeButton placed={p} nodeProps={nodeProps} />
            {p.children.length > 0 ? (
              <ul className="flex flex-col pb-2">
                {p.children.map((c) => (
                  <li key={c.node.id}>
                    <NodeButton placed={c} nodeProps={nodeProps} nested />
                  </li>
                ))}
              </ul>
            ) : null}
          </li>
        ))}
      </ul>
      {group.items.length > SHOWN ? (
        <div className="border-t p-1">
          <Button
            variant="ghost"
            size="sm"
            className="w-full"
            aria-expanded={open}
            aria-label={`${label}: ${toggle}`}
            onClick={() => {
              if (open) onCollapse();
              setOpen(!open);
            }}
          >
            {toggle}
          </Button>
        </div>
      ) : null}
    </section>
  );
}

function NodeButton({
  placed: p,
  nodeProps,
  nested = false,
}: {
  placed: PlacedNode;
  nodeProps: NodeProps;
  nested?: boolean;
}) {
  const { t } = useTranslation();
  const n = p.node;
  // the group names the first relation; a nested memory names its own, and further relations are listed too
  const relations = (nested ? p.relations : p.relations.slice(1)).map((r) =>
    relationLabel(t, r.outgoing ? 'outgoing' : 'incoming', r.kind),
  );
  const notes = [
    n.redacted ? null : tk(t, `product.shell.enums.kind.${n.memory.kind}`),
    n.memory.status === 'active' ? null : tk(t, `product.shell.enums.status.${n.memory.status}`),
  ].filter((x) => x !== null);
  return (
    <button
      {...nodeProps(n, relations)}
      className={cn(
        'flex w-full min-w-0 cursor-pointer items-start gap-2 px-3 py-2.5 text-left text-sm outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset',
        nested && 'py-1.5 pl-5',
      )}
    >
      {nested ? (
        <CornerDownRightIcon
          aria-hidden="true"
          className="mt-0.5 size-3.5 shrink-0 text-muted-foreground"
        />
      ) : null}
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        {nested ? (
          <span className="text-xs text-muted-foreground">{relations.join(', ')}</span>
        ) : null}
        <span className={cn('wrap-break-word', !nested && 'font-medium', n.redacted && 'italic')}>
          {memoryTitle(t, n)}
        </span>
        {!nested && (notes.length > 0 || relations.length > 0) ? (
          <span className="text-xs text-muted-foreground">
            {[...notes, ...relations].join(' · ')}
          </span>
        ) : null}
      </span>
    </button>
  );
}
