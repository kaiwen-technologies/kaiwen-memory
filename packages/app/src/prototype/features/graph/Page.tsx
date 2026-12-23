import type { Memory, Project, Relation, Workspace } from '@kaiwen-technologies/api-client';
import { useTranslation } from '@kaiwen-technologies/i18n';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  FormField,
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
import { ArrowLeftIcon } from 'lucide-react';
import * as React from 'react';
import { MAX_PAGE_LIMIT, isRedactedMemory } from '../../data';
import {
  FilterBar,
  PageHeader,
  QueryBoundary,
  SelectField,
  useDemo,
  useProtoQuery,
  FramedTable,
  PANEL,
  TABS,
} from '../../shell';
import { EdgeSample, RelationMap, SelectedMemory, memoryTitle, ringLabel, tk } from './Map';
import {
  EDGE_CAP,
  EDGE_KINDS,
  NODE_CAP,
  buildGraph,
  visibleMemories,
  type GraphModel,
} from './layout';

/** Select value for "no project filter". */
const ALL_PROJECTS = '__all';

function Legend() {
  const { t } = useTranslation();
  return (
    <section
      aria-labelledby="graph-legend-title"
      className="flex flex-col gap-3 border-t bg-muted/30 px-5 py-4"
    >
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h2 id="graph-legend-title" className="text-sm font-medium">
          {t('product.graph.legend.title')}
        </h2>
        <p className="text-xs text-muted-foreground">{t('product.graph.legend.direction')}</p>
      </div>
      <ul className="flex flex-wrap gap-x-8 gap-y-2 text-sm">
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

/** Finds any visible memory by its title and puts it in the centre. Redacted memories have no title to find. */
function CentrePicker({
  memories,
  projects,
  value,
  onSelect,
}: {
  memories: Memory[];
  projects: Project[];
  value: string;
  onSelect: (id: string) => void;
}) {
  const { t } = useTranslation();
  const items = React.useMemo(
    () =>
      memories
        .filter((m) => !isRedactedMemory(m))
        .map((m) => ({
          value: m.id,
          label: m.title,
          project: projects.find((p) => p.id === m.project_id)?.name ?? '',
        }))
        .sort((a, b) => a.label.localeCompare(b.label) || (a.value < b.value ? -1 : 1)),
    [memories, projects],
  );
  return (
    <FormField label={t('product.graph.picker.label')} className="min-w-0 flex-1 basis-60 gap-1.5">
      {(control) => (
        <Combobox
          items={items}
          value={items.find((i) => i.value === value) ?? null}
          onValueChange={(v) => {
            if (v) onSelect(v.value);
          }}
        >
          <ComboboxInput
            {...control}
            className="w-full"
            placeholder={t('product.graph.picker.placeholder')}
            triggerLabel={t('product.graph.picker.open')}
          />
          <ComboboxContent>
            <ComboboxEmpty>{t('product.graph.picker.empty')}</ComboboxEmpty>
            <ComboboxList>
              {(item: (typeof items)[number]) => (
                <ComboboxItem key={item.value} value={item}>
                  <span className="min-w-0 flex-1 truncate">{item.label}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">{item.project}</span>
                </ComboboxItem>
              )}
            </ComboboxList>
          </ComboboxContent>
        </Combobox>
      )}
    </FormField>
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
  // memories that were in the centre before, latest last
  const [trail, setTrail] = React.useState<string[]>([]);

  const scoped = React.useMemo(
    () => (projectId ? memories.filter((m) => m.project_id === projectId) : memories),
    [memories, projectId],
  );
  const visible = React.useMemo(
    () => visibleMemories(scoped, { centerId: null, depth, showArchived, showRedacted }),
    [scoped, depth, showArchived, showRedacted],
  );
  const model = React.useMemo(
    () => buildGraph(scoped, relations, { centerId: picked, depth, showArchived, showRedacted }),
    [scoped, relations, picked, depth, showArchived, showRedacted],
  );
  const selectedNode = model.nodes.find((n) => n.ring === 0);
  const center = selectedNode?.id;

  const select = (id: string) => {
    if (id === center) return;
    if (center) setTrail([...trail, center]);
    setPicked(id);
  };
  const past = trail.filter((id) => id !== center && visible.some((m) => m.id === id));
  const back = () => {
    const last = past[past.length - 1];
    if (!last) return;
    setPicked(last);
    setTrail(past.slice(0, -1));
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
        <TabsList className={TABS} aria-label={t('product.graph.views.label')}>
          <TabsTrigger value="diagram">{t('product.graph.views.diagram')}</TabsTrigger>
          <TabsTrigger value="table">{t('product.graph.views.table')}</TabsTrigger>
        </TabsList>
        {filters}
      </div>
      <p role="status" className="sr-only">
        {picked
          ? t('product.graph.announce.selected', {
              title: memoryTitle(t, selectedNode),
              nodes: model.nodes.length,
              edges: model.edges.length,
            })
          : ''}
      </p>
      {model.truncated ? (
        <Alert>
          <AlertDescription>{t('product.graph.limits.truncated')}</AlertDescription>
        </Alert>
      ) : null}
      <div className={cn(PANEL, 'min-w-0 overflow-hidden p-0')}>
        <div className="flex flex-col gap-3 border-b bg-muted/30 px-5 py-4">
          <div className="flex flex-wrap items-end gap-3">
            <CentrePicker memories={visible} projects={projects} value={center} onSelect={select} />
            <Button
              variant="outline"
              disabled={past.length === 0}
              focusableWhenDisabled
              className="aria-disabled:cursor-default aria-disabled:opacity-50"
              onClick={back}
            >
              <ArrowLeftIcon aria-hidden="true" />
              {t('product.graph.picker.back')}
            </Button>
          </div>
        </div>
        <TabsContent value="diagram">
          <div className="flex flex-col gap-5 p-5">
            <p className="text-sm text-muted-foreground">{t('product.graph.diagram.hint')}</p>
            <RelationMap
              model={model}
              selected={selectedNode}
              projects={projects}
              onSelect={select}
            />
          </div>
          <Legend />
        </TabsContent>
        <TabsContent value="table" className="flex flex-col gap-6 p-5">
          <SelectedMemory
            wide
            node={selectedNode}
            projects={projects}
            title={<p className="text-lg font-semibold">{memoryTitle(t, selectedNode)}</p>}
          />
          <TableView model={model} selectedId={center} onSelect={select} />
        </TabsContent>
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
