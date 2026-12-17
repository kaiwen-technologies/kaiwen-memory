import type { Memory } from '@kaiwen-technologies/api-client';
import { tKey, useTranslation, type ParseKeys, type TFunction } from '@kaiwen-technologies/i18n';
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
  Label,
  NativeSelect,
  NativeSelectOption,
  RadioGroup,
  RadioGroupItem,
  StatusIndicator,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  toast,
} from '@kaiwen-technologies/ui';
import * as React from 'react';
import {
  MAX_PAGE_LIMIT,
  isRedactedMemory,
  type ProtoBranch,
  type ProtoConflict,
  type Revision,
} from '../../data';
import {
  PageHeader,
  QueryBoundary,
  asApiError,
  useDemo,
  useIdempotencyKey,
  useProtoMutation,
  useProtoQuery,
} from '../../shell';

const tk = (t: TFunction, key: string): string => tKey(t, key as ParseKeys);

type Filter = 'all' | 'open' | 'resolved';

function StateBadge({ state }: { state: ProtoConflict['state'] }) {
  const { t } = useTranslation();
  return (
    <StatusIndicator
      status={state === 'open' ? 'warning' : 'success'}
      label={tk(t, `product.conflicts.states.${state}`)}
    />
  );
}

function Version({
  heading,
  revision,
  text,
  changed,
}: {
  heading: string;
  revision: number | null;
  text: string | null;
  changed: boolean | null;
}) {
  const { t } = useTranslation();
  return (
    <section className="flex min-w-0 flex-col gap-2 rounded-lg border p-3" aria-label={heading}>
      <h3 className="text-sm font-medium">{heading}</h3>
      {revision !== null ? (
        <p className="text-xs text-muted-foreground">
          {t('product.conflicts.detail.revision', { revision })}
        </p>
      ) : null}
      {text === null ? (
        <p className="text-sm text-muted-foreground">
          {t('product.conflicts.detail.baseUnavailable')}
        </p>
      ) : (
        <pre className="font-sans text-sm break-words whitespace-pre-wrap">{text}</pre>
      )}
      {changed === null ? null : (
        <Badge variant={changed ? 'outline' : 'secondary'} className="w-fit">
          {changed
            ? t('product.conflicts.detail.changed')
            : t('product.conflicts.detail.unchanged')}
        </Badge>
      )}
    </section>
  );
}

function Resolution({ conflict }: { conflict: ProtoConflict }) {
  const { t } = useTranslation();
  const key = useIdempotencyKey();
  const [choice, setChoice] = React.useState<'main' | 'branch' | ''>('');
  const [announce, setAnnounce] = React.useState('');
  const mutation = useProtoMutation<ProtoConflict, 'main' | 'branch'>({
    name: 'resolve_conflict',
    buildCall: (resolution) => ({
      operationId: 'proto.resolve_conflict',
      path: { conflict_id: conflict.id },
      body: {
        resolution,
        expected_main_revision: conflict.mainRevision,
        expected_branch_revision: conflict.branchRevision,
      },
      idempotencyKey: key.current(),
    }),
    onSuccess: (_data, resolution) => {
      key.renew();
      const label =
        resolution === 'main'
          ? t('product.conflicts.resolve.choiceMain')
          : t('product.conflicts.resolve.choiceBranch');
      toast.add({ title: t('product.conflicts.resolve.doneToast') });
      setAnnounce(t('product.conflicts.resolve.done', { choice: label }));
    },
  });
  const err = asApiError(mutation.error);
  const errorText = !err
    ? null
    : err.code === 'TIMEOUT'
      ? t('product.conflicts.resolve.errorTimeout')
      : err.code === 'FORBIDDEN'
        ? t('product.conflicts.resolve.errorForbidden')
        : err.code === 'STALE_CONFLICT'
          ? t('product.conflicts.resolve.errorStale')
          : t('product.conflicts.resolve.errorOther', { code: err.code });

  if (conflict.state === 'resolved')
    return (
      <p className="text-sm">
        {t('product.conflicts.resolve.resolvedWith', {
          choice:
            conflict.resolution === 'branch'
              ? t('product.conflicts.resolve.choiceBranch')
              : t('product.conflicts.resolve.choiceMain'),
        })}
      </p>
    );
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (choice) mutation.mutate(choice);
      }}
    >
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium">
          {t('product.conflicts.resolve.legend')}
        </legend>
        <RadioGroup
          aria-label={t('product.conflicts.resolve.legend')}
          value={choice}
          onValueChange={(v) => setChoice(v === 'main' || v === 'branch' ? v : '')}
        >
          <div className="flex items-center gap-2">
            <RadioGroupItem value="main" id="cfl-main" />
            <Label htmlFor="cfl-main">{t('product.conflicts.resolve.keepCurrent')}</Label>
          </div>
          <div className="flex items-center gap-2">
            <RadioGroupItem value="branch" id="cfl-branch" />
            <Label htmlFor="cfl-branch">{t('product.conflicts.resolve.takeIncoming')}</Label>
          </div>
        </RadioGroup>
      </fieldset>
      <p className="text-xs text-muted-foreground">{t('product.conflicts.resolve.manual')}</p>
      {errorText ? (
        <Alert variant="destructive">
          <AlertDescription>{errorText}</AlertDescription>
        </Alert>
      ) : null}
      <div>
        <Button type="submit" disabled={!choice || mutation.isPending}>
          {mutation.isPending
            ? t('product.conflicts.resolve.applying')
            : t('product.conflicts.resolve.apply')}
        </Button>
      </div>
      <p role="status" className="sr-only">
        {announce}
      </p>
    </form>
  );
}

function Detail({
  conflict,
  memory,
  branch,
}: {
  conflict: ProtoConflict;
  memory: Memory;
  branch: ProtoBranch | undefined;
}) {
  const { t } = useTranslation();
  const demo = useDemo();
  const redacted = isRedactedMemory(memory);
  const history = useProtoQuery<{ items: Revision[] }>(
    {
      operationId: 'memory_history',
      path: { workspace_id: demo.workspaceId, memory_id: conflict.memoryId },
    },
    { enabled: !redacted },
  );
  const field = tk(t, `product.conflicts.fields.${conflict.field}`);
  const name = redacted ? t('product.conflicts.list.redactedMemory') : memory.title;
  const baseRev = history.data?.items.find((r) => r.revision === conflict.baseRevision);
  const base = baseRev ? (conflict.field === 'title' ? baseRev.title : baseRev.content) : null;

  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle>
          <h2>{t('product.conflicts.detail.title', { memory: name })}</h2>
        </CardTitle>
        <CardDescription className="flex flex-wrap items-center gap-2">
          <span>{t('product.conflicts.detail.branch', { branch: branch?.name ?? '', field })}</span>
          <StateBadge state={conflict.state} />
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {redacted ? (
          <Alert>
            <AlertTitle>{t('product.conflicts.detail.redactedTitle')}</AlertTitle>
            <AlertDescription>{t('product.conflicts.detail.redactedBody')}</AlertDescription>
          </Alert>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">{t('product.conflicts.detail.rule')}</p>
            <div
              role="group"
              aria-label={t('product.conflicts.detail.threeWay')}
              className="grid gap-3 md:grid-cols-3"
            >
              <Version
                heading={t('product.conflicts.detail.base')}
                revision={conflict.baseRevision}
                text={base}
                changed={null}
              />
              <Version
                heading={t('product.conflicts.detail.current')}
                revision={conflict.mainRevision}
                text={conflict.mainText}
                changed={base === null ? null : conflict.mainText !== base}
              />
              <Version
                heading={t('product.conflicts.detail.incoming')}
                revision={conflict.branchRevision}
                text={conflict.branchText}
                changed={base === null ? null : conflict.branchText !== base}
              />
            </div>
            <section className="flex flex-col gap-2" aria-labelledby="cfl-resolve-title">
              <h3 id="cfl-resolve-title" className="text-sm font-medium">
                {t('product.conflicts.resolve.title')}
              </h3>
              <Resolution key={conflict.id} conflict={conflict} />
            </section>
          </>
        )}
      </CardContent>
    </Card>
  );
}

function ConflictsBody({
  conflicts,
  memoryList,
}: {
  conflicts: ProtoConflict[];
  memoryList: Memory[];
}) {
  const { t } = useTranslation();
  const demo = useDemo();
  const ws = demo.workspaceId;
  const [filter, setFilter] = React.useState<Filter>('all');
  const [picked, setPicked] = React.useState<string | null>(null);
  const branches = useProtoQuery<{ items: ProtoBranch[] }>({
    operationId: 'proto.list_branches',
    path: { workspace_id: ws },
  });
  const visible = React.useMemo(() => {
    const byId = new Map(memoryList.map((m) => [m.id, m] as const));
    // a conflict on a memory the caller cannot see does not exist for them (never listed, never counted)
    return conflicts
      .filter((c) => byId.has(c.memoryId))
      .map((c) => ({ conflict: c, memory: byId.get(c.memoryId)! }));
  }, [conflicts, memoryList]);
  const rows = visible.filter((v) => filter === 'all' || v.conflict.state === filter);
  const current = rows.find((r) => r.conflict.id === picked) ?? rows[0];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="cfl-filter">{t('product.conflicts.filter.label')}</Label>
        <NativeSelect
          id="cfl-filter"
          value={filter}
          onChange={(e) => setFilter(e.target.value as Filter)}
        >
          <NativeSelectOption value="all">{t('product.conflicts.filter.all')}</NativeSelectOption>
          <NativeSelectOption value="open">{t('product.conflicts.filter.open')}</NativeSelectOption>
          <NativeSelectOption value="resolved">
            {t('product.conflicts.filter.resolved')}
          </NativeSelectOption>
        </NativeSelect>
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('product.conflicts.list.empty')}</p>
      ) : (
        <div className="grid min-w-0 gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <section aria-labelledby="cfl-list-title" className="min-w-0">
            <h2 id="cfl-list-title" className="mb-2 text-lg font-semibold">
              {t('product.conflicts.list.title')}
            </h2>
            <Table>
              <TableCaption>{t('product.conflicts.list.caption')}</TableCaption>
              <TableHeader>
                <TableRow>
                  <TableHead scope="col">{t('product.conflicts.list.memory')}</TableHead>
                  <TableHead scope="col">{t('product.conflicts.list.branch')}</TableHead>
                  <TableHead scope="col">{t('product.conflicts.list.field')}</TableHead>
                  <TableHead scope="col">{t('product.conflicts.list.state')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map(({ conflict: c, memory: m }) => {
                  const name = isRedactedMemory(m)
                    ? t('product.conflicts.list.redactedMemory')
                    : m.title;
                  const selected = current?.conflict.id === c.id;
                  return (
                    <TableRow key={c.id} data-state={selected ? 'selected' : undefined}>
                      <TableCell>
                        <button
                          type="button"
                          className="text-left font-medium underline underline-offset-4 focus-visible:ring-3 focus-visible:ring-ring/50"
                          aria-pressed={selected}
                          aria-label={t('product.conflicts.list.select', { memory: name })}
                          onClick={() => setPicked(c.id)}
                        >
                          {name}
                        </button>
                        {selected ? (
                          <Badge variant="secondary" className="ml-2">
                            {t('product.conflicts.list.selected')}
                          </Badge>
                        ) : null}
                      </TableCell>
                      <TableCell>
                        {branches.data?.items.find((b) => b.id === c.branchId)?.name ?? ''}
                      </TableCell>
                      <TableCell>{tk(t, `product.conflicts.fields.${c.field}`)}</TableCell>
                      <TableCell>
                        <StateBadge state={c.state} />
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </section>
          {current ? (
            <Detail
              key={current.conflict.id}
              conflict={current.conflict}
              memory={current.memory}
              branch={branches.data?.items.find((b) => b.id === current.conflict.branchId)}
            />
          ) : null}
        </div>
      )}
    </div>
  );
}

export default function Page() {
  const { t } = useTranslation();
  const demo = useDemo();
  const conflicts = useProtoQuery<{ items: ProtoConflict[] }>({
    operationId: 'proto.list_conflicts',
    path: { workspace_id: demo.workspaceId },
  });
  const memories = useProtoQuery<{ items: Memory[] }>({
    operationId: 'list_memories',
    path: { workspace_id: demo.workspaceId },
    query: { limit: MAX_PAGE_LIMIT },
  });
  return (
    <div className="flex flex-col gap-4" data-screen="conflicts">
      <PageHeader screen="conflicts" />
      <Alert>
        <AlertTitle>{t('product.conflicts.notice.title')}</AlertTitle>
        <AlertDescription>{t('product.conflicts.notice.body')}</AlertDescription>
      </Alert>
      <QueryBoundary
        query={conflicts}
        isEmpty={(d) => d.items.length === 0}
        empty={<p className="text-sm text-muted-foreground">{t('product.conflicts.list.empty')}</p>}
      >
        {(d) => (
          <QueryBoundary query={memories}>
            {(m) => (
              <ConflictsBody key={demo.workspaceId} conflicts={d.items} memoryList={m.items} />
            )}
          </QueryBoundary>
        )}
      </QueryBoundary>
    </div>
  );
}
