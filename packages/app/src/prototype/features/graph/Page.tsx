import type { Memory, Project, Relation, Workspace } from '@kaiwen-technologies/api-client';
import { tKey, useTranslation, type ParseKeys, type TFunction } from '@kaiwen-technologies/i18n';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Label,
  StatusIndicator,
  Switch,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  ToggleGroup,
  ToggleGroupItem,
  cn,
} from '@kaiwen-technologies/ui';
import * as React from 'react';
import { Link } from 'react-router';
import { MAX_PAGE_LIMIT } from '../../data';
import {
  FilterBar,
  PageHeader,
  QueryBoundary,
  SelectField,
  useDemo,
  useProtoQuery,
  FramedTable,
  PANEL,
} from '../../shell';
import {
  EDGE_CAP,
  EDGE_KINDS,
  EDGE_STYLE,
  NODE_CAP,
  VIEW_H,
  VIEW_W,
  buildGraph,
  defaultCenter,
  visibleMemories,
  type GraphModel,
  type GraphNode,
} from './layout';

/** Select value for "no project filter". */
const ALL_PROJECTS = '__all';

const tk = (t: TFunction, key: string): string => tKey(t, key as ParseKeys);

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function memoryTitle(t: TFunction, n: Pick<GraphNode, 'memory' | 'redacted'>): string {
  return n.redacted ? t('product.graph.diagram.redactedNode') : n.memory.title;
}

function ringLabel(t: TFunction, ring: 0 | 1 | 2): string {
  return t(
    ring === 0
      ? 'product.graph.diagram.ringCentre'
      : ring === 1
        ? 'product.graph.diagram.ringOne'
        : 'product.graph.diagram.ringTwo',
  );
}

function EdgeSample({ kind }: { kind: string }) {
  const style = EDGE_STYLE[kind] ?? { dash: '', width: 2 };
  return (
    <svg width="48" height="10" viewBox="0 0 48 10" aria-hidden="true" focusable="false">
      <line
        x1="2"
        y1="5"
        x2="46"
        y2="5"
        stroke="currentColor"
        strokeWidth={style.width}
        {...(style.dash ? { strokeDasharray: style.dash } : {})}
      />
    </svg>
  );
}

function Legend() {
  const { t } = useTranslation();
  return (
    <section
      aria-labelledby="graph-legend-title"
      className={cn(PANEL, 'flex flex-1 flex-col gap-2')}
    >
      <h2 id="graph-legend-title" className="text-base font-medium">
        {t('product.graph.legend.title')}
      </h2>
      <p className="text-xs text-muted-foreground">{t('product.graph.legend.direction')}</p>
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,9rem),1fr))] gap-x-4 gap-y-2 text-sm">
        {EDGE_KINDS.map((kind) => (
          <li key={kind} className="flex items-center gap-2">
            <EdgeSample kind={kind} />
            <span>{tk(t, `product.shell.enums.relation.${kind}`)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

interface DiagramProps {
  model: GraphModel;
  selectedId: string;
  onSelect: (id: string) => void;
}

/** The part of the drawing area that holds the nodes and their labels, so a small graph is not lost in it. */
function viewBoxOf(nodes: GraphNode[]): string {
  const xs = nodes.map((n) => n.x);
  const ys = nodes.map((n) => n.y);
  const fit = (min: number, max: number, least: number, full: number) => {
    const size = Math.min(full, Math.max(least, max - min));
    const start = Math.max(0, Math.min(full - size, (min + max - size) / 2));
    return [Math.round(start), Math.round(size)] as const;
  };
  const [x, w] = fit(Math.min(...xs) - 80, Math.max(...xs) + 80, 520, VIEW_W);
  const [y, h] = fit(Math.min(...ys) - 50, Math.max(...ys) + 50, 360, VIEW_H);
  return `${x} ${y} ${w} ${h}`;
}

function Diagram({ model, selectedId, onSelect }: DiagramProps) {
  const { t } = useTranslation();
  const refs = React.useRef(new Map<string, SVGGElement>());
  const [focusId, setFocusId] = React.useState(selectedId);
  const order = model.nodes.map((n) => n.id);
  const active = order.includes(focusId) ? focusId : selectedId;
  const pos = new Map(model.nodes.map((n) => [n.id, n] as const));

  const move = (from: string, step: number | 'first' | 'last') => {
    const i = order.indexOf(from);
    const next =
      step === 'first'
        ? 0
        : step === 'last'
          ? order.length - 1
          : (i + step + order.length) % order.length;
    const id = order[next];
    if (id === undefined) return;
    setFocusId(id);
    refs.current.get(id)?.focus();
  };

  const onKeyDown = (e: React.KeyboardEvent<SVGGElement>, id: string) => {
    switch (e.key) {
      case 'Enter':
      case ' ':
        e.preventDefault();
        onSelect(id);
        break;
      case 'ArrowRight':
      case 'ArrowDown':
        e.preventDefault();
        move(id, 1);
        break;
      case 'ArrowLeft':
      case 'ArrowUp':
        e.preventDefault();
        move(id, -1);
        break;
      case 'Home':
        e.preventDefault();
        move(id, 'first');
        break;
      case 'End':
        e.preventDefault();
        move(id, 'last');
        break;
      default:
    }
  };

  return (
    <svg
      viewBox={viewBoxOf(model.nodes)}
      role="group"
      aria-label={t('product.graph.diagram.title')}
      className="h-[26rem] w-full rounded-xl bg-card text-foreground shadow-xs ring-1 ring-foreground/10 lg:absolute lg:inset-0 lg:h-full"
    >
      <desc>{t('product.graph.diagram.description')}</desc>
      <defs>
        <marker
          id="graph-arrow"
          viewBox="0 0 10 10"
          refX="9"
          refY="5"
          markerWidth="7"
          markerHeight="7"
          orient="auto-start-reverse"
        >
          <path d="M 0 0 L 10 5 L 0 10 z" fill="currentColor" />
        </marker>
      </defs>
      <g aria-hidden="true" className="text-muted-foreground">
        {model.edges.map((e) => {
          const a = pos.get(e.src);
          const b = pos.get(e.dst);
          if (!a || !b) return null;
          const style = EDGE_STYLE[e.kind] ?? { dash: '', width: 2 };
          const touches = e.src === selectedId || e.dst === selectedId;
          // stop the line at the node border so the arrow stays visible
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const len = Math.hypot(dx, dy) || 1;
          return (
            <line
              key={e.id}
              x1={a.x}
              y1={a.y}
              x2={b.x - (dx / len) * 22}
              y2={b.y - (dy / len) * 22}
              stroke="currentColor"
              strokeWidth={style.width}
              strokeOpacity={touches ? 1 : 0.55}
              {...(style.dash ? { strokeDasharray: style.dash } : {})}
              markerEnd="url(#graph-arrow)"
            />
          );
        })}
      </g>
      {model.nodes.map((n) => {
        const title = memoryTitle(t, n);
        const archived = n.memory.status === 'archived';
        const selected = n.id === selectedId;
        const label = t('product.graph.diagram.nodeLabel', {
          title,
          kind: n.redacted
            ? t('product.shell.common.redacted')
            : tk(t, `product.shell.enums.kind.${n.memory.kind}`),
          status: tk(t, `product.shell.enums.status.${n.memory.status}`),
          ring: ringLabel(t, n.ring),
        });
        return (
          <g
            key={n.id}
            ref={(el) => {
              if (el) refs.current.set(n.id, el);
              else refs.current.delete(n.id);
            }}
            role="button"
            tabIndex={n.id === active ? 0 : -1}
            aria-label={label}
            aria-pressed={selected}
            data-node-id={n.id}
            className="group cursor-pointer outline-none"
            onClick={() => {
              setFocusId(n.id);
              onSelect(n.id);
            }}
            onFocus={() => setFocusId(n.id)}
            onKeyDown={(e) => onKeyDown(e, n.id)}
          >
            <circle
              cx={n.x}
              cy={n.y}
              r={30}
              className="fill-none stroke-ring stroke-[3] opacity-0 group-focus-visible:opacity-100"
            />
            {n.redacted ? (
              <rect
                x={n.x - 18}
                y={n.y - 18}
                width={36}
                height={36}
                rx={4}
                strokeDasharray="3 3"
                className={
                  selected
                    ? 'fill-primary stroke-foreground stroke-2'
                    : 'fill-muted stroke-foreground stroke-2'
                }
              />
            ) : (
              <circle
                cx={n.x}
                cy={n.y}
                r={n.ring === 0 ? 22 : 18}
                {...(archived ? { strokeDasharray: '4 3' } : {})}
                className={
                  selected
                    ? 'fill-primary stroke-foreground stroke-[3]'
                    : 'fill-card stroke-foreground stroke-2'
                }
              />
            )}
            <text
              x={n.x}
              y={n.y + 4}
              textAnchor="middle"
              className={`pointer-events-none text-[11px] font-semibold ${selected ? 'fill-primary-foreground' : 'fill-foreground'}`}
            >
              {n.redacted ? '×' : archived ? 'A' : n.ring === 0 ? '●' : n.ring}
            </text>
            <text
              x={n.x}
              // above the centre the label goes over the node, away from the arrow that arrives from below
              y={n.ring === 0 ? n.y + 40 : n.y > 40 && n.y < VIEW_H / 2 - 40 ? n.y - 26 : n.y + 34}
              textAnchor="middle"
              className="pointer-events-none fill-foreground text-[11px]"
              paintOrder="stroke"
              strokeWidth={3}
              stroke="var(--card)"
            >
              {truncate(title, 22)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function Inspector({
  node,
  model,
  projects,
}: {
  node: GraphNode | undefined;
  model: GraphModel;
  projects: Project[];
}) {
  const { t } = useTranslation();
  if (!node)
    return (
      <Card>
        <CardHeader>
          <CardTitle>
            <h2>{t('product.graph.inspector.title')}</h2>
          </CardTitle>
          <CardDescription>{t('product.graph.inspector.none')}</CardDescription>
        </CardHeader>
      </Card>
    );
  const m = node.memory;
  const title = memoryTitle(t, node);
  const nodeById = new Map(model.nodes.map((n) => [n.id, n] as const));
  const rels = model.edges.filter((e) => e.src === node.id || e.dst === node.id);
  const project = projects.find((p) => p.id === m.project_id);
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>{t('product.graph.inspector.title')}</h2>
        </CardTitle>
        <CardDescription>{title}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 text-sm">
        {node.redacted ? (
          <Alert>
            <AlertTitle>{t('product.graph.inspector.redactedTitle')}</AlertTitle>
            <AlertDescription>{t('product.graph.inspector.redactedBody')}</AlertDescription>
          </Alert>
        ) : (
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
            <dt className="text-muted-foreground">{t('product.graph.inspector.kind')}</dt>
            <dd>{tk(t, `product.shell.enums.kind.${m.kind}`)}</dd>
            <dt className="text-muted-foreground">{t('product.graph.inspector.status')}</dt>
            <dd>{tk(t, `product.shell.enums.status.${m.status}`)}</dd>
            <dt className="text-muted-foreground">{t('product.graph.inspector.validity')}</dt>
            <dd>{tk(t, `product.shell.enums.validity.${m.validity}`)}</dd>
            <dt className="text-muted-foreground">{t('product.graph.inspector.revision')}</dt>
            <dd>{m.revision}</dd>
            <dt className="text-muted-foreground">{t('product.graph.inspector.project')}</dt>
            <dd>{project?.name ?? t('product.graph.inspector.noProject')}</dd>
          </dl>
        )}
        <div className="flex flex-col gap-2">
          <h3 className="font-medium">{t('product.graph.inspector.relations')}</h3>
          {rels.length === 0 ? (
            <p className="text-muted-foreground">{t('product.graph.inspector.noRelations')}</p>
          ) : (
            <ul className="flex flex-col gap-1">
              {rels.map((e) => {
                const other = nodeById.get(e.src === node.id ? e.dst : e.src);
                const otherTitle = other ? memoryTitle(t, other) : '';
                const kind = tk(t, `product.shell.enums.relation.${e.kind}`);
                return (
                  <li key={e.id}>
                    {e.src === node.id
                      ? t('product.graph.inspector.outgoing', { kind, target: otherTitle })
                      : t('product.graph.inspector.incoming', { kind, source: otherTitle })}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        {!node.redacted ? (
          <Link
            className="w-fit text-sm font-medium underline underline-offset-4 focus-visible:ring-3 focus-visible:ring-ring/50"
            to={`/app/memories/${m.id}`}
          >
            {t('product.graph.inspector.open')}
          </Link>
        ) : null}
      </CardContent>
    </Card>
  );
}

function TableView({
  model,
  selectedId,
  onSelect,
}: {
  model: GraphModel;
  selectedId: string;
  onSelect: (id: string) => void;
}) {
  const { t } = useTranslation();
  const nodeById = new Map(model.nodes.map((n) => [n.id, n] as const));
  return (
    <div className="flex flex-col gap-6">
      <FramedTable>
        <TableCaption className="sr-only">{t('product.graph.table.nodesCaption')}</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead scope="col">{t('product.graph.table.title')}</TableHead>
            <TableHead scope="col">{t('product.graph.table.id')}</TableHead>
            <TableHead scope="col">{t('product.graph.table.kind')}</TableHead>
            <TableHead scope="col">{t('product.graph.table.status')}</TableHead>
            <TableHead scope="col">{t('product.graph.table.ring')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {model.nodes.map((n) => {
            const title = memoryTitle(t, n);
            return (
              <TableRow key={n.id} data-state={n.id === selectedId ? 'selected' : undefined}>
                <TableCell>
                  <button
                    type="button"
                    className="text-left font-medium underline underline-offset-4 focus-visible:ring-3 focus-visible:ring-ring/50"
                    aria-pressed={n.id === selectedId}
                    aria-label={t('product.graph.table.select', { title })}
                    onClick={() => onSelect(n.id)}
                  >
                    {title}
                  </button>
                  {n.id === selectedId ? (
                    <Badge variant="secondary" className="ml-2">
                      {t('product.graph.table.selectedRow')}
                    </Badge>
                  ) : null}
                </TableCell>
                <TableCell className="font-mono text-xs">{n.id}</TableCell>
                <TableCell>
                  {n.redacted
                    ? t('product.graph.table.redacted')
                    : tk(t, `product.shell.enums.kind.${n.memory.kind}`)}
                </TableCell>
                <TableCell>{tk(t, `product.shell.enums.status.${n.memory.status}`)}</TableCell>
                <TableCell>{ringLabel(t, n.ring)}</TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </FramedTable>
      {model.edges.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('product.graph.table.noEdges')}</p>
      ) : (
        <FramedTable>
          <TableCaption className="sr-only">{t('product.graph.table.edgesCaption')}</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead scope="col">{t('product.graph.table.source')}</TableHead>
              <TableHead scope="col">{t('product.graph.table.relation')}</TableHead>
              <TableHead scope="col">{t('product.graph.table.target')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {model.edges.map((e) => {
              const a = nodeById.get(e.src);
              const b = nodeById.get(e.dst);
              return (
                <TableRow key={e.id}>
                  <TableCell>{a ? memoryTitle(t, a) : e.src}</TableCell>
                  <TableCell>
                    <span className="inline-flex items-center gap-2">
                      <EdgeSample kind={e.kind} />
                      {tk(t, `product.shell.enums.relation.${e.kind}`)}
                    </span>
                  </TableCell>
                  <TableCell>{b ? memoryTitle(t, b) : e.dst}</TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </FramedTable>
      )}
    </div>
  );
}

interface FilterProps {
  depth: 1 | 2;
  setDepth: (d: 1 | 2) => void;
  showArchived: boolean;
  setShowArchived: (v: boolean) => void;
  showRedacted: boolean;
  setShowRedacted: (v: boolean) => void;
}

function GraphFilters(p: FilterProps) {
  const { t } = useTranslation();
  return (
    <div
      role="group"
      aria-label={t('product.graph.filters.label')}
      className="flex flex-wrap items-center gap-x-6 gap-y-3"
    >
      <div className="flex items-center gap-2">
        <span id="graph-depth-label" className="text-sm font-medium">
          {t('product.graph.filters.depth')}
        </span>
        <ToggleGroup
          variant="outline"
          aria-labelledby="graph-depth-label"
          value={[String(p.depth)]}
          onValueChange={(v) => {
            const next = v[0];
            if (next === '1' || next === '2') p.setDepth(Number(next) as 1 | 2);
          }}
        >
          <ToggleGroupItem value="1">{t('product.graph.filters.depthOne')}</ToggleGroupItem>
          <ToggleGroupItem value="2">{t('product.graph.filters.depthTwo')}</ToggleGroupItem>
        </ToggleGroup>
      </div>
      <div className="flex h-8 items-center gap-2">
        <Switch id="graph-archived" checked={p.showArchived} onCheckedChange={p.setShowArchived} />
        <Label htmlFor="graph-archived">{t('product.graph.filters.showArchived')}</Label>
      </div>
      <div className="flex h-8 items-center gap-2">
        <Switch id="graph-redacted" checked={p.showRedacted} onCheckedChange={p.setShowRedacted} />
        <Label htmlFor="graph-redacted">{t('product.graph.filters.showRedacted')}</Label>
      </div>
    </div>
  );
}

function GraphBody({
  memories,
  relations,
  projects,
  projectId,
}: {
  memories: Memory[];
  relations: Relation[];
  projects: Project[];
  projectId: string | null;
}) {
  const { t } = useTranslation();
  const [depth, setDepth] = React.useState<1 | 2>(1);
  const [showArchived, setShowArchived] = React.useState(false);
  const [showRedacted, setShowRedacted] = React.useState(true);
  const [picked, setPicked] = React.useState<string | null>(null);
  const [status, setStatus] = React.useState('');

  const scoped = React.useMemo(
    () => (projectId ? memories.filter((m) => m.project_id === projectId) : memories),
    [memories, projectId],
  );
  const model = React.useMemo(
    () => buildGraph(scoped, relations, { centerId: picked, depth, showArchived, showRedacted }),
    [scoped, relations, picked, depth, showArchived, showRedacted],
  );
  const center =
    model.nodes.find((n) => n.ring === 0)?.id ??
    defaultCenter(
      visibleMemories(scoped, { centerId: null, depth, showArchived, showRedacted }),
      relations,
    );
  const selectedNode = model.nodes.find((n) => n.id === center);

  const select = (id: string) => {
    setPicked(id);
    const n = model.nodes.find((x) => x.id === id);
    if (n)
      setStatus(
        t('product.graph.announce.selected', {
          title: memoryTitle(t, n),
          nodes: model.nodes.length,
          edges: model.edges.length,
        }),
      );
  };

  const filters = (
    <GraphFilters
      depth={depth}
      setDepth={setDepth}
      showArchived={showArchived}
      setShowArchived={setShowArchived}
      showRedacted={showRedacted}
      setShowRedacted={setShowRedacted}
    />
  );

  if (!center || !selectedNode)
    return (
      <>
        {filters}
        <p className="text-sm text-muted-foreground">{t('product.graph.diagram.empty')}</p>
      </>
    );

  return (
    <Tabs defaultValue="diagram" className="min-w-0 gap-4">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <TabsList aria-label={t('product.graph.views.label')}>
          <TabsTrigger value="diagram">{t('product.graph.views.diagram')}</TabsTrigger>
          <TabsTrigger value="table">{t('product.graph.views.table')}</TabsTrigger>
        </TabsList>
        {filters}
      </div>
      <p role="status" className="sr-only">
        {status}
      </p>
      {model.truncated ? (
        <Alert>
          <AlertDescription>{t('product.graph.limits.truncated')}</AlertDescription>
        </Alert>
      ) : null}
      <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col">
          <TabsContent value="diagram" className="flex flex-1 flex-col gap-3">
            <p className="text-sm text-muted-foreground">{t('product.graph.diagram.hint')}</p>
            <div className="relative lg:min-h-[26rem] lg:flex-1">
              <Diagram model={model} selectedId={center} onSelect={select} />
            </div>
          </TabsContent>
          <TabsContent value="table">
            <TableView model={model} selectedId={center} onSelect={select} />
          </TabsContent>
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          <Inspector node={selectedNode} model={model} projects={projects} />
          <Legend />
        </div>
      </div>
    </Tabs>
  );
}

export default function Page() {
  const { t } = useTranslation();
  const demo = useDemo();
  const [projectId, setProjectId] = React.useState<string | null>(demo.projectId);
  const ws = demo.workspaceId;
  const workspaces = useProtoQuery<{ items: Workspace[] }>({ operationId: 'list_workspaces' });
  const projects = useProtoQuery<{ items: Project[] }>({
    operationId: 'list_projects',
    path: { workspace_id: ws },
  });
  const memories = useProtoQuery<{ items: Memory[] }>({
    operationId: 'list_memories',
    path: { workspace_id: ws },
    query: { limit: MAX_PAGE_LIMIT },
  });
  const relations = useProtoQuery<{ items: Relation[] }>({
    operationId: 'list_relations',
    path: { workspace_id: ws },
  });
  const projectItems = projects.data?.items ?? [];
  const activeProject = projectItems.some((p) => p.id === projectId) ? projectId : null;

  return (
    <div className="flex flex-col gap-4" data-screen="graph">
      <PageHeader screen="graph" />
      <Alert>
        <AlertTitle>{t('product.graph.limits.title')}</AlertTitle>
        <AlertDescription>
          {t('product.graph.limits.body', { nodes: NODE_CAP, edges: EDGE_CAP })}
        </AlertDescription>
      </Alert>
      <FilterBar>
        <SelectField
          fill
          label={t('product.graph.filters.workspace')}
          items={(workspaces.data?.items ?? [{ id: ws, name: ws }]).map((w) => ({
            value: w.id,
            label: w.name,
          }))}
          value={ws}
          onChange={demo.setWorkspaceId}
        />
        <SelectField
          fill
          label={t('product.graph.filters.project')}
          items={[
            { value: ALL_PROJECTS, label: t('product.graph.filters.allProjects') },
            ...projectItems.map((p) => ({ value: p.id, label: p.name })),
          ]}
          value={activeProject ?? ALL_PROJECTS}
          onChange={(v) => setProjectId(v === ALL_PROJECTS ? null : v)}
        />
        <div className="flex h-8 items-center">
          <StatusIndicator status="info" label={t('product.shell.common.synthetic')} />
        </div>
      </FilterBar>
      <QueryBoundary query={memories} isEmpty={(d) => d.items.length === 0}>
        {(mem) => (
          <QueryBoundary query={relations}>
            {(rel) => (
              <GraphBody
                key={`${ws}:${activeProject ?? ''}`}
                memories={mem.items}
                relations={rel.items}
                projects={projectItems}
                projectId={activeProject}
              />
            )}
          </QueryBoundary>
        )}
      </QueryBoundary>
    </div>
  );
}
