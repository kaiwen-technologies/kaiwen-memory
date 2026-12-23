import type { Memory, MemoryPage } from '@kaiwen-technologies/api-client';
import { formatNumber, useTranslation } from '@kaiwen-technologies/i18n';
import {
  Badge,
  buttonVariants,
  cn,
  DataTable,
  EmptyState,
  FilterBar,
  Label,
  SearchInput,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  Switch,
  useIsMobile,
  type ColumnDef,
} from '@kaiwen-technologies/ui';
import { PlusIcon } from 'lucide-react';
import * as React from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { useLocale } from '../../../state/appearance';
import { isRedactedMemory } from '../../data';
import { PageHeader, QueryBoundary, useDemo, useProtoQuery, AdaptiveTable } from '../../shell';
import { MemoryDetail } from './Detail';
import { EvidenceIndicator, KindBadge, RevisionBadge, TimeText, ValidityBadge } from './parts';

const PAGE_SIZE = 15;
const ANY = '__any';
const KINDS = [
  'decision',
  'preference',
  'observation',
  'proposal',
  'verified_result',
  'note',
  'reference',
] as const;
const VALIDITIES = ['current', 'needs_review', 'disputed', 'superseded'] as const;

interface Filters {
  q: string;
  kind: string;
  status: 'active' | 'archived' | 'any';
  validity: string;
  pinned: boolean;
}

function readFilters(sp: URLSearchParams): Filters {
  const status = sp.get('status');
  return {
    q: sp.get('q') ?? '',
    kind: sp.get('kind') ?? ANY,
    status: status === 'archived' || status === 'any' ? status : 'active',
    validity: sp.get('validity') ?? ANY,
    pinned: sp.get('pinned') === '1',
  };
}

function activeCount(f: Filters): number {
  return (
    (f.q ? 1 : 0) +
    (f.kind !== ANY ? 1 : 0) +
    (f.status !== 'active' ? 1 : 0) +
    (f.validity !== ANY ? 1 : 0) +
    (f.pinned ? 1 : 0)
  );
}

/** Memory Explorer: search, filter and page through the memories of the selected scope; the detail opens beside it. */
export default function Page() {
  const { t } = useTranslation();
  const { memoryId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const isMobile = useIsMobile();
  const demo = useDemo();
  const [params, setParams] = useSearchParams();
  const filters = readFilters(params);
  const filterKey = `${demo.workspaceId}|${demo.projectId ?? ''}|${params.toString()}`;

  const update = (patch: Partial<Record<string, string | null>>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === '') next.delete(k);
      else if (v !== undefined) next.set(k, v);
    }
    setParams(next, { replace: true });
  };

  // the search box keeps what the user types; the address follows after a short pause
  const [text, setText] = React.useState(filters.q);
  React.useEffect(() => {
    if (text === filters.q) return;
    const id = setTimeout(() => update({ q: text }), 250);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);

  const closeTo = { pathname: '/app/memories', search: location.search };
  const count = activeCount(filters);

  const kindItems = [
    { value: ANY, label: t('product.memories.filters.allKinds') },
    ...KINDS.map((k) => ({ value: k, label: t(`product.shell.enums.kind.${k}`) })),
  ];
  const statusItems = [
    { value: 'active', label: t('product.shell.enums.status.active') },
    { value: 'archived', label: t('product.shell.enums.status.archived') },
    { value: 'any', label: t('product.memories.filters.anyStatus') },
  ];
  const validityItems = [
    { value: ANY, label: t('product.memories.filters.allValidities') },
    ...VALIDITIES.map((v) => ({ value: v, label: t(`product.shell.enums.validity.${v}`) })),
  ];

  const list = (
    <MemoryList
      key={filterKey}
      filters={filters}
      workspaceId={demo.workspaceId}
      projectId={demo.projectId}
      selectedId={memoryId}
      search={location.search}
    />
  );

  return (
    <div className="flex flex-col gap-4" data-screen="memories">
      <PageHeader
        screen="memories"
        actions={
          <Link to="/app/memories/new" className={buttonVariants({ variant: 'default' })}>
            <PlusIcon aria-hidden="true" />
            {t('product.memories.new')}
          </Link>
        }
      />
      <p className="text-sm text-muted-foreground" data-testid="memories-scope">
        {t('product.memories.scope.text', {
          project: demo.projectId
            ? t('product.memories.scope.projectOnly')
            : t('product.memories.scope.allProjects'),
        })}{' '}
        {t('product.memories.scope.hint')}
      </p>
      <div className="flex flex-col gap-2">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <SearchInput
            label={t('product.memories.search.label')}
            clearLabel={t('product.memories.search.clear')}
            placeholder={t('product.memories.search.placeholder')}
            value={text}
            onValueChange={setText}
            className="lg:min-w-64 lg:flex-1"
          />
          <FilterBar
            className="min-w-0"
            label={t('product.memories.filters.label')}
            activeCount={count}
            resetLabel={t('product.memories.filters.reset')}
            activeSummary={t('product.memories.filters.active', { count })}
            onReset={() => {
              setText('');
              setParams(new URLSearchParams(), { replace: true });
            }}
          >
            <FilterSelect
              label={t('product.memories.filters.kind')}
              value={filters.kind}
              items={kindItems}
              onChange={(v) => update({ kind: v === ANY ? null : v })}
            />
            <FilterSelect
              label={t('product.memories.filters.status')}
              value={filters.status}
              items={statusItems}
              onChange={(v) => update({ status: v === 'active' ? null : v })}
            />
            <FilterSelect
              label={t('product.memories.filters.validity')}
              value={filters.validity}
              items={validityItems}
              onChange={(v) => update({ validity: v === ANY ? null : v })}
            />
            <div className="flex items-center gap-2">
              <Switch
                id="memories-pinned"
                checked={filters.pinned}
                onCheckedChange={(on) => update({ pinned: on ? '1' : null })}
              />
              <Label htmlFor="memories-pinned">{t('product.memories.filters.pinned')}</Label>
            </div>
          </FilterBar>
        </div>
        <p className="text-xs text-muted-foreground">{t('product.memories.sortNote')}</p>
      </div>

      {memoryId && !isMobile ? (
        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
          {/* the detail is usually longer: the list stays in view while it scrolls */}
          <div className="min-w-0 xl:[@media(min-height:52rem)]:sticky xl:[@media(min-height:52rem)]:top-20">
            {list}
          </div>
          <DetailPanel
            key={memoryId}
            aria-labelledby="memory-detail-heading"
            className="order-first min-w-0 rounded-lg border bg-card p-6 text-card-foreground xl:order-none"
          >
            <div className="mb-4 flex items-center justify-between gap-2">
              <h2 id="memory-detail-heading" className="text-sm text-muted-foreground">
                {t('product.memories.detail.heading')}
              </h2>
              <Link to={closeTo} className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
                {t('product.memories.detail.close')}
              </Link>
            </div>
            <MemoryDetail memoryId={memoryId} search={location.search} />
          </DetailPanel>
        </div>
      ) : (
        list
      )}

      {memoryId && isMobile ? (
        <Sheet
          open
          onOpenChange={(open) => {
            if (!open) void navigate(closeTo);
          }}
        >
          <SheetContent
            className="data-[side=right]:w-[94%]"
            closeLabel={t('product.memories.detail.close')}
          >
            <SheetHeader>
              <SheetTitle>{t('product.memories.detail.heading')}</SheetTitle>
              <SheetDescription>{t('product.memories.detail.sheetDescription')}</SheetDescription>
            </SheetHeader>
            <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
              <MemoryDetail key={memoryId} memoryId={memoryId} search={location.search} />
            </div>
          </SheetContent>
        </Sheet>
      ) : null}
    </div>
  );
}

/** A newly opened detail starts at its top, also when the row was picked far down the list. */
function DetailPanel({ className, ...props }: React.ComponentProps<'section'>) {
  const ref = React.useRef<HTMLElement>(null);
  React.useEffect(() => {
    const el = ref.current;
    // absent in the test DOM
    if (el && el.getBoundingClientRect().top < 80) el.scrollIntoView?.({ block: 'start' });
  }, []);
  return <section ref={ref} className={cn('scroll-mt-20', className)} {...props} />;
}

function FilterSelect({
  label,
  value,
  items,
  onChange,
}: {
  label: string;
  value: string;
  items: { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  return (
    <Select
      items={items}
      value={value}
      onValueChange={(v) => {
        if (typeof v === 'string') onChange(v);
      }}
    >
      <SelectTrigger aria-label={label} size="sm">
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
  );
}

/** One bounded page of the list. It is re-created (key) whenever the filters or the scope change, so the cursors reset. */
function MemoryList({
  filters,
  workspaceId,
  projectId,
  selectedId,
  search,
}: {
  filters: Filters;
  workspaceId: string;
  projectId: string | null;
  selectedId: string | undefined;
  search: string;
}) {
  const { t } = useTranslation();
  const { locale } = useLocale();
  // cursor of every page visited; the last one is the current page
  const [cursors, setCursors] = React.useState<(string | null)[]>([null]);
  const cursor = cursors[cursors.length - 1] ?? null;
  const query = useProtoQuery<MemoryPage>({
    operationId: 'list_memories',
    path: { workspace_id: workspaceId },
    query: {
      limit: PAGE_SIZE,
      ...(cursor ? { cursor } : {}),
      ...(filters.status !== 'any' ? { status: filters.status } : {}),
      ...(filters.kind !== ANY ? { kind: filters.kind } : {}),
      ...(filters.validity !== ANY ? { validity: filters.validity } : {}),
      ...(filters.pinned ? { pinned: true } : {}),
      ...(filters.q ? { q: filters.q } : {}),
      ...(projectId ? { project_id: projectId } : {}),
    },
  });

  // beside an open detail the list keeps what is needed to pick a row; the detail shows the rest
  const compact = selectedId !== undefined;
  const columns = React.useMemo<ColumnDef<Memory, unknown>[]>(() => {
    const all: ColumnDef<Memory, unknown>[] = [
      {
        id: 'title',
        header: t('product.memories.table.title'),
        cell: ({ row }) => {
          const m = row.original;
          const redacted = isRedactedMemory(m);
          return (
            <div className="flex min-w-0 flex-col gap-1 whitespace-normal">
              <Link
                to={{ pathname: `/app/memories/${m.id}`, search }}
                aria-current={m.id === selectedId ? 'true' : undefined}
                className="font-medium underline-offset-4 hover:underline focus-visible:underline aria-[current=true]:text-primary"
              >
                {redacted ? t('product.memories.table.redactedTitle') : m.title}
              </Link>
              <span className="flex flex-wrap items-center gap-1.5">
                {redacted ? (
                  <Badge variant="secondary">{t('product.shell.common.redacted')}</Badge>
                ) : null}
                {m.pinned ? (
                  <Badge variant="outline">{t('product.shell.common.pinned')}</Badge>
                ) : null}
                {m.status === 'archived' ? (
                  <Badge variant="secondary">{t('product.shell.enums.status.archived')}</Badge>
                ) : null}
              </span>
            </div>
          );
        },
      },
      {
        id: 'kind',
        header: t('product.memories.table.kind'),
        cell: ({ row }) => <KindBadge plain kind={row.original.kind} />,
      },
      {
        id: 'validity',
        header: t('product.memories.table.validity'),
        cell: ({ row }) =>
          isRedactedMemory(row.original) ? null : (
            <ValidityBadge validity={row.original.validity} />
          ),
      },
      {
        id: 'evidence',
        header: t('product.memories.table.evidence'),
        cell: ({ row }) =>
          isRedactedMemory(row.original) ? null : <EvidenceIndicator memory={row.original} />,
      },
      {
        id: 'revision',
        header: t('product.memories.table.revision'),
        cell: ({ row }) => <RevisionBadge plain revision={row.original.revision} />,
      },
      {
        id: 'updated',
        header: t('product.memories.table.updated'),
        cell: ({ row }) => <TimeText value={row.original.updated_at} />,
      },
    ];
    return compact ? all.filter((c) => c.id !== 'evidence' && c.id !== 'revision') : all;
  }, [t, search, selectedId, compact]);

  return (
    <QueryBoundary
      query={query}
      isEmpty={(d) => d.items.length === 0 && cursors.length === 1}
      empty={<EmptyList filtered={activeCount(filters) > 0 || projectId !== null} />}
    >
      {(data) => (
        <AdaptiveTable className="[&_th]:bg-muted/60 [&_tr:has([aria-current=true])]:bg-muted">
          <DataTable
            columns={columns}
            data={data.items}
            getRowId={(m) => m.id}
            labels={{
              caption: t('product.memories.table.caption'),
              previous: t('product.memories.table.previous'),
              next: t('product.memories.table.next'),
              pageSummary: t('product.memories.table.page', {
                page: formatNumber(locale, cursors.length),
                count: formatNumber(locale, data.items.length),
              }),
              loading: t('product.shell.states.loading'),
              empty: t('product.shell.common.noResults'),
              paginationLabel: t('product.memories.table.pagination'),
            }}
            loading={query.isFetching}
            pagination={{
              pageIndex: cursors.length - 1,
              pageSize: PAGE_SIZE,
              hasNextPage: data.next_cursor !== null,
              onPageChange: (index) => {
                if (index > cursors.length - 1 && data.next_cursor)
                  setCursors([...cursors, data.next_cursor]);
                else setCursors(cursors.slice(0, index + 1));
              },
            }}
          />
        </AdaptiveTable>
      )}
    </QueryBoundary>
  );
}

function EmptyList({ filtered }: { filtered: boolean }) {
  const { t } = useTranslation();
  return (
    <EmptyState
      title={
        filtered ? t('product.memories.empty.filteredTitle') : t('product.memories.empty.title')
      }
      description={
        filtered ? t('product.memories.empty.filteredBody') : t('product.memories.empty.body')
      }
      action={
        filtered ? undefined : (
          <Link to="/app/memories/new" className={buttonVariants({ variant: 'outline' })}>
            {t('product.memories.new')}
          </Link>
        )
      }
    />
  );
}
