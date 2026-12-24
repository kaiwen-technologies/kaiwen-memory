import type { Commit, Memory, Principal } from '@kaiwen-technologies/api-client';
import {
  formatDateTime,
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
  StatusIndicator,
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
  type Status,
} from '@kaiwen-technologies/ui';
import * as React from 'react';
import { Link } from 'react-router';
import { MAX_PAGE_LIMIT, isRedactedMemory, type ProtoBranch, type ProtoConflict } from '../../data';
import {
  Facts,
  PageHeader,
  QueryBoundary,
  useDemo,
  useProtoQuery,
  useRedactionText,
  FramedTable,
  TABS,
} from '../../shell';
import { useLocale } from '../../../state/appearance';

const tk = (t: TFunction, key: string): string => tKey(t, key as ParseKeys);
const DOT_CAP = 10;
const BRANCH_TONE: Record<ProtoBranch['state'], Status> = {
  open: 'info',
  merged: 'success',
  abandoned: 'neutral',
};

function BranchState({ state }: { state: ProtoBranch['state'] }) {
  const { t } = useTranslation();
  return (
    <StatusIndicator
      status={BRANCH_TONE[state]}
      label={tk(t, `product.branches.states.${state}`)}
    />
  );
}

/** A synthetic fork sketch: main (circles) and the branch (squares) leave the branch point. */
function Divergence({ branch }: { branch: ProtoBranch }) {
  const { t } = useTranslation();
  const behind = Math.min(branch.behind, DOT_CAP);
  const ahead = Math.min(branch.ahead, DOT_CAP);
  const baseX = 130;
  const step = 34;
  return (
    <section aria-labelledby="branch-div-title" className="flex flex-col gap-2">
      <h3 id="branch-div-title" className="text-sm font-medium">
        {t('product.branches.divergence.title')}
      </h3>
      <p className="text-xs text-muted-foreground">
        {t('product.branches.divergence.description', { cap: DOT_CAP })}
      </p>
      <svg
        viewBox="0 0 560 140"
        role="img"
        aria-label={t('product.branches.divergence.svgLabel', {
          name: branch.name,
          ahead: branch.ahead,
          behind: branch.behind,
        })}
        className="h-auto w-full max-w-xl rounded-lg border bg-card text-foreground"
      >
        <line
          x1="20"
          y1="35"
          x2={baseX + step * (behind + 0.5)}
          y2="35"
          stroke="currentColor"
          strokeWidth="2"
        />
        <line
          x1={baseX}
          y1="35"
          x2={baseX + 30}
          y2="100"
          stroke="currentColor"
          strokeWidth="2"
          strokeDasharray="6 4"
        />
        <line
          x1={baseX + 30}
          y1="100"
          x2={baseX + 30 + step * (ahead + 0.5)}
          y2="100"
          stroke="currentColor"
          strokeWidth="2"
          strokeDasharray="6 4"
        />
        <text x="20" y="22" className="fill-foreground text-[12px]">
          {t('product.branches.divergence.main')}
        </text>
        <text x="20" y="125" className="fill-foreground text-[12px]">
          {t('product.branches.divergence.branch')}
        </text>
        <circle cx={baseX} cy="35" r="7" className="fill-foreground" />
        <text x={baseX} y="18" textAnchor="middle" className="fill-muted-foreground text-[11px]">
          {t('product.branches.divergence.basePoint')}
        </text>
        {Array.from({ length: behind }, (_, i) => (
          <circle
            key={i}
            cx={baseX + step * (i + 1)}
            cy="35"
            r="6"
            className="fill-card stroke-foreground stroke-2"
          />
        ))}
        {branch.behind > DOT_CAP ? (
          <text x={baseX + step * (behind + 1)} y="39" className="fill-foreground text-[12px]">
            {t('product.branches.divergence.more', { count: branch.behind - DOT_CAP })}
          </text>
        ) : null}
        {Array.from({ length: ahead }, (_, i) => (
          <rect
            key={i}
            x={baseX + 30 + step * (i + 1) - 6}
            y="94"
            width="12"
            height="12"
            className="fill-card stroke-foreground stroke-2"
          />
        ))}
        {branch.ahead > DOT_CAP ? (
          <text x={baseX + 30 + step * (ahead + 1)} y="104" className="fill-foreground text-[12px]">
            {t('product.branches.divergence.more', { count: branch.ahead - DOT_CAP })}
          </text>
        ) : null}
      </svg>
      <p className="text-sm">
        {t('product.branches.divergence.summary', { ahead: branch.ahead, behind: branch.behind })}
      </p>
    </section>
  );
}

/** Memories the caller cannot see are never listed (and never counted). */
function visibleChanged(ctx: Pick<Ctx, 'branch' | 'memories'>): string[] {
  return ctx.branch.changedMemoryIds.filter((id) => ctx.memories.has(id));
}

interface Ctx {
  branch: ProtoBranch;
  commits: Commit[];
  memories: Map<string, Memory>;
  conflicts: ProtoConflict[];
  principals: Principal[];
}

function memoryName(t: TFunction, ctx: Ctx, id: string): string {
  const m = ctx.memories.get(id);
  return !m || isRedactedMemory(m) ? t('product.branches.detail.redactedMemory') : m.title;
}

function Overview({ ctx }: { ctx: Ctx }) {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const { branch, commits, principals } = ctx;
  const commitLabel = (id: string): string => {
    const c = commits.find((x) => x.commit.commit_id === id);
    return c
      ? t('product.branches.detail.commit', { seq: c.commit.seq ?? '–', id: id.slice(0, 12) })
      : t('product.branches.detail.commitUnknown');
  };
  const author = principals.find((p) => p.id === branch.createdBy)?.name ?? branch.createdBy;
  return (
    <div className="grid min-w-0 items-start gap-6 lg:grid-cols-2">
      <div className="flex min-w-0 flex-col gap-4">
        <Facts
          items={[
            {
              term: t('product.branches.list.state'),
              value: <BranchState state={branch.state} />,
            },
            { term: t('product.branches.detail.base'), value: commitLabel(branch.baseCommitId) },
            { term: t('product.branches.detail.head'), value: commitLabel(branch.headCommitId) },
            { term: t('product.branches.detail.createdBy'), value: author },
            {
              term: t('product.branches.detail.createdAt'),
              value: formatDateTime(locale, branch.createdAt),
            },
          ]}
        />
        <section aria-labelledby="branch-changed-title" className="flex flex-col gap-1">
          <h3 id="branch-changed-title" className="text-sm font-medium">
            {t('product.branches.detail.changed')}
          </h3>
          {visibleChanged(ctx).length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {t('product.branches.detail.noChanged')}
            </p>
          ) : (
            <ul className="list-disc pl-5 text-sm">
              {visibleChanged(ctx).map((id) => (
                <li key={id}>{memoryName(t, ctx, id)}</li>
              ))}
            </ul>
          )}
        </section>
      </div>
      <Divergence branch={branch} />
    </div>
  );
}

function History({ ctx }: { ctx: Ctx }) {
  const redact = useRedactionText();
  const { t } = useTranslation();
  const { locale } = useLocale();
  const { branch, commits, principals } = ctx;
  const base = commits.find((c) => c.commit.commit_id === branch.baseCommitId);
  const head = commits.find((c) => c.commit.commit_id === branch.headCommitId);
  const rows =
    base && head
      ? commits.filter((c) => {
          // a number is withheld from a restricted reader: then nothing can be placed
          const [seq, from, to] = [c.commit.seq, base.commit.seq, head.commit.seq];
          return seq !== null && from !== null && to !== null && seq > from && seq <= to;
        })
      : [];
  return (
    <div className="flex flex-col gap-3">
      {!base || !head ? (
        <Alert>
          <AlertDescription>
            {t('product.branches.history.incomplete', { limit: MAX_PAGE_LIMIT })}
          </AlertDescription>
        </Alert>
      ) : null}
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('product.branches.history.empty')}</p>
      ) : (
        <FramedTable>
          <TableCaption className="sr-only">{t('product.branches.history.caption')}</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead scope="col">{t('product.branches.history.seq')}</TableHead>
              <TableHead scope="col">{t('product.branches.history.message')}</TableHead>
              <TableHead scope="col">{t('product.branches.history.author')}</TableHead>
              <TableHead scope="col">{t('product.branches.history.when')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((c) => (
              <TableRow key={c.commit.commit_id}>
                <TableCell>{c.commit.seq ?? '–'}</TableCell>
                <TableCell className="whitespace-normal">{redact(c.commit.message)}</TableCell>
                <TableCell>
                  {principals.find((p) => p.id === c.commit.author)?.name ?? c.commit.author}
                </TableCell>
                <TableCell>{formatDateTime(locale, c.commit.created_at)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </FramedTable>
      )}
    </div>
  );
}

function MergePreview({ ctx }: { ctx: Ctx }) {
  const { t } = useTranslation();
  const { branch, conflicts } = ctx;
  const mine = conflicts.filter((c) => c.branchId === branch.id && ctx.memories.has(c.memoryId));
  const open = mine.filter((c) => c.state === 'open').length;
  const outcome = (id: string): string => {
    const c = mine.find((x) => x.memoryId === id);
    return !c
      ? t('product.branches.merge.clean')
      : c.state === 'open'
        ? t('product.branches.merge.conflictOpen')
        : t('product.branches.merge.conflictResolved');
  };
  const closed = branch.state !== 'open';
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">{t('product.branches.merge.intro')}</p>
      {visibleChanged(ctx).length > 0 ? (
        <FramedTable>
          <TableCaption className="sr-only">{t('product.branches.merge.caption')}</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead scope="col">{t('product.branches.merge.memory')}</TableHead>
              <TableHead scope="col">{t('product.branches.merge.outcome')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {visibleChanged(ctx).map((id) => (
              <TableRow key={id}>
                <TableCell className="whitespace-normal">{memoryName(t, ctx, id)}</TableCell>
                <TableCell>{outcome(id)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </FramedTable>
      ) : (
        <p className="text-sm text-muted-foreground">{t('product.branches.detail.noChanged')}</p>
      )}
      <p className="text-sm font-medium">
        {closed
          ? t('product.branches.merge.resultClosed', {
              state: tk(t, `product.branches.states.${branch.state}`).toLowerCase(),
            })
          : open > 0
            ? t('product.branches.merge.resultBlocked', { count: open })
            : t('product.branches.merge.resultClean')}
      </p>
      <Alert>
        <AlertDescription>{t('product.branches.merge.disabled')}</AlertDescription>
      </Alert>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" disabled>
          {t('product.branches.merge.action')}
        </Button>
        {open > 0 ? (
          <Link
            to="/app/conflicts"
            className="inline-flex h-8 items-center rounded-lg border px-3 text-sm font-medium focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {t('product.branches.merge.openConflicts')}
          </Link>
        ) : null}
      </div>
    </div>
  );
}

function BranchList({
  branches,
  selectedId,
  onSelect,
}: {
  branches: ProtoBranch[];
  selectedId: string;
  onSelect: (id: string) => void;
}) {
  const { t } = useTranslation();
  const { locale } = useLocale();
  return (
    <FramedTable>
      <TableCaption className="sr-only">{t('product.branches.list.caption')}</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead scope="col">{t('product.branches.list.name')}</TableHead>
          <TableHead scope="col">{t('product.branches.list.state')}</TableHead>
          <TableHead scope="col">{t('product.branches.list.ahead')}</TableHead>
          <TableHead scope="col">{t('product.branches.list.behind')}</TableHead>
          <TableHead scope="col">{t('product.branches.list.created')}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {branches.map((b) => (
          <TableRow key={b.id} data-state={b.id === selectedId ? 'selected' : undefined}>
            <TableCell>
              <button
                type="button"
                className="text-left font-medium underline underline-offset-4 focus-visible:ring-3 focus-visible:ring-ring/50"
                aria-pressed={b.id === selectedId}
                aria-label={t('product.branches.list.select', { name: b.name })}
                onClick={() => onSelect(b.id)}
              >
                {b.name}
              </button>
              {b.id === selectedId ? (
                <Badge variant="secondary" className="ml-2">
                  {t('product.branches.list.selected')}
                </Badge>
              ) : null}
            </TableCell>
            <TableCell>
              <BranchState state={b.state} />
            </TableCell>
            <TableCell>{b.ahead}</TableCell>
            <TableCell>{b.behind}</TableCell>
            <TableCell>{formatDateTime(locale, b.createdAt)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </FramedTable>
  );
}

function BranchesBody({
  branches,
  memoryList,
  conflictList,
}: {
  branches: ProtoBranch[];
  memoryList: Memory[];
  conflictList: ProtoConflict[];
}) {
  const { t } = useTranslation();
  const demo = useDemo();
  const ws = demo.workspaceId;
  const [picked, setPicked] = React.useState<string | null>(null);
  const commits = useProtoQuery<{ items: Commit[] }>({
    operationId: 'list_commits',
    path: { workspace_id: ws },
    query: { limit: MAX_PAGE_LIMIT },
  });
  const principals = useProtoQuery<{ items: Principal[] }>({
    operationId: 'proto.list_principals',
  });
  const branch = branches.find((b) => b.id === picked) ?? branches[0]!;
  const memoryMap = React.useMemo(
    () => new Map(memoryList.map((m) => [m.id, m] as const)),
    [memoryList],
  );
  const ctx: Ctx = {
    branch,
    commits: commits.data?.items ?? [],
    memories: memoryMap,
    conflicts: conflictList,
    principals: principals.data?.items ?? [],
  };
  return (
    <div className="flex min-w-0 flex-col gap-6">
      <section aria-labelledby="branch-list-title" className="min-w-0">
        <h2 id="branch-list-title" className="mb-2 text-base font-semibold">
          {t('product.branches.list.title')}
        </h2>
        <BranchList branches={branches} selectedId={branch.id} onSelect={setPicked} />
      </section>
      <Card className="min-w-0">
        <CardHeader>
          <CardTitle>
            <h2>{t('product.branches.detail.title', { name: branch.name })}</h2>
          </CardTitle>
          <CardDescription>
            <BranchState state={branch.state} />
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Tabs defaultValue="overview" key={branch.id}>
            <TabsList className={TABS} aria-label={t('product.branches.detail.views')}>
              <TabsTrigger value="overview">{t('product.branches.detail.overview')}</TabsTrigger>
              <TabsTrigger value="history">{t('product.branches.detail.history')}</TabsTrigger>
              <TabsTrigger value="merge">{t('product.branches.detail.merge')}</TabsTrigger>
            </TabsList>
            <TabsContent value="overview" className="pt-3">
              <Overview ctx={ctx} />
            </TabsContent>
            <TabsContent value="history" className="pt-3">
              <History ctx={ctx} />
            </TabsContent>
            <TabsContent value="merge" className="pt-3">
              <MergePreview ctx={ctx} />
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>
    </div>
  );
}

export default function Page() {
  const { t } = useTranslation();
  const demo = useDemo();
  const branches = useProtoQuery<{ items: ProtoBranch[] }>({
    operationId: 'proto.list_branches',
    path: { workspace_id: demo.workspaceId },
  });
  const memories = useProtoQuery<{ items: Memory[] }>({
    operationId: 'list_memories',
    path: { workspace_id: demo.workspaceId },
    query: { limit: MAX_PAGE_LIMIT },
  });
  const conflicts = useProtoQuery<{ items: ProtoConflict[] }>({
    operationId: 'proto.list_conflicts',
    path: { workspace_id: demo.workspaceId },
  });
  return (
    <div className="flex flex-col gap-4" data-screen="branches">
      <PageHeader screen="branches" />
      <Alert>
        <AlertTitle>{t('product.branches.notice.title')}</AlertTitle>
        <AlertDescription>{t('product.branches.notice.body')}</AlertDescription>
      </Alert>
      <QueryBoundary
        query={branches}
        isEmpty={(d) => d.items.length === 0}
        empty={<p className="text-sm text-muted-foreground">{t('product.branches.list.empty')}</p>}
      >
        {(d) => (
          <QueryBoundary query={memories}>
            {(m) => (
              <QueryBoundary query={conflicts}>
                {(c) => (
                  <BranchesBody
                    key={demo.workspaceId}
                    branches={d.items}
                    memoryList={m.items}
                    conflictList={c.items}
                  />
                )}
              </QueryBoundary>
            )}
          </QueryBoundary>
        )}
      </QueryBoundary>
    </div>
  );
}
