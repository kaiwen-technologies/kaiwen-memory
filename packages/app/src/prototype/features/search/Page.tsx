import type { Project, SearchHit, SearchPage } from '@kaiwen-technologies/api-client';
import { formatNumber, useTranslation } from '@kaiwen-technologies/i18n';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  buttonVariants,
  cn,
  EmptyState,
  FormField,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@kaiwen-technologies/ui';
import { useQueryClient } from '@tanstack/react-query';
import { FlaskConicalIcon, SearchIcon } from 'lucide-react';
import * as React from 'react';
import { Link, useSearchParams } from 'react-router';
import { useLocale } from '../../../state/appearance';
import {
  PageHeader,
  protoQueryKey,
  QueryBoundary,
  useDemo,
  useProtoQuery,
  type ProtoCall,
} from '../../shell';
import {
  EvidenceIndicator,
  KindBadge,
  PlainText,
  RevisionBadge,
  TimeText,
  ValidityBadge,
  useEnumLabel,
} from '../memories/parts';
import { Snippet } from './Snippet';

const PAGE_SIZE = 8;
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

/** Search: a bounded, cancellable lexical search over the memories the caller may see. */
export default function Page() {
  const { t } = useTranslation();
  const demo = useDemo();
  const [params, setParams] = useSearchParams();
  const submitted = params.get('q') ?? '';
  const project = params.get('project') ?? demo.projectId ?? ANY;
  const kind = params.get('kind') ?? ANY;
  const [text, setText] = React.useState(submitted);

  const projects = useProtoQuery<{ items: Project[] }>({
    operationId: 'list_projects',
    path: { workspace_id: demo.workspaceId },
  });
  const projectItems = [
    { value: ANY, label: t('product.search.scope.allProjects') },
    ...(projects.data?.items ?? []).map((p) => ({
      value: p.id,
      label: p.name,
    })),
  ];
  const kindItems = [
    { value: ANY, label: t('product.search.filters.allKinds') },
    ...KINDS.map((k) => ({
      value: k,
      label: t(`product.shell.enums.kind.${k}`),
    })),
  ];

  const set = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v === null) next.delete(k);
      else next.set(k, v);
    }
    setParams(next, { replace: true });
  };

  return (
    <div className="flex flex-col gap-4" data-screen="search">
      <PageHeader screen="search" />
      <Alert data-testid="search-experimental">
        <FlaskConicalIcon aria-hidden="true" />
        <AlertTitle>{t('product.search.experimental.title')}</AlertTitle>
        <AlertDescription>{t('product.search.experimental.body')}</AlertDescription>
      </Alert>
      <form
        role="search"
        aria-label={t('product.search.form')}
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          set({ q: text.trim() === '' ? null : text.trim() });
        }}
      >
        <div className="flex flex-wrap items-end gap-3">
          <FormField
            label={t('product.search.query')}
            className="min-w-0 gap-1.5 sm:flex-1 sm:basis-64"
          >
            {(control) => (
              <Input
                {...control}
                type="search"
                value={text}
                autoComplete="off"
                placeholder={t('product.search.placeholder')}
                onChange={(e) => setText(e.currentTarget.value)}
              />
            )}
          </FormField>
          <FormField label={t('product.search.scope.label')} className="gap-1.5 sm:w-auto">
            {(control) => (
              <Select
                items={projectItems}
                value={projectItems.some((i) => i.value === project) ? project : ANY}
                onValueChange={(v) => {
                  if (typeof v === 'string') set({ project: v === ANY ? null : v });
                }}
              >
                <SelectTrigger id={control.id} className="sm:min-w-44">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent alignItemWithTrigger={false}>
                  {projectItems.map((i) => (
                    <SelectItem key={i.value} value={i.value}>
                      {i.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </FormField>
          <FormField label={t('product.search.filters.kind')} className="gap-1.5 sm:w-auto">
            {(control) => (
              <Select
                items={kindItems}
                value={kind}
                onValueChange={(v) => {
                  if (typeof v === 'string') set({ kind: v === ANY ? null : v });
                }}
              >
                <SelectTrigger id={control.id} className="sm:min-w-44">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent alignItemWithTrigger={false}>
                  {kindItems.map((i) => (
                    <SelectItem key={i.value} value={i.value}>
                      {i.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </FormField>
          <Button type="submit" disabled={text.trim() === ''}>
            <SearchIcon aria-hidden="true" />
            {t('product.search.submit')}
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">{t('product.search.scope.hint')}</p>
      </form>

      {submitted === '' ? (
        <EmptyState
          title={t('product.search.start.title')}
          description={t('product.search.start.body')}
        />
      ) : (
        <Results
          key={`${demo.workspaceId}|${submitted}|${project}`}
          workspaceId={demo.workspaceId}
          query={submitted}
          projectId={project === ANY ? null : project}
          kind={kind === ANY ? null : kind}
        />
      )}
    </div>
  );
}

function Results({
  workspaceId,
  query: text,
  projectId,
  kind,
}: {
  workspaceId: string;
  query: string;
  projectId: string | null;
  kind: string | null;
}) {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const queryClient = useQueryClient();
  const [cursors, setCursors] = React.useState<(string | null)[]>([null]);
  const [cancelled, setCancelled] = React.useState<string | null>(null);
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const cursor = cursors[cursors.length - 1] ?? null;
  const call: ProtoCall = {
    operationId: 'search',
    path: { workspace_id: workspaceId },
    body: {
      query: text,
      limit: PAGE_SIZE,
      ...(cursor ? { cursor } : {}),
      ...(projectId ? { project_id: projectId } : {}),
    },
  };
  const attempt = `${cursors.length}`;
  const query = useProtoQuery<SearchPage>(call, {
    enabled: cancelled !== attempt,
  });
  const tokens = text.toLowerCase().split(/\s+/).filter(Boolean);

  const cancel = () => {
    setCancelled(attempt);
    void queryClient.cancelQueries({ queryKey: protoQueryKey(call) });
  };

  if (cancelled === attempt)
    return (
      <div className="flex flex-col items-start gap-3" data-testid="search-cancelled">
        <p role="status" className="text-sm">
          {t('product.search.cancelled')}
        </p>
        <Button variant="outline" onClick={() => setCancelled(null)}>
          {t('product.search.again')}
        </Button>
      </div>
    );

  return (
    <div className="flex flex-col gap-3">
      {query.isFetching ? (
        <div>
          <Button variant="outline" size="sm" onClick={cancel}>
            {t('product.search.cancel')}
          </Button>
        </div>
      ) : null}
      <QueryBoundary
        query={query}
        isEmpty={(d) => d.items.length === 0}
        empty={
          <EmptyState
            title={t('product.search.empty.title')}
            description={t('product.search.empty.body')}
          />
        }
      >
        {(data) => {
          const shown = data.items.filter((h) => !kind || h.memory.kind === kind);
          const top = Math.max(...data.items.map((h) => h.score), 0);
          const selected = shown.find((h) => h.memory.id === selectedId) ?? null;
          return (
            <div
              className={cn(
                'grid items-start gap-4',
                selected && 'lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]',
              )}
            >
              <div className="flex min-w-0 flex-col gap-3">
                <p className="text-sm text-muted-foreground" role="status">
                  {t('product.search.count', {
                    shown: formatNumber(locale, shown.length),
                    page: formatNumber(locale, cursors.length),
                  })}{' '}
                  {kind ? t('product.search.kindNote') : null}
                </p>
                {shown.length === 0 ? (
                  <EmptyState
                    title={t('product.search.empty.kindTitle')}
                    description={t('product.search.empty.kindBody')}
                  />
                ) : (
                  <ol aria-label={t('product.search.results')} className="flex flex-col gap-3">
                    {shown.map((hit) => (
                      <HitItem
                        key={hit.memory.id}
                        hit={hit}
                        top={top}
                        tokens={tokens}
                        selected={hit.memory.id === selectedId}
                        onSelect={() =>
                          setSelectedId((cur) => (cur === hit.memory.id ? null : hit.memory.id))
                        }
                      />
                    ))}
                  </ol>
                )}
                <nav
                  aria-label={t('product.search.pagination')}
                  className="flex items-center justify-between gap-2"
                >
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={cursors.length === 1}
                    onClick={() => setCursors(cursors.slice(0, -1))}
                  >
                    {t('product.search.previous')}
                  </Button>
                  <span className="text-xs text-muted-foreground">
                    {t('product.search.page', {
                      page: formatNumber(locale, cursors.length),
                    })}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={data.next_cursor === null}
                    onClick={() => data.next_cursor && setCursors([...cursors, data.next_cursor])}
                  >
                    {t('product.search.next')}
                  </Button>
                </nav>
              </div>
              {selected ? (
                <section
                  aria-label={t('product.search.detail.label')}
                  className="min-w-0 rounded-lg border bg-card p-4 text-card-foreground lg:sticky lg:top-20"
                  data-testid="search-detail"
                >
                  <h2 className="mb-2 text-base font-semibold wrap-break-word">
                    {selected.memory.title}
                  </h2>
                  <div className="mb-3 flex flex-wrap items-center gap-1.5">
                    <KindBadge kind={selected.memory.kind} />
                    <ValidityBadge validity={selected.memory.validity} />
                    <RevisionBadge revision={selected.memory.revision} />
                  </div>
                  <PlainText className="mb-3 rounded-md border bg-muted/30 p-3">
                    {selected.memory.content}
                  </PlainText>
                  <p className="mb-3 text-sm">
                    <EvidenceIndicator memory={selected.memory} />
                  </p>
                  <Link
                    to={`/app/memories/${selected.memory.id}`}
                    className={buttonVariants({
                      variant: 'outline',
                      size: 'sm',
                    })}
                  >
                    {t('product.search.detail.open')}
                  </Link>
                </section>
              ) : null}
            </div>
          );
        }}
      </QueryBoundary>
    </div>
  );
}

function HitItem({
  hit,
  top,
  tokens,
  selected,
  onSelect,
}: {
  hit: SearchHit;
  top: number;
  tokens: string[];
  selected: boolean;
  onSelect: () => void;
}) {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const label = useEnumLabel();
  const relative = top > 0 ? Math.round((hit.score / top) * 100) : 0;
  const m = hit.memory;
  return (
    <li
      className="flex flex-col gap-3 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6"
      data-testid="search-hit"
    >
      <div className="flex min-w-0 flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-base font-medium wrap-break-word">{m.title}</h2>
          <KindBadge kind={m.kind} />
          {m.pinned ? <Badge variant="outline">{t('product.shell.common.pinned')}</Badge> : null}
        </div>
        <p className="text-sm text-muted-foreground">
          <Snippet text={m.content} tokens={tokens} />
        </p>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <EvidenceIndicator memory={m} />
          <span>
            {t('product.search.source', {
              source: label('authorKind', m.source_kind),
            })}
          </span>
          <TimeText value={m.updated_at} />
          <span className="inline-flex items-center gap-2">
            <span aria-hidden="true" className="h-1.5 w-20 rounded-full bg-muted">
              <span
                className="block h-full rounded-full bg-primary"
                style={{ width: `${relative}%` }}
              />
            </span>
            <span>
              {t('product.search.score', {
                percent: formatNumber(locale, relative / 100, {
                  style: 'percent',
                }),
              })}
            </span>
          </span>
        </div>
      </div>
      <div className="shrink-0">
        <Button
          variant="outline"
          size="sm"
          aria-pressed={selected}
          aria-label={t('product.search.detailFor', { title: m.title })}
          onClick={onSelect}
        >
          {selected ? t('product.search.hideDetail') : t('product.search.showDetail')}
        </Button>
      </div>
    </li>
  );
}
