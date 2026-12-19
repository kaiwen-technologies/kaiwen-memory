import type { OperationStatus } from '@kaiwen-technologies/api-client';
import {
  formatDateTime,
  tKey,
  useTranslation,
  type ParseKeys,
  type TFunction,
} from '@kaiwen-technologies/i18n';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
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
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  toast,
  type Status,
} from '@kaiwen-technologies/ui';
import * as React from 'react';
import {
  PageHeader,
  QueryBoundary,
  asApiError,
  useDemo,
  useIdempotencyKey,
  useProtoMutation,
  useProtoQuery,
} from '../../shell';
import { useLocale } from '../../../state/appearance';

const tk = (t: TFunction, key: string): string => tKey(t, key as ParseKeys);

type Op = OperationStatus & { workspaceId: string };

const TONE: Record<string, Status> = {
  confirmed: 'success',
  dispatched: 'info',
  unknown: 'warning',
};

function OpState({ state }: { state: string }) {
  const { t } = useTranslation();
  return (
    <StatusIndicator
      status={TONE[state] ?? 'neutral'}
      label={tk(t, `product.shell.enums.operationState.${state}`)}
    />
  );
}

function resultLabel(t: TFunction, o: Op): string {
  if (o.state === 'dispatched') return t('product.operations.list.pending');
  if (o.result === 'committed') return t('product.operations.list.committed');
  if (o.result === 'not_committed') return t('product.operations.list.notCommitted');
  return t('product.operations.list.never');
}

function Explanation({ op }: { op: Op }) {
  const { t } = useTranslation();
  if (op.state === 'unknown')
    return (
      <Alert>
        <AlertTitle>{t('product.operations.explain.unknown.title')}</AlertTitle>
        <AlertDescription>
          <div className="flex flex-col gap-3">
            <p>{t('product.operations.explain.unknown.why')}</p>
            <div>
              <h3 className="font-medium">{t('product.operations.explain.unknown.safeTitle')}</h3>
              <ul className="list-disc pl-5">
                <li>{t('product.operations.explain.unknown.safe1')}</li>
                <li>{t('product.operations.explain.unknown.safe2')}</li>
              </ul>
            </div>
            <div>
              <h3 className="font-medium">{t('product.operations.explain.unknown.unsafeTitle')}</h3>
              <ul className="list-disc pl-5">
                <li>{t('product.operations.explain.unknown.unsafe1')}</li>
                <li>{t('product.operations.explain.unknown.unsafe2')}</li>
              </ul>
            </div>
            <p>{t('product.operations.explain.unknown.key')}</p>
          </div>
        </AlertDescription>
      </Alert>
    );
  const kind = op.state === 'dispatched' ? 'dispatched' : 'confirmed';
  return (
    <Alert>
      <AlertTitle>{tk(t, `product.operations.explain.${kind}.title`)}</AlertTitle>
      <AlertDescription>{tk(t, `product.operations.explain.${kind}.body`)}</AlertDescription>
    </Alert>
  );
}

function CheckStatus({ op }: { op: Op }) {
  const { t } = useTranslation();
  const key = useIdempotencyKey();
  const [announce, setAnnounce] = React.useState('');
  const mutation = useProtoMutation<OperationStatus, void>({
    name: 'check_operation',
    buildCall: () => ({
      operationId: 'proto.reconcile_operation',
      path: { workspace_id: op.workspaceId, operation_id: op.operation_id },
      idempotencyKey: key.current(),
    }),
    onSuccess: () => {
      key.renew();
      toast.add({ title: t('product.operations.check.done') });
      setAnnounce(t('product.operations.check.resolved'));
    },
  });
  const err = asApiError(mutation.error);
  const errorText = !err
    ? null
    : err.code === 'TIMEOUT'
      ? t('product.operations.check.errorTimeout')
      : err.code === 'FORBIDDEN'
        ? t('product.operations.check.errorForbidden')
        : err.code === 'OPERATION_ALREADY_COMMITTED'
          ? t('product.operations.check.errorConflict')
          : t('product.operations.check.errorOther', { code: err.code });
  return (
    <div className="flex flex-col gap-2">
      <div>
        <Button type="button" disabled={mutation.isPending} onClick={() => mutation.mutate()}>
          {mutation.isPending
            ? t('product.operations.check.running')
            : t('product.operations.check.action')}
        </Button>
      </div>
      {errorText ? (
        <Alert variant="destructive">
          <AlertDescription>{errorText}</AlertDescription>
        </Alert>
      ) : null}
      <p role="status" className="text-sm">
        {announce}
      </p>
    </div>
  );
}

function Detail({ op }: { op: Op }) {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const yesNo = (v: boolean) =>
    v ? t('product.operations.detail.yes') : t('product.operations.detail.no');
  const changed = op.generation && op.current_generation && op.generation !== op.current_generation;
  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle>
          <h2>{t('product.operations.detail.title', { id: op.operation_id })}</h2>
        </CardTitle>
        <CardDescription>
          <OpState state={op.state ?? 'unknown'} />
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {op.redacted ? (
          <Alert>
            <AlertTitle>{t('product.operations.detail.redactedTitle')}</AlertTitle>
            <AlertDescription>{t('product.operations.detail.redactedBody')}</AlertDescription>
          </Alert>
        ) : (
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            <dt className="text-muted-foreground">{t('product.operations.detail.tool')}</dt>
            <dd>{op.tool ?? '–'}</dd>
            <dt className="text-muted-foreground">{t('product.operations.detail.session')}</dt>
            <dd>{op.session_id ?? '–'}</dd>
            <dt className="text-muted-foreground">{t('product.operations.detail.generation')}</dt>
            <dd>{op.generation ?? '–'}</dd>
            <dt className="text-muted-foreground">
              {t('product.operations.detail.currentGeneration')}
            </dt>
            <dd>{op.current_generation ?? '–'}</dd>
            <dt className="text-muted-foreground">{t('product.operations.detail.recorded')}</dt>
            <dd>{yesNo(op.recorded)}</dd>
            <dt className="text-muted-foreground">{t('product.operations.detail.resultRef')}</dt>
            <dd className="break-all">{op.result_ref ?? '–'}</dd>
            <dt className="text-muted-foreground">{t('product.operations.list.when')}</dt>
            <dd>
              {op.committed_at
                ? formatDateTime(locale, op.committed_at)
                : t('product.operations.list.never')}
            </dd>
          </dl>
        )}
        {changed ? (
          <p className="text-sm">{t('product.operations.detail.generationChanged')}</p>
        ) : null}
        <Explanation op={op} />
        {op.state === 'unknown' ? <CheckStatus key={op.operation_id} op={op} /> : null}
      </CardContent>
    </Card>
  );
}

function Guidance() {
  const { t } = useTranslation();
  return (
    <section aria-labelledby="ops-guide-title" className="flex flex-col gap-2">
      <h2 id="ops-guide-title" className="text-lg font-semibold">
        {t('product.operations.guidance.title')}
      </h2>
      <ol className="list-decimal pl-5 text-sm">
        <li>{t('product.operations.guidance.step1')}</li>
        <li>{t('product.operations.guidance.step2')}</li>
        <li>{t('product.operations.guidance.step3')}</li>
        <li>{t('product.operations.guidance.step4')}</li>
        <li>{t('product.operations.guidance.step5')}</li>
      </ol>
    </section>
  );
}

function ErrorGuide() {
  const { t } = useTranslation();
  const items = ['conflict', 'auth', 'timeout', 'stale'] as const;
  return (
    <section aria-labelledby="ops-err-title" className="flex flex-col gap-2">
      <h2 id="ops-err-title" className="text-lg font-semibold">
        {t('product.operations.errors.title')}
      </h2>
      <Accordion>
        {items.map((k) => (
          <AccordionItem key={k} value={k}>
            <AccordionTrigger>{tk(t, `product.operations.errors.${k}Title`)}</AccordionTrigger>
            <AccordionContent>{tk(t, `product.operations.errors.${k}Body`)}</AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>
    </section>
  );
}

function Body({ ops }: { ops: Op[] }) {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const [picked, setPicked] = React.useState<string | null>(null);
  // the unknown outcome is the one that needs attention: it is selected first
  const current =
    ops.find((o) => o.operation_id === picked) ?? ops.find((o) => o.state === 'unknown') ?? ops[0]!;
  return (
    <div className="flex flex-col gap-6">
      <div className="grid min-w-0 gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <section aria-labelledby="ops-list-title" className="min-w-0">
          <h2 id="ops-list-title" className="mb-2 text-lg font-semibold">
            {t('product.operations.list.title')}
          </h2>
          <Table>
            <TableCaption>{t('product.operations.list.caption')}</TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead scope="col">{t('product.operations.list.id')}</TableHead>
                <TableHead scope="col">{t('product.operations.list.tool')}</TableHead>
                <TableHead scope="col">{t('product.operations.list.state')}</TableHead>
                <TableHead scope="col">{t('product.operations.list.result')}</TableHead>
                <TableHead scope="col">{t('product.operations.list.when')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {ops.map((o) => (
                <TableRow
                  key={o.operation_id}
                  data-state={o.operation_id === current.operation_id ? 'selected' : undefined}
                >
                  <TableCell>
                    <button
                      type="button"
                      className="font-medium underline underline-offset-4 focus-visible:ring-3 focus-visible:ring-ring/50"
                      aria-pressed={o.operation_id === current.operation_id}
                      aria-label={t('product.operations.list.select', { id: o.operation_id })}
                      onClick={() => setPicked(o.operation_id)}
                    >
                      {o.operation_id}
                    </button>
                    {o.operation_id === current.operation_id ? (
                      <Badge variant="secondary" className="ml-2">
                        {t('product.operations.list.selected')}
                      </Badge>
                    ) : null}
                  </TableCell>
                  <TableCell>
                    {o.redacted ? t('product.operations.list.redactedTool') : (o.tool ?? '–')}
                  </TableCell>
                  <TableCell>
                    <OpState state={o.state ?? 'unknown'} />
                  </TableCell>
                  <TableCell>{resultLabel(t, o)}</TableCell>
                  <TableCell>
                    {o.committed_at ? formatDateTime(locale, o.committed_at) : '–'}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </section>
        <Detail key={current.operation_id} op={current} />
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Guidance />
        <ErrorGuide />
      </div>
    </div>
  );
}

export default function Page() {
  const { t } = useTranslation();
  const demo = useDemo();
  const query = useProtoQuery<{ items: Op[] }>({
    operationId: 'proto.list_operations',
    path: { workspace_id: demo.workspaceId },
  });
  return (
    <div className="flex flex-col gap-4" data-screen="operations">
      <PageHeader screen="operations" />
      <Alert>
        <AlertTitle>{t('product.operations.notice.title')}</AlertTitle>
        <AlertDescription>{t('product.operations.notice.body')}</AlertDescription>
      </Alert>
      <QueryBoundary
        query={query}
        isEmpty={(d) => d.items.length === 0}
        empty={
          <p className="text-sm text-muted-foreground">{t('product.operations.list.empty')}</p>
        }
      >
        {(d) => <Body key={demo.workspaceId} ops={d.items} />}
      </QueryBoundary>
    </div>
  );
}
