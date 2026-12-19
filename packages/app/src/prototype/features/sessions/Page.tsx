import type {
  Checkpoint,
  ContextReceipt,
  OperationStatus,
  Project,
  Session,
} from '@kaiwen-technologies/api-client';
import {
  formatDateTime,
  formatNumber,
  tKey,
  useTranslation,
  type ParseKeys,
  type TFunction,
} from '@kaiwen-technologies/i18n';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  DataTable,
  Label,
  NativeSelect,
  NativeSelectOption,
  StatusIndicator,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  type ColumnDef,
} from '@kaiwen-technologies/ui';
import * as React from 'react';
import { Link, useParams } from 'react-router';
import { MAX_PAGE_LIMIT, type ProtoAgent, type ProtoSessionEvent } from '../../data';
import { PageHeader, QueryBoundary, useDemo, useProtoQuery } from '../../shell';
import { useLocale } from '../../../state/appearance';

const tk = (t: TFunction, key: string): string => tKey(t, key as ParseKeys);
const PAGE_SIZE = 5;
const TIMELINE_STEP = 6;

type Category = 'memory' | 'context' | 'error' | 'checkpoint';
interface TimelineEvent {
  id: string;
  at: string;
  category: Category;
  label: string;
  detail: string | null;
  /** Synthetic English text of the fixture, shown as is. */
  raw?: string;
}

const KIND_CATEGORY: Record<ProtoSessionEvent['kind'], Category> = {
  prompt: 'context',
  tool_result: 'context',
  compaction: 'context',
  memory_read: 'memory',
  memory_write: 'memory',
  checkpoint: 'checkpoint',
};

interface Lookups {
  agents: ProtoAgent[];
  projects: Project[];
}

function agentName(t: TFunction, s: Session, l: Lookups): string {
  return (
    l.agents.find((a) => a.principalId === s.principal_id)?.name ??
    s.client_type ??
    t('product.sessions.list.unknownAgent')
  );
}

function projectName(t: TFunction, s: Session, l: Lookups): string {
  return (
    l.projects.find((p) => p.id === s.project_id)?.name ?? t('product.sessions.list.noProject')
  );
}

function SessionState({ state }: { state: string }) {
  const { t } = useTranslation();
  return (
    <StatusIndicator
      status={state === 'active' ? 'info' : 'neutral'}
      label={tk(t, `product.shell.enums.sessionState.${state}`)}
    />
  );
}

function SessionList({ sessions, lookups }: { sessions: Session[]; lookups: Lookups }) {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const [pageIndex, setPageIndex] = React.useState(0);
  const pageCount = Math.max(1, Math.ceil(sessions.length / PAGE_SIZE));
  const rows = sessions.slice(pageIndex * PAGE_SIZE, (pageIndex + 1) * PAGE_SIZE);
  const columns = React.useMemo<ColumnDef<Session, unknown>[]>(
    () => [
      {
        id: 'session',
        header: t('product.sessions.list.session'),
        cell: ({ row }) => (
          <Link
            to={`/app/sessions/${row.original.id}`}
            aria-label={t('product.sessions.list.open', { id: row.original.id })}
            className="font-medium underline underline-offset-4 focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {row.original.id}
          </Link>
        ),
      },
      {
        id: 'agent',
        header: t('product.sessions.list.agent'),
        cell: ({ row }) => agentName(t, row.original, lookups),
      },
      {
        id: 'project',
        header: t('product.sessions.list.project'),
        cell: ({ row }) => projectName(t, row.original, lookups),
      },
      {
        id: 'state',
        header: t('product.sessions.list.state'),
        cell: ({ row }) => <SessionState state={row.original.state} />,
      },
      {
        id: 'activity',
        header: t('product.sessions.list.activity'),
        cell: ({ row }) => formatDateTime(locale, row.original.last_activity_at),
      },
      {
        id: 'unsaved',
        header: t('product.sessions.list.unsaved'),
        cell: ({ row }) => formatNumber(locale, row.original.unsaved_events),
      },
    ],
    [t, locale, lookups],
  );
  return (
    <DataTable
      columns={columns}
      data={rows}
      getRowId={(s) => s.id}
      labels={{
        caption: t('product.sessions.list.caption'),
        previous: t('common.previous'),
        next: t('common.next'),
        pageSummary: t('product.sessions.list.summary', {
          page: formatNumber(locale, pageIndex + 1),
          total: formatNumber(locale, pageCount),
        }),
        loading: t('product.shell.states.loading'),
        empty: t('product.sessions.list.empty'),
        paginationLabel: t('product.sessions.list.pages'),
      }}
      pagination={{ pageIndex, pageSize: PAGE_SIZE, pageCount, onPageChange: setPageIndex }}
    />
  );
}

function Timeline({ session }: { session: Session }) {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const demo = useDemo();
  const ws = demo.workspaceId;
  const events = useProtoQuery<{ items: ProtoSessionEvent[] }>({
    operationId: 'proto.list_session_events',
    path: { session_id: session.id },
  });
  const receipts = useProtoQuery<{ items: ContextReceipt[] }>({
    operationId: 'proto.list_receipts',
    path: { workspace_id: ws },
    query: { session_id: session.id },
  });
  const operations = useProtoQuery<{ items: (OperationStatus & { workspaceId: string })[] }>({
    operationId: 'proto.list_operations',
    path: { workspace_id: ws },
  });
  const checkpoints = useProtoQuery<{ items: Checkpoint[] }>({
    operationId: 'list_checkpoints',
    path: { workspace_id: ws },
    query: { session_id: session.id },
  });
  const [category, setCategory] = React.useState<'all' | Category>('all');
  const [shown, setShown] = React.useState(TIMELINE_STEP);

  const merged = React.useMemo<TimelineEvent[]>(() => {
    const out: TimelineEvent[] = [];
    for (const e of events.data?.items ?? [])
      out.push({
        id: e.id,
        at: e.at,
        category: KIND_CATEGORY[e.kind],
        label: tk(t, `product.sessions.timeline.kinds.${e.kind}`),
        detail: null,
        raw: e.summary,
      });
    for (const r of receipts.data?.items ?? [])
      out.push({
        id: r.context_id,
        at: r.created_at,
        category: 'context',
        label: t('product.sessions.timeline.kinds.context'),
        detail: t('product.sessions.timeline.contextDetail', {
          items: r.items.length,
          tokens: formatNumber(locale, r.estimated_tokens),
        }),
      });
    for (const o of operations.data?.items ?? []) {
      if (o.session_id !== session.id || (o.state !== 'unknown' && o.state !== 'dispatched'))
        continue;
      out.push({
        id: o.operation_id,
        at: session.last_activity_at,
        category: 'error',
        label: tk(t, `product.sessions.timeline.kinds.error_${o.state}`),
        detail: t('product.sessions.timeline.errorDetail', {
          id: o.operation_id,
          tool: o.tool ?? '',
        }),
      });
    }
    for (const c of checkpoints.data?.items ?? [])
      out.push({
        id: c.id,
        at: c.created_at,
        category: 'checkpoint',
        label: t('product.sessions.timeline.kinds.checkpoint'),
        detail: t('product.sessions.timeline.checkpointDetail', {
          number: c.number,
          trigger: tk(t, `product.sessions.checkpoints.triggers.${c.trigger}`),
        }),
      });
    return out.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : a.id < b.id ? -1 : 1));
  }, [events.data, receipts.data, operations.data, checkpoints.data, session, t, locale]);

  const filtered = merged.filter((e) => category === 'all' || e.category === category);
  const visible = filtered.slice(0, shown);
  return (
    <section aria-labelledby="ses-timeline-title" className="flex flex-col gap-3">
      <div>
        <h2 id="ses-timeline-title" className="text-lg font-semibold">
          {t('product.sessions.timeline.title')}
        </h2>
        <p className="text-sm text-muted-foreground">
          {t('product.sessions.timeline.description', { limit: TIMELINE_STEP })}
        </p>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="ses-category">{t('product.sessions.timeline.filter')}</Label>
        <NativeSelect
          id="ses-category"
          value={category}
          onChange={(e) => {
            setCategory(e.target.value as 'all' | Category);
            setShown(TIMELINE_STEP);
          }}
        >
          <NativeSelectOption value="all">{t('product.sessions.timeline.all')}</NativeSelectOption>
          <NativeSelectOption value="memory">
            {t('product.sessions.timeline.memory')}
          </NativeSelectOption>
          <NativeSelectOption value="context">
            {t('product.sessions.timeline.context')}
          </NativeSelectOption>
          <NativeSelectOption value="error">
            {t('product.sessions.timeline.error')}
          </NativeSelectOption>
          <NativeSelectOption value="checkpoint">
            {t('product.sessions.timeline.checkpoint')}
          </NativeSelectOption>
        </NativeSelect>
      </div>
      {visible.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('product.sessions.timeline.empty')}</p>
      ) : (
        <ol aria-label={t('product.sessions.timeline.listLabel')} className="flex flex-col gap-2">
          {visible.map((e) => (
            <li
              key={`${e.category}:${e.id}`}
              className="flex flex-col gap-0.5 rounded-lg border p-3"
            >
              <div className="flex flex-wrap items-center gap-2">
                <StatusIndicator
                  status={
                    e.category === 'error'
                      ? 'warning'
                      : e.category === 'checkpoint'
                        ? 'success'
                        : 'neutral'
                  }
                  label={tk(t, `product.sessions.timeline.${e.category}`)}
                />
                <span className="text-sm font-medium">{e.label}</span>
                <time dateTime={e.at} className="text-xs text-muted-foreground">
                  {formatDateTime(locale, e.at)}
                </time>
              </div>
              {e.detail ? <p className="text-sm text-muted-foreground">{e.detail}</p> : null}
              {e.raw ? (
                <p lang="en" className="text-xs text-muted-foreground">
                  {e.raw}
                </p>
              ) : null}
            </li>
          ))}
        </ol>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-sm text-muted-foreground" role="status">
          {t('product.sessions.timeline.shown', {
            shown: visible.length,
            total: filtered.length,
          })}
        </p>
        {filtered.length > visible.length ? (
          <Button
            type="button"
            variant="outline"
            onClick={() => setShown((n) => n + TIMELINE_STEP)}
          >
            {t('product.sessions.timeline.more')}
          </Button>
        ) : null}
      </div>
    </section>
  );
}

function Checkpoints({ sessionId }: { sessionId: string }) {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const demo = useDemo();
  const query = useProtoQuery<{ items: Checkpoint[] }>({
    operationId: 'list_checkpoints',
    path: { workspace_id: demo.workspaceId },
    query: { session_id: sessionId },
  });
  const [picked, setPicked] = React.useState<string | null>(null);
  return (
    <section aria-labelledby="ses-chk-title" className="flex flex-col gap-3">
      <h2 id="ses-chk-title" className="text-lg font-semibold">
        {t('product.sessions.checkpoints.title')}
      </h2>
      <QueryBoundary
        query={query}
        isEmpty={(d) => d.items.length === 0}
        empty={
          <p className="text-sm text-muted-foreground">{t('product.sessions.checkpoints.empty')}</p>
        }
      >
        {(d) => {
          const current = d.items.find((c) => c.id === picked);
          return (
            <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
              <Table>
                <TableCaption>{t('product.sessions.checkpoints.caption')}</TableCaption>
                <TableHeader>
                  <TableRow>
                    <TableHead scope="col">{t('product.sessions.checkpoints.number')}</TableHead>
                    <TableHead scope="col">{t('product.sessions.checkpoints.trigger')}</TableHead>
                    <TableHead scope="col">{t('product.sessions.checkpoints.created')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {d.items.map((c) => (
                    <TableRow key={c.id} data-state={c.id === picked ? 'selected' : undefined}>
                      <TableCell>
                        <button
                          type="button"
                          className="font-medium underline underline-offset-4 focus-visible:ring-3 focus-visible:ring-ring/50"
                          aria-pressed={c.id === picked}
                          aria-label={t('product.sessions.checkpoints.select', {
                            number: c.number,
                          })}
                          onClick={() => setPicked(c.id)}
                        >
                          {c.number}
                        </button>
                        {c.id === picked ? (
                          <Badge variant="secondary" className="ml-2">
                            {t('product.sessions.checkpoints.selected')}
                          </Badge>
                        ) : null}
                      </TableCell>
                      <TableCell>
                        {tk(t, `product.sessions.checkpoints.triggers.${c.trigger}`)}
                      </TableCell>
                      <TableCell>{formatDateTime(locale, c.created_at)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <Card>
                <CardHeader>
                  <CardTitle>
                    <h3>
                      {current
                        ? t('product.sessions.checkpoints.detail', { number: current.number })
                        : t('product.sessions.checkpoints.title')}
                    </h3>
                  </CardTitle>
                  {!current ? (
                    <CardDescription>
                      {t('product.sessions.checkpoints.detailNone')}
                    </CardDescription>
                  ) : null}
                </CardHeader>
                {current ? <CheckpointDetail checkpoint={current} /> : null}
              </Card>
            </div>
          );
        }}
      </QueryBoundary>
    </section>
  );
}

function CheckpointDetail({ checkpoint: c }: { checkpoint: Checkpoint }) {
  const { t } = useTranslation();
  const list = (items: string[]) =>
    items.length === 0 ? (
      t('product.sessions.checkpoints.none')
    ) : (
      <ul className="list-disc pl-5">
        {items.map((i) => (
          <li key={i}>{i}</li>
        ))}
      </ul>
    );
  return (
    <CardContent>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
        <dt className="text-muted-foreground">{t('product.sessions.checkpoints.task')}</dt>
        <dd lang="en">{c.task}</dd>
        <dt className="text-muted-foreground">{t('product.sessions.checkpoints.completed')}</dt>
        <dd lang="en">{list(c.completed)}</dd>
        <dt className="text-muted-foreground">{t('product.sessions.checkpoints.remaining')}</dt>
        <dd lang="en">{list(c.remaining)}</dd>
        <dt className="text-muted-foreground">{t('product.sessions.checkpoints.blockers')}</dt>
        <dd lang="en">{list(c.blockers)}</dd>
        <dt className="text-muted-foreground">{t('product.sessions.checkpoints.nextAction')}</dt>
        <dd lang="en">{c.next_action ?? t('product.sessions.checkpoints.none')}</dd>
        <dt className="text-muted-foreground">{t('product.sessions.checkpoints.decisions')}</dt>
        <dd>{c.decisions.length}</dd>
        <dt className="text-muted-foreground">{t('product.sessions.checkpoints.references')}</dt>
        <dd>{c.references.length}</dd>
        <dt className="text-muted-foreground">{t('product.sessions.checkpoints.branch')}</dt>
        <dd>{c.git_branch ?? t('product.sessions.checkpoints.none')}</dd>
        <dt className="text-muted-foreground">{t('product.sessions.checkpoints.privacy')}</dt>
        <dd>{c.privacy}</dd>
      </dl>
    </CardContent>
  );
}

function SessionDetail({ sessionId, lookups }: { sessionId: string; lookups: Lookups }) {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const demo = useDemo();
  const query = useProtoQuery<Session>({
    operationId: 'get_session',
    path: { workspace_id: demo.workspaceId, session_id: sessionId },
  });
  return (
    <QueryBoundary query={query}>
      {(s) => (
        <div className="flex flex-col gap-6">
          <Card>
            <CardHeader>
              <CardTitle>
                <h2>{t('product.sessions.detail.title', { id: s.id })}</h2>
              </CardTitle>
              <CardDescription>
                <SessionState state={s.state} />
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
                <dt className="text-muted-foreground">{t('product.sessions.detail.agent')}</dt>
                <dd>{agentName(t, s, lookups)}</dd>
                <dt className="text-muted-foreground">{t('product.sessions.detail.client')}</dt>
                <dd>{s.client_type}</dd>
                <dt className="text-muted-foreground">{t('product.sessions.detail.project')}</dt>
                <dd>{projectName(t, s, lookups)}</dd>
                <dt className="text-muted-foreground">{t('product.sessions.detail.started')}</dt>
                <dd>{formatDateTime(locale, s.created_at)}</dd>
                <dt className="text-muted-foreground">{t('product.sessions.detail.activity')}</dt>
                <dd>{formatDateTime(locale, s.last_activity_at)}</dd>
                <dt className="text-muted-foreground">{t('product.sessions.detail.epoch')}</dt>
                <dd>{s.epoch}</dd>
                <dt className="text-muted-foreground">{t('product.sessions.detail.unsaved')}</dt>
                <dd>{s.unsaved_events}</dd>
              </dl>
              {s.checkpoint_recommended ? (
                <p className="text-sm font-medium">
                  {t('product.sessions.detail.checkpointRecommended')}
                </p>
              ) : null}
            </CardContent>
          </Card>
          <Timeline session={s} />
          <Checkpoints sessionId={s.id} />
        </div>
      )}
    </QueryBoundary>
  );
}

export default function Page() {
  const { t } = useTranslation();
  const demo = useDemo();
  const { sessionId } = useParams<{ sessionId: string }>();
  const sessions = useProtoQuery<{ items: Session[] }>({
    operationId: 'list_sessions',
    path: { workspace_id: demo.workspaceId },
    query: { limit: MAX_PAGE_LIMIT },
  });
  const projects = useProtoQuery<{ items: Project[] }>({
    operationId: 'list_projects',
    path: { workspace_id: demo.workspaceId },
  });
  // agents are an optional, admin-only enrichment: when unavailable the client type is shown instead
  const agents = useProtoQuery<{ items: ProtoAgent[] }>({ operationId: 'proto.list_agents' });
  const lookups: Lookups = {
    agents: agents.data?.items ?? [],
    projects: projects.data?.items ?? [],
  };
  return (
    <div className="flex flex-col gap-4" data-screen="sessions">
      <PageHeader screen="sessions" />
      <Alert>
        <AlertTitle>{t('product.sessions.notice.title')}</AlertTitle>
        <AlertDescription>{t('product.sessions.notice.body')}</AlertDescription>
      </Alert>
      {sessionId ? (
        <>
          <Link
            to="/app/sessions"
            className="w-fit text-sm font-medium underline underline-offset-4 focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {t('product.sessions.detail.back')}
          </Link>
          <SessionDetail
            key={`${demo.workspaceId}:${sessionId}`}
            sessionId={sessionId}
            lookups={lookups}
          />
        </>
      ) : (
        <QueryBoundary
          query={sessions}
          isEmpty={(d) => d.items.length === 0}
          empty={
            <p className="text-sm text-muted-foreground">{t('product.sessions.list.empty')}</p>
          }
        >
          {(d) => (
            <section aria-labelledby="ses-list-title" className="flex flex-col gap-2">
              <h2 id="ses-list-title" className="text-lg font-semibold">
                {t('product.sessions.list.title')}
              </h2>
              <SessionList key={demo.workspaceId} sessions={d.items} lookups={lookups} />
            </section>
          )}
        </QueryBoundary>
      )}
    </div>
  );
}
