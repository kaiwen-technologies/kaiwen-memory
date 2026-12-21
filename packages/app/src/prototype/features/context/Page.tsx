import type {
  CompiledContext,
  ContextReceipt,
  Memory,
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
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  FormField,
  Input,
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
  Textarea,
  toast,
  type ChartConfig,
} from '@kaiwen-technologies/ui';
import * as React from 'react';
import { Bar, BarChart, Cell, LabelList, XAxis, YAxis } from 'recharts';
import { MAX_PAGE_LIMIT, isRedactedMemory } from '../../data';
import {
  PageHeader,
  QueryBoundary,
  asApiError,
  useDemo,
  useIdempotencyKey,
  useProtoMutation,
  useProtoQuery,
  useRedactionText,
} from '../../shell';
import { useLocale } from '../../../state/appearance';

const tk = (t: TFunction, key: string): string => tKey(t, key as ParseKeys);
const BUDGET_MIN = 100;
const BUDGET_MAX = 8000;

/** A catalogue label for a code, or the code itself when the catalogue does not know it. */
function useCodeLabel(prefix: string) {
  const { t, i18n } = useTranslation();
  return (code: string): string => {
    const key = `${prefix}.${code}`;
    return i18n.exists(key) ? tk(t, key) : code;
  };
}

type Inspected =
  { source: 'compiled'; context: CompiledContext } | { source: 'receipt'; receipt: ContextReceipt };

function BudgetChart({ receipt }: { receipt: ContextReceipt }) {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const used = receipt.estimated_tokens;
  const free = Math.max(0, receipt.budget_tokens - used);
  const config = React.useMemo(
    () =>
      ({
        budget: { label: t('product.context.budget.budget'), color: 'var(--chart-1)' },
        used: { label: t('product.context.budget.used'), color: 'var(--chart-2)' },
        free: { label: t('product.context.budget.free'), color: 'var(--chart-3)' },
      }) satisfies ChartConfig,
    [t],
  );
  const data = [
    { key: 'budget', tokens: receipt.budget_tokens, fill: 'var(--color-budget)' },
    { key: 'used', tokens: used, fill: 'var(--color-used)' },
    { key: 'free', tokens: free, fill: 'var(--color-free)' },
  ];
  const label = (k: string) => tk(t, `product.context.budget.${k}`);
  return (
    <section aria-labelledby="ctx-budget-title" className="flex flex-col gap-3">
      <div>
        <h3 id="ctx-budget-title" className="font-medium">
          {t('product.context.budget.title')}
        </h3>
        <p className="text-sm font-medium text-muted-foreground">
          {t('product.context.budget.estimateLabel')}
        </p>
      </div>
      <div className="grid min-w-0 gap-4 md:grid-cols-2">
        <figure className="min-w-0">
          <figcaption className="mb-1 text-sm font-medium">
            {t('product.context.budget.chartTitle')}
          </figcaption>
          <p className="mb-2 text-xs text-muted-foreground">
            {t('product.context.budget.chartDescription')}
          </p>
          <ChartContainer
            config={config}
            className="aspect-auto h-44 w-full rounded-lg focus-within:ring-3 focus-within:ring-ring/50 focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <BarChart
              accessibilityLayer
              data={data}
              layout="vertical"
              margin={{ left: 8, right: 48 }}
            >
              <YAxis
                dataKey="key"
                type="category"
                tickLine={false}
                axisLine={false}
                width={110}
                tickFormatter={(k: string) => label(k)}
              />
              <XAxis type="number" hide />
              <ChartTooltip
                cursor={false}
                content={<ChartTooltipContent hideLabel nameKey="key" />}
              />
              <Bar dataKey="tokens" radius={4}>
                {data.map((d) => (
                  <Cell key={d.key} fill={d.fill} />
                ))}
                <LabelList
                  dataKey="tokens"
                  position="right"
                  formatter={(v: unknown) => formatNumber(locale, Number(v))}
                  className="fill-foreground"
                />
              </Bar>
            </BarChart>
          </ChartContainer>
        </figure>
        <Table>
          <TableCaption>{t('product.context.budget.tableCaption')}</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead scope="col">{t('product.context.budget.measure')}</TableHead>
              <TableHead scope="col">{t('product.context.budget.tokens')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.map((d) => (
              <TableRow key={d.key}>
                <TableCell>{label(d.key)}</TableCell>
                <TableCell>{formatNumber(locale, d.tokens)}</TableCell>
              </TableRow>
            ))}
            <TableRow>
              <TableCell>{t('product.context.budget.bytes')}</TableCell>
              <TableCell>
                {formatNumber(locale, receipt.bytes)} / {formatNumber(locale, receipt.max_bytes)}
              </TableCell>
            </TableRow>
            <TableRow>
              <TableCell>{t('product.context.budget.estimator')}</TableCell>
              <TableCell>{receipt.estimator}</TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </div>
    </section>
  );
}

function memoryName(t: TFunction, byId: Map<string, Memory>, id: string): string | null {
  const m = byId.get(id);
  if (!m) return null;
  return isRedactedMemory(m) ? t('product.context.selected.redacted') : m.title;
}

function Inspector({ inspected, byId }: { inspected: Inspected; byId: Map<string, Memory> }) {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const demo = useDemo();
  const reason = useCodeLabel('product.context.selected.reasons');
  const redact = useRedactionText();
  const exclusion = useCodeLabel('product.context.excluded.reasons');
  const receipt = inspected.source === 'compiled' ? inspected.context.receipt : inspected.receipt;
  // only records the caller may see are ever listed or counted
  const items = receipt.items.filter((i) => byId.has(i.memory_id));
  const excluded = receipt.exclusions.filter((e) => byId.has(e.memory_id));
  const safeToShow = receipt.items.every((i) => {
    const m = byId.get(i.memory_id);
    return m !== undefined && !isRedactedMemory(m);
  });
  const stored = useProtoQuery<{ context_id: string; text: string }>(
    {
      operationId: 'replay_context',
      path: { workspace_id: demo.workspaceId, context_id: receipt.context_id },
    },
    { enabled: inspected.source === 'receipt' && safeToShow },
  );
  const text =
    inspected.source === 'compiled' ? inspected.context.text : (stored.data?.text ?? null);

  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle>
          <h2>{t('product.context.inspector.title')}</h2>
        </CardTitle>
        <CardDescription className="flex flex-wrap items-center gap-2">
          <span>{t('product.context.inspector.receipt', { id: receipt.context_id })}</span>
          <span>
            {t('product.context.inspector.created', {
              when: formatDateTime(locale, receipt.created_at),
            })}
          </span>
          <Badge variant="secondary">
            {inspected.source === 'compiled'
              ? t('product.context.inspector.fromCompile')
              : t('product.context.inspector.fromReceipt')}
          </Badge>
          <StatusIndicator
            status={receipt.complete ? 'success' : 'warning'}
            label={
              receipt.complete
                ? t('product.context.inspector.complete')
                : t('product.context.inspector.partial')
            }
          />
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        <section aria-labelledby="ctx-sel-title" className="flex flex-col gap-2">
          <h3 id="ctx-sel-title" className="font-medium">
            {t('product.context.selected.title')}
          </h3>
          {items.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('product.context.selected.empty')}</p>
          ) : (
            <Table>
              <TableCaption>{t('product.context.selected.caption')}</TableCaption>
              <TableHeader>
                <TableRow>
                  <TableHead scope="col">{t('product.context.selected.memory')}</TableHead>
                  <TableHead scope="col">{t('product.context.selected.revision')}</TableHead>
                  <TableHead scope="col">{t('product.context.selected.reason')}</TableHead>
                  <TableHead scope="col">{t('product.context.selected.mandatory')}</TableHead>
                  <TableHead scope="col">{t('product.context.selected.evidence')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((i) => {
                  const m = byId.get(i.memory_id)!;
                  const ev = m.evidence_summary;
                  return (
                    <TableRow key={i.memory_id}>
                      <TableCell>{memoryName(t, byId, i.memory_id)}</TableCell>
                      <TableCell>{i.revision}</TableCell>
                      <TableCell>{reason(i.reason)}</TableCell>
                      <TableCell>
                        {i.mandatory
                          ? t('product.context.selected.yes')
                          : t('product.context.selected.no')}
                      </TableCell>
                      <TableCell>
                        {ev && ev.total > 0
                          ? t('product.context.selected.evidenceSummary', {
                              total: ev.total,
                              verified: ev.verified,
                            })
                          : t('product.context.selected.noEvidence')}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </section>

        <section aria-labelledby="ctx-exc-title" className="flex flex-col gap-2">
          <h3 id="ctx-exc-title" className="font-medium">
            {t('product.context.excluded.title')}
          </h3>
          <p className="text-xs text-muted-foreground">{t('product.context.excluded.note')}</p>
          {excluded.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('product.context.excluded.empty')}</p>
          ) : (
            <Table>
              <TableCaption>{t('product.context.excluded.caption')}</TableCaption>
              <TableHeader>
                <TableRow>
                  <TableHead scope="col">{t('product.context.excluded.memory')}</TableHead>
                  <TableHead scope="col">{t('product.context.excluded.reason')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {excluded.map((e) => (
                  <TableRow key={`${e.memory_id}:${e.reason}`}>
                    <TableCell>{memoryName(t, byId, e.memory_id)}</TableCell>
                    <TableCell>{exclusion(e.reason)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </section>

        <BudgetChart receipt={receipt} />

        <section aria-labelledby="ctx-diag-title" className="flex flex-col gap-2">
          <h3 id="ctx-diag-title" className="font-medium">
            {t('product.context.diagnostics.title')}
          </h3>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm sm:max-w-md">
            <dt className="text-muted-foreground">{t('product.context.diagnostics.kind')}</dt>
            <dd>{receipt.kind}</dd>
            <dt className="text-muted-foreground">{t('product.context.diagnostics.profile')}</dt>
            <dd>{receipt.profile}</dd>
            <dt className="text-muted-foreground">{t('product.context.diagnostics.compiler')}</dt>
            <dd>{receipt.compiler_version}</dd>
            <dt className="text-muted-foreground">{t('product.context.diagnostics.policy')}</dt>
            <dd>{receipt.policy_version}</dd>
            <dt className="text-muted-foreground">{t('product.context.diagnostics.epoch')}</dt>
            <dd>{receipt.epoch}</dd>
            <dt className="text-muted-foreground">{t('product.context.diagnostics.latency')}</dt>
            <dd>
              {t('product.context.diagnostics.latencyValue', {
                value: formatNumber(locale, receipt.latency_us),
              })}
            </dd>
            <dt className="text-muted-foreground">{t('product.context.diagnostics.commitSeq')}</dt>
            <dd>{receipt.memory_commit_seq ?? '–'}</dd>
            <dt className="text-muted-foreground">{t('product.context.diagnostics.selected')}</dt>
            <dd>{items.length}</dd>
            <dt className="text-muted-foreground">{t('product.context.diagnostics.excluded')}</dt>
            <dd>{excluded.length}</dd>
            <dt className="text-muted-foreground">{t('product.context.diagnostics.delivery')}</dt>
            <dd>{receipt.delivery_state}</dd>
          </dl>
          <p className="text-xs text-muted-foreground">{t('product.context.diagnostics.note')}</p>
        </section>

        <section aria-labelledby="ctx-text-title" className="flex flex-col gap-2">
          <h3 id="ctx-text-title" className="font-medium">
            {t('product.context.text.title')}
          </h3>
          <p className="text-xs text-muted-foreground">{t('product.context.text.untrusted')}</p>
          {!safeToShow ? (
            <p className="text-sm text-muted-foreground">{t('product.context.text.withheld')}</p>
          ) : text === null ? (
            <p className="text-sm text-muted-foreground">{t('product.context.text.loading')}</p>
          ) : (
            <pre
              lang="en"
              tabIndex={0}
              className="max-h-64 overflow-auto rounded-lg border p-3 font-mono text-xs break-words whitespace-pre-wrap focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              {redact(text)}
            </pre>
          )}
        </section>
      </CardContent>
    </Card>
  );
}

function RequestForm({
  sessions,
  projects,
  onCompiled,
}: {
  sessions: Session[];
  projects: Project[];
  onCompiled: (c: CompiledContext) => void;
}) {
  const { t } = useTranslation();
  const key = useIdempotencyKey();
  const demo = useDemo();
  const defaultSession = (sessions.find((s) => s.state === 'active') ?? sessions[0])?.id ?? '';
  const [sessionId, setSessionId] = React.useState(defaultSession);
  const [projectId, setProjectId] = React.useState('');
  const [task, setTask] = React.useState('');
  const [budget, setBudget] = React.useState('1500');
  const [errors, setErrors] = React.useState<{ session?: boolean; budget?: boolean }>({});
  const [announce, setAnnounce] = React.useState('');

  const mutation = useProtoMutation<CompiledContext, void>({
    name: 'compile_context',
    buildCall: () => ({
      operationId: 'compile_context',
      path: { workspace_id: demo.workspaceId },
      body: {
        session_id: sessionId,
        ...(projectId ? { project_id: projectId } : {}),
        ...(task.trim() ? { query: task.trim() } : {}),
        budget_tokens: Number(budget),
      },
      idempotencyKey: key.current(),
    }),
    onSuccess: (data) => {
      key.renew();
      toast.add({ title: t('product.context.form.done') });
      setAnnounce(t('product.context.form.done'));
      onCompiled(data);
    },
  });

  const err = asApiError(mutation.error);
  const errorText = !err
    ? null
    : err.code === 'FORBIDDEN'
      ? t('product.context.form.errorForbidden')
      : err.code === 'TIMEOUT'
        ? t('product.context.form.errorTimeout')
        : t('product.context.form.errorOther', { code: err.code });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const n = Number(budget);
    const next = {
      session: sessionId === '',
      budget: !Number.isInteger(n) || n < BUDGET_MIN || n > BUDGET_MAX,
    };
    setErrors(next);
    if (!next.session && !next.budget) mutation.mutate();
  };

  if (sessions.length === 0)
    return <p className="text-sm text-muted-foreground">{t('product.context.form.noSessions')}</p>;
  return (
    <form className="flex flex-col gap-4" onSubmit={submit} noValidate>
      <div className="grid gap-4 md:grid-cols-2">
        <FormField
          label={t('product.context.form.session')}
          error={errors.session ? t('product.context.form.sessionError') : undefined}
        >
          {(c) => (
            <NativeSelect
              {...c}
              className="w-full"
              value={sessionId}
              onChange={(e) => setSessionId(e.target.value)}
            >
              {sessions.map((s) => (
                <NativeSelectOption key={s.id} value={s.id}>
                  {t('product.context.form.sessionOption', {
                    id: s.id,
                    project: projects.find((p) => p.id === s.project_id)?.name ?? '–',
                  })}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          )}
        </FormField>
        <FormField label={t('product.context.form.scope')}>
          {(c) => (
            <NativeSelect
              {...c}
              className="w-full"
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
            >
              <NativeSelectOption value="">
                {t('product.context.form.scopeDefault')}
              </NativeSelectOption>
              {projects.map((p) => (
                <NativeSelectOption key={p.id} value={p.id}>
                  {p.name}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          )}
        </FormField>
      </div>
      <FormField
        label={t('product.context.form.task')}
        description={t('product.context.form.taskHint')}
      >
        {(c) => (
          <Textarea
            {...c}
            value={task}
            placeholder={t('product.context.form.taskPlaceholder')}
            onChange={(e) => setTask(e.target.value)}
          />
        )}
      </FormField>
      <FormField
        label={t('product.context.form.budget')}
        description={t('product.context.form.budgetHint', { min: BUDGET_MIN, max: BUDGET_MAX })}
        error={
          errors.budget
            ? t('product.context.form.budgetError', { min: BUDGET_MIN, max: BUDGET_MAX })
            : undefined
        }
      >
        {(c) => (
          <Input
            {...c}
            inputMode="numeric"
            className="max-w-40"
            value={budget}
            onChange={(e) => {
              setBudget(e.target.value);
              key.renew();
            }}
          />
        )}
      </FormField>
      {errorText ? (
        <Alert variant="destructive">
          <AlertDescription>{errorText}</AlertDescription>
        </Alert>
      ) : null}
      <div>
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending
            ? t('product.context.form.compiling')
            : t('product.context.form.compile')}
        </Button>
      </div>
      <p role="status" className="sr-only">
        {announce}
      </p>
    </form>
  );
}

function Receipts({
  receipts,
  selectedId,
  onSelect,
}: {
  receipts: ContextReceipt[];
  selectedId: string | null;
  onSelect: (r: ContextReceipt) => void;
}) {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const sorted = [...receipts].sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
  return (
    <section aria-labelledby="ctx-rec-title" className="flex flex-col gap-2">
      <h2 id="ctx-rec-title" className="text-lg font-semibold">
        {t('product.context.receipts.title')}
      </h2>
      {sorted.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('product.context.receipts.empty')}</p>
      ) : (
        <Table>
          <TableCaption>{t('product.context.receipts.caption')}</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead scope="col">{t('product.context.receipts.id')}</TableHead>
              <TableHead scope="col">{t('product.context.receipts.session')}</TableHead>
              <TableHead scope="col">{t('product.context.receipts.created')}</TableHead>
              <TableHead scope="col">{t('product.context.receipts.items')}</TableHead>
              <TableHead scope="col">{t('product.context.receipts.budget')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {sorted.map((r) => (
              <TableRow
                key={r.context_id}
                data-state={r.context_id === selectedId ? 'selected' : undefined}
              >
                <TableCell>
                  <button
                    type="button"
                    className="font-medium underline underline-offset-4 focus-visible:ring-3 focus-visible:ring-ring/50"
                    aria-pressed={r.context_id === selectedId}
                    aria-label={t('product.context.receipts.select', { id: r.context_id })}
                    onClick={() => onSelect(r)}
                  >
                    {r.context_id}
                  </button>
                  {r.context_id === selectedId ? (
                    <Badge variant="secondary" className="ml-2">
                      {t('product.context.receipts.selected')}
                    </Badge>
                  ) : null}
                </TableCell>
                <TableCell>{r.session_id}</TableCell>
                <TableCell>{formatDateTime(locale, r.created_at)}</TableCell>
                <TableCell>{r.items.length}</TableCell>
                <TableCell>
                  {t('product.context.receipts.ratio', {
                    used: formatNumber(locale, r.estimated_tokens),
                    budget: formatNumber(locale, r.budget_tokens),
                  })}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </section>
  );
}

function Body({
  sessions,
  projects,
  memories,
  receipts,
}: {
  sessions: Session[];
  projects: Project[];
  memories: Memory[];
  receipts: ContextReceipt[];
}) {
  const { t } = useTranslation();
  const [inspected, setInspected] = React.useState<Inspected | null>(null);
  const byId = React.useMemo(() => new Map(memories.map((m) => [m.id, m] as const)), [memories]);
  const selectedId = inspected
    ? inspected.source === 'compiled'
      ? inspected.context.context_id
      : inspected.receipt.context_id
    : null;
  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle>
            <h2>{t('product.context.form.title')}</h2>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <RequestForm
            sessions={sessions}
            projects={projects}
            onCompiled={(context) => setInspected({ source: 'compiled', context })}
          />
        </CardContent>
      </Card>
      {inspected ? (
        <Inspector key={selectedId} inspected={inspected} byId={byId} />
      ) : (
        <p className="text-sm text-muted-foreground">{t('product.context.inspector.none')}</p>
      )}
      <Receipts
        receipts={receipts}
        selectedId={selectedId}
        onSelect={(receipt) => setInspected({ source: 'receipt', receipt })}
      />
    </div>
  );
}

export default function Page() {
  const { t } = useTranslation();
  const demo = useDemo();
  const ws = demo.workspaceId;
  const sessions = useProtoQuery<{ items: Session[] }>({
    operationId: 'list_sessions',
    path: { workspace_id: ws },
    query: { limit: MAX_PAGE_LIMIT },
  });
  const projects = useProtoQuery<{ items: Project[] }>({
    operationId: 'list_projects',
    path: { workspace_id: ws },
  });
  const memories = useProtoQuery<{ items: Memory[] }>({
    operationId: 'list_memories',
    path: { workspace_id: ws },
    query: { limit: MAX_PAGE_LIMIT },
  });
  const receipts = useProtoQuery<{ items: ContextReceipt[] }>({
    operationId: 'proto.list_receipts',
    path: { workspace_id: ws },
  });
  return (
    <div className="flex flex-col gap-4" data-screen="context">
      <PageHeader screen="context" />
      <Alert>
        <AlertTitle>{t('product.context.notice.title')}</AlertTitle>
        <AlertDescription>{t('product.context.notice.body')}</AlertDescription>
      </Alert>
      <QueryBoundary query={sessions}>
        {(s) => (
          <QueryBoundary query={memories}>
            {(m) => (
              <QueryBoundary query={receipts}>
                {(r) => (
                  <Body
                    key={ws}
                    sessions={s.items}
                    projects={projects.data?.items ?? []}
                    memories={m.items}
                    receipts={r.items}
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
