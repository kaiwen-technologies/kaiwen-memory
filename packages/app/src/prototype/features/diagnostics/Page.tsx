import type { Health, StorageStatus } from '@kaiwen-technologies/api-client';
import { formatNumber, useTranslation, type Locale } from '@kaiwen-technologies/i18n';
import { EXPECTED_CONTRACT_VERSION } from '@kaiwen-technologies/platform';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
  Alert,
  AlertDescription,
  DisconnectedState,
  Progress,
  StatusIndicator,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  type Status,
} from '@kaiwen-technologies/ui';
import { InfoIcon } from 'lucide-react';
import * as React from 'react';
import { useDaemonConnection } from '../../../state/platform';
import type { CheckStatus, ProtoCheck, ProtoIndexSpace } from '../../data';
import {
  Facts,
  PageHeader,
  QueryBoundary,
  Section,
  Stats,
  useDemo,
  useProtoQuery,
} from '../../shell';

/** Versions written in this repository (static text; see sdks/*, contracts/api-catalogue.json). */
const SDK_VERSIONS = { typescript: '0.1.0-dev.0', python: '0.1.0.dev0', product: '0.1.0' } as const;
const EXPECTED_API_VERSION = 'v1';

const CHECK_TONE: Record<CheckStatus, Status> = {
  ok: 'success',
  warning: 'warning',
  failed: 'danger',
  unknown: 'neutral',
};
const KNOWN_CHECKS = [
  'storage_integrity',
  'storage_wal',
  'storage_backupAge',
  'index_lexical',
  'index_dense',
  'integrations_claudeCode',
  'integrations_codex',
  'privacy_pendingRedactions',
  'runtime_unknownOutcomes',
  'runtime_latency',
] as const;
type CheckKey = (typeof KNOWN_CHECKS)[number];
const VALUE_KIND: Record<CheckKey, 'bytes' | 'days' | 'percent' | 'count' | 'ms' | null> = {
  storage_integrity: null,
  storage_wal: 'bytes',
  storage_backupAge: 'days',
  index_lexical: null,
  index_dense: 'percent',
  integrations_claudeCode: null,
  integrations_codex: null,
  privacy_pendingRedactions: 'count',
  runtime_unknownOutcomes: 'count',
  runtime_latency: 'ms',
};
const checkKey = (id: string): CheckKey | undefined =>
  (KNOWN_CHECKS as readonly string[]).includes(id.replace('.', '_'))
    ? (id.replace('.', '_') as CheckKey)
    : undefined;

interface IndexingStatus {
  enabled: boolean;
  state: string;
  pending: number;
  failed: number;
  stored: number;
}
interface OperationRow {
  operation_id: string;
  state?: string | null;
  tool?: string | null;
}

function DaemonSection({ health, locale }: { health: Health; locale: Locale }) {
  const { t } = useTranslation();
  const status = useProtoQuery<StorageStatus>({ operationId: 'status' });
  return (
    <>
      <Section
        title={t('product.diagnostics.daemon.title')}
        description={t('product.diagnostics.daemon.description')}
      >
        <Facts
          items={[
            {
              term: t('product.diagnostics.daemon.status'),
              value: (
                <StatusIndicator
                  status={health.status === 'ok' ? 'success' : 'danger'}
                  label={
                    health.status === 'ok'
                      ? t('product.diagnostics.daemon.ok')
                      : t('product.diagnostics.daemon.notOk')
                  }
                />
              ),
            },
            { term: t('product.diagnostics.daemon.apiVersion'), value: health.api_version },
            { term: t('product.diagnostics.daemon.build'), value: health.version },
            { term: t('product.diagnostics.daemon.schema'), value: String(health.schema_version) },
          ]}
        />
      </Section>
      <Section
        title={t('product.diagnostics.schema.title')}
        description={t('product.diagnostics.schema.description')}
      >
        <QueryBoundary query={status}>
          {(s) => (
            <Facts
              items={[
                { term: t('product.diagnostics.schema.version'), value: String(s.schema_version) },
                { term: t('product.diagnostics.schema.journal'), value: s.journal_mode },
                { term: t('product.diagnostics.schema.synchronous'), value: s.synchronous },
                {
                  term: t('product.diagnostics.schema.foreignKeys'),
                  value: s.foreign_keys
                    ? t('product.diagnostics.schema.on')
                    : t('product.diagnostics.schema.off'),
                },
                { term: t('product.diagnostics.schema.integrity'), value: s.integrity },
                { term: t('product.diagnostics.schema.normalization'), value: s.normalization },
                {
                  term: t('product.diagnostics.schema.database'),
                  value: formatNumber(locale, s.database_bytes / 1000, {
                    style: 'unit',
                    unit: 'kilobyte',
                    maximumFractionDigits: 0,
                  }),
                },
                {
                  term: t('product.diagnostics.schema.wal'),
                  value: formatNumber(locale, s.wal_bytes / 1000, {
                    style: 'unit',
                    unit: 'kilobyte',
                    maximumFractionDigits: 0,
                  }),
                },
              ]}
            />
          )}
        </QueryBoundary>
      </Section>
    </>
  );
}

function CompatibilitySection({ health }: { health: Health | undefined }) {
  const { t } = useTranslation();
  const reported = health?.api_version;
  return (
    <Section
      title={t('product.diagnostics.compatibility.title')}
      description={t('product.diagnostics.compatibility.description')}
    >
      <Facts
        items={[
          {
            term: t('product.diagnostics.compatibility.expectedContract'),
            value: <code>{EXPECTED_CONTRACT_VERSION}</code>,
            hint: t('product.diagnostics.compatibility.expectedContractHelp'),
          },
          {
            term: t('product.diagnostics.compatibility.expectedApi'),
            value: <code>{EXPECTED_API_VERSION}</code>,
          },
          {
            term: t('product.diagnostics.compatibility.remoteContract'),
            value: t('product.diagnostics.compatibility.remoteContractValue'),
          },
          {
            term: t('product.diagnostics.compatibility.reportedApi'),
            value: reported ?? t('product.diagnostics.compatibility.reportedApiMissing'),
          },
        ]}
      />
      {reported ? (
        <p role="status" className="text-sm text-muted-foreground">
          {reported === EXPECTED_API_VERSION
            ? t('product.diagnostics.compatibility.match')
            : t('product.diagnostics.compatibility.mismatch')}
        </p>
      ) : null}
    </Section>
  );
}

function SdkSection() {
  const { t } = useTranslation();
  return (
    <Section
      title={t('product.diagnostics.sdk.title')}
      description={t('product.diagnostics.sdk.description')}
    >
      <Facts
        items={[
          {
            term: t('product.diagnostics.sdk.typescript'),
            value: <code>{SDK_VERSIONS.typescript}</code>,
          },
          { term: t('product.diagnostics.sdk.python'), value: <code>{SDK_VERSIONS.python}</code> },
          {
            term: t('product.diagnostics.sdk.product'),
            value: <code>{SDK_VERSIONS.product}</code>,
          },
        ]}
      />
      <p className="text-sm text-muted-foreground">{t('product.diagnostics.sdk.note')}</p>
    </Section>
  );
}

function IndexingSection({ locale }: { locale: Locale }) {
  const { t } = useTranslation();
  const indexing = useProtoQuery<IndexingStatus>({ operationId: 'indexing_status' });
  const spaces = useProtoQuery<{ items: ProtoIndexSpace[] }>({
    operationId: 'proto.list_index_spaces',
  });
  const stateLabel = (s: string) =>
    s === 'idle' || s === 'running' || s === 'paused'
      ? t(`product.diagnostics.indexing.stateValue.${s}`)
      : t('product.diagnostics.indexing.stateValue.unknown');
  return (
    <Section
      title={t('product.diagnostics.indexing.title')}
      description={t('product.diagnostics.indexing.description')}
    >
      <QueryBoundary query={indexing}>
        {(i) => (
          <Stats
            items={[
              { label: t('product.diagnostics.indexing.state'), value: stateLabel(i.state) },
              {
                label: t('product.diagnostics.indexing.pending'),
                value: formatNumber(locale, i.pending),
              },
              {
                label: t('product.diagnostics.indexing.failed'),
                value: formatNumber(locale, i.failed),
              },
              {
                label: t('product.diagnostics.indexing.stored'),
                value: formatNumber(locale, i.stored),
              },
            ]}
          />
        )}
      </QueryBoundary>
      <QueryBoundary
        query={spaces}
        isEmpty={(d) => d.items.length === 0}
        empty={<p className="text-sm">{t('product.diagnostics.indexing.empty')}</p>}
      >
        {(d) => (
          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <TableCaption className="sr-only">
                {t('product.diagnostics.indexing.table')}
              </TableCaption>
              <TableHeader>
                <TableRow>
                  {(['space', 'model', 'dimension', 'spaceState', 'progress'] as const).map((c) => (
                    <TableHead key={c} scope="col">
                      {t(`product.diagnostics.indexing.${c}`)}
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {d.items.map((s) => {
                  const pct = s.expected > 0 ? Math.round((s.indexed / s.expected) * 100) : 0;
                  return (
                    <TableRow key={s.id}>
                      <TableCell className="font-medium">{s.id}</TableCell>
                      <TableCell>{s.model}</TableCell>
                      <TableCell>{formatNumber(locale, s.dimension)}</TableCell>
                      <TableCell>
                        <StatusIndicator
                          status={s.state === 'active' ? 'success' : 'info'}
                          label={t(`product.diagnostics.indexing.${s.state}`)}
                        />
                      </TableCell>
                      <TableCell className="min-w-40">
                        <Progress
                          value={pct}
                          aria-label={t('product.diagnostics.indexing.progressLabel', {
                            name: s.id,
                            indexed: formatNumber(locale, s.indexed),
                            expected: formatNumber(locale, s.expected),
                          })}
                        />
                        <span className="text-xs text-muted-foreground">
                          {formatNumber(locale, pct / 100, { style: 'percent' })}
                        </span>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </QueryBoundary>
    </Section>
  );
}

function CheckValue({ check, locale }: { check: ProtoCheck; locale: Locale }) {
  const { t } = useTranslation();
  const key = checkKey(check.id);
  const kind = key ? VALUE_KIND[key] : null;
  if (!kind || check.value === undefined) return null;
  const value =
    kind === 'bytes'
      ? formatNumber(locale, check.value / 1000, {
          style: 'unit',
          unit: 'kilobyte',
          maximumFractionDigits: 0,
        })
      : kind === 'percent'
        ? formatNumber(locale, check.value / 100, { style: 'percent' })
        : formatNumber(locale, check.value);
  return <>{t(`product.diagnostics.checks.values.${kind}`, { value })}</>;
}

function ChecksSection({ locale }: { locale: Locale }) {
  const { t } = useTranslation();
  const checks = useProtoQuery<{ items: ProtoCheck[] }>({ operationId: 'proto.list_checks' });
  return (
    <Section
      title={t('product.diagnostics.checks.title')}
      description={t('product.diagnostics.checks.description')}
    >
      <QueryBoundary query={checks} isEmpty={(d) => d.items.length === 0}>
        {(d) => (
          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <TableCaption className="sr-only">
                {t('product.diagnostics.checks.table')}
              </TableCaption>
              <TableHeader>
                <TableRow>
                  {(['area', 'check', 'status', 'detail'] as const).map((c) => (
                    <TableHead key={c} scope="col">
                      {t(`product.diagnostics.checks.${c}`)}
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {d.items.map((c) => {
                  const key = checkKey(c.id);
                  return (
                    <TableRow key={c.id}>
                      <TableCell>{t(`product.diagnostics.checks.areas.${c.area}`)}</TableCell>
                      <TableCell className="font-medium">
                        {key
                          ? t(`product.diagnostics.checks.names.${key}`)
                          : t('product.diagnostics.checks.unknownCheck')}
                        <span className="block text-xs font-normal text-muted-foreground">
                          <code>{c.id}</code>
                        </span>
                      </TableCell>
                      <TableCell>
                        <StatusIndicator
                          status={CHECK_TONE[c.status]}
                          label={t(`product.shell.enums.check.${c.status}`)}
                        />
                      </TableCell>
                      <TableCell className="whitespace-normal">
                        {key ? t(`product.diagnostics.checks.descriptions.${key}`) : null}
                        <span className="block text-xs text-muted-foreground">
                          <CheckValue check={c} locale={locale} />
                        </span>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </QueryBoundary>
    </Section>
  );
}

function ErrorsSection({
  failedReads,
  withOperations,
}: {
  failedReads: { name: string; code: string }[];
  withOperations: boolean;
}) {
  const { t } = useTranslation();
  const connection = useDaemonConnection();
  const { workspaceId } = useDemo();
  const operations = useProtoQuery<{ items: OperationRow[] }>(
    { operationId: 'proto.list_operations', path: { workspace_id: workspaceId } },
    { enabled: withOperations },
  );
  const connectionText =
    connection.state === 'unavailable'
      ? t('product.diagnostics.errors.connectionDown', {
          reason: t(`product.diagnostics.errors.reasons.${connection.reason}`),
        })
      : connection.state === 'connecting'
        ? t('product.diagnostics.errors.connectionConnecting')
        : t('product.diagnostics.errors.connectionOk');
  return (
    <Section
      title={t('product.diagnostics.errors.title')}
      description={t('product.diagnostics.errors.description')}
    >
      <Facts
        items={[
          { term: t('product.diagnostics.errors.connection'), value: connectionText },
          {
            term: t('product.diagnostics.errors.reads'),
            value:
              failedReads.length === 0 ? (
                t('product.diagnostics.errors.noReads')
              ) : (
                <ul>
                  {failedReads.map((r) => (
                    <li key={r.name}>
                      {t('product.diagnostics.errors.read', { name: r.name, code: r.code })}
                    </li>
                  ))}
                </ul>
              ),
          },
        ]}
      />
      {withOperations ? (
        <h3 className="text-sm font-medium">{t('product.diagnostics.errors.operations')}</h3>
      ) : null}
      {withOperations ? (
        <QueryBoundary query={operations}>
          {(d) => {
            const open = d.items.filter((o) => o.state !== 'confirmed');
            return open.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {t('product.diagnostics.errors.noOperations')}
              </p>
            ) : (
              <div className="overflow-x-auto rounded-lg border">
                <Table>
                  <TableCaption className="sr-only">
                    {t('product.diagnostics.errors.operationsTable')}
                  </TableCaption>
                  <TableHeader>
                    <TableRow>
                      {(['operation', 'tool', 'state'] as const).map((c) => (
                        <TableHead key={c} scope="col">
                          {t(`product.diagnostics.errors.${c}`)}
                        </TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {open.map((o) => (
                      <TableRow key={o.operation_id}>
                        <TableCell className="font-medium">{o.operation_id}</TableCell>
                        <TableCell>{o.tool ?? ''}</TableCell>
                        <TableCell>
                          {o.state === 'dispatched' || o.state === 'unknown'
                            ? t(`product.shell.enums.operationState.${o.state}`)
                            : (o.state ?? '')}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            );
          }}
        </QueryBoundary>
      ) : null}
    </Section>
  );
}

function TroubleshootingSection() {
  const { t } = useTranslation();
  return (
    <Section
      title={t('product.diagnostics.troubleshooting.title')}
      description={t('product.diagnostics.troubleshooting.description')}
    >
      <Accordion>
        {(['daemon', 'contract', 'unknown', 'conflict', 'forbidden', 'index'] as const).map((k) => (
          <AccordionItem key={k} value={k}>
            <AccordionTrigger>
              {t(`product.diagnostics.troubleshooting.${k}Title`)}
            </AccordionTrigger>
            <AccordionContent>{t(`product.diagnostics.troubleshooting.${k}Body`)}</AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>
    </Section>
  );
}

export default function Page() {
  const { t, i18n } = useTranslation();
  const locale: Locale = i18n.language === 'tr' ? 'tr' : 'en';
  const health = useProtoQuery<Health>({ operationId: 'health' });
  const down = health.isError && health.error.code === 'DAEMON_UNAVAILABLE';
  const failedReads = health.isError && !down ? [{ name: 'health', code: health.error.code }] : [];
  return (
    <div className="flex flex-col gap-4" data-screen="diagnostics">
      <PageHeader screen="diagnostics" />
      <Alert>
        <InfoIcon aria-hidden="true" />
        <AlertDescription>{t('product.diagnostics.demoNote')}</AlertDescription>
      </Alert>
      <div className="grid items-start gap-x-8 gap-y-5 xl:grid-cols-2 xl:[&>section:nth-child(-n+2)]:border-t-0 xl:[&>section:nth-child(-n+2)]:pt-0">
        {down ? (
          <div className="col-span-full">
            <DisconnectedState
              title={t('product.diagnostics.unavailable.title')}
              description={t('product.diagnostics.unavailable.body')}
              retryLabel={t('product.shell.states.retry')}
              onRetry={() => void health.refetch()}
            />
          </div>
        ) : (
          <QueryBoundary query={health}>
            {(h) => <DaemonSection health={h} locale={locale} />}
          </QueryBoundary>
        )}
        <CompatibilitySection health={health.data} />
        <SdkSection />
      </div>
      {health.isSuccess ? (
        <>
          <IndexingSection locale={locale} />
          <ChecksSection locale={locale} />
        </>
      ) : null}
      {health.isPending ? null : (
        <ErrorsSection failedReads={failedReads} withOperations={health.isSuccess} />
      )}
      <TroubleshootingSection />
    </div>
  );
}
