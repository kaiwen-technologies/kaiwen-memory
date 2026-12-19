import {
  formatDateTime,
  formatNumber,
  formatRelativeTime,
  useTranslation,
  type Locale,
} from '@kaiwen-technologies/i18n';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Button,
  CodeBlock,
  CodeBlockActions,
  CodeBlockContent,
  CodeBlockCopyButton,
  CodeBlockHeader,
  CodeBlockLine,
  CodeBlockTitle,
  StatusIndicator,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  toast,
  useHighlightedCode,
} from '@kaiwen-technologies/ui';
import { ShieldAlertIcon } from 'lucide-react';
import * as React from 'react';
import { DEMO_NOW, type ProtoBackup } from '../../data';
import {
  PageHeader,
  QueryBoundary,
  asApiError,
  useIdempotencyKey,
  useProtoMutation,
  useProtoQuery,
} from '../../shell';
import { Section } from './parts';

/** Documented command-line usage (text only; placeholders for paths). Never executed by this screen. */
const COMMANDS = {
  create: 'kaiwen-memory backup <file>',
  list: 'kaiwen-memory backups list',
  restore: 'kaiwen-memory restore <file> --to <new-dir> --dir <vault-in-use>',
} as const;

function Command({ title, code }: { title: string; code: string }) {
  const { t } = useTranslation();
  const lines = useHighlightedCode(code, 'bash');
  return (
    <CodeBlock>
      <CodeBlockHeader>
        <CodeBlockTitle>{title}</CodeBlockTitle>
        <CodeBlockActions>
          <CodeBlockCopyButton
            value={code}
            label={t('product.backup.commands.copy')}
            copiedLabel={t('product.backup.commands.copied')}
          />
        </CodeBlockActions>
      </CodeBlockHeader>
      <CodeBlockContent>
        {lines.map((line, i) => (
          <CodeBlockLine key={i}>{line}</CodeBlockLine>
        ))}
      </CodeBlockContent>
    </CodeBlock>
  );
}

function Term({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1 text-sm">
      <h3 className="font-medium">{title}</h3>
      <p className="text-muted-foreground">{children}</p>
    </div>
  );
}

function Verification({ b }: { b: ProtoBackup }) {
  const { t } = useTranslation();
  return b.verified === true ? (
    <StatusIndicator status="success" label={t('product.backup.history.verifiedYes')} />
  ) : b.verified === false ? (
    <StatusIndicator status="danger" label={t('product.backup.history.verifiedNo')} />
  ) : (
    <StatusIndicator status="neutral" label={t('product.backup.history.verifiedUnknown')} />
  );
}

function StatusSection({ items, locale }: { items: ProtoBackup[]; locale: Locale }) {
  const { t } = useTranslation();
  const sorted = [...items].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  const latest = sorted[0];
  const verified = items.filter((b) => b.verified === true).length;
  return (
    <div className="grid gap-3">
      <dl className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <dt className="font-medium">{t('product.backup.status.latest')}</dt>
          <dd className="text-muted-foreground">
            {latest
              ? t('product.backup.status.latestValue', {
                  when: formatRelativeTime(locale, latest.createdAt, DEMO_NOW),
                  date: formatDateTime(locale, latest.createdAt),
                })
              : t('product.backup.status.none')}
          </dd>
        </div>
        <div>
          <dt className="font-medium">{t('product.backup.status.count')}</dt>
          <dd className="text-muted-foreground">{formatNumber(locale, items.length)}</dd>
        </div>
        <div>
          <dt className="font-medium">{t('product.backup.status.verified')}</dt>
          <dd className="text-muted-foreground">{formatNumber(locale, verified)}</dd>
        </div>
        <div>
          <dt className="font-medium">{t('product.backup.status.unverified')}</dt>
          <dd className="text-muted-foreground">{formatNumber(locale, items.length - verified)}</dd>
        </div>
      </dl>
      {latest ? (
        <div>
          <p role="status" className="text-muted-foreground">
            {latest.verified === true
              ? t('product.backup.status.latestVerified')
              : latest.verified === false
                ? t('product.backup.status.latestFailed')
                : t('product.backup.status.latestUnverified')}
          </p>
        </div>
      ) : null}
    </div>
  );
}

function HistoryTable({ items, locale }: { items: ProtoBackup[]; locale: Locale }) {
  const { t } = useTranslation();
  const idem = useIdempotencyKey();
  const verify = useProtoMutation<ProtoBackup, string>({
    name: 'verify-backup',
    buildCall: (id) => ({
      operationId: 'proto.verify_backup',
      path: { backup_id: id },
      idempotencyKey: idem.current(),
    }),
    onSuccess: (data) => {
      idem.renew();
      toast.add({
        title: t('product.backup.history.verifiedToast', { id: data.id }),
      });
    },
  });
  const columns = [
    'id',
    'created',
    'kind',
    'size',
    'memories',
    'commits',
    'schema',
    'verified',
    'action',
  ] as const;
  return (
    <div className="grid gap-3">
      <p className="text-sm text-muted-foreground">{t('product.backup.history.simulatedNote')}</p>
      <div className="overflow-x-auto rounded-lg border">
        <Table>
          <TableCaption className="sr-only">{t('product.backup.history.table')}</TableCaption>
          <TableHeader>
            <TableRow>
              {columns.map((c) => (
                <TableHead key={c} scope="col">
                  {t(`product.backup.history.${c}`)}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((b) => {
              const busy = verify.isPending && verify.variables === b.id;
              return (
                <TableRow key={b.id}>
                  <TableCell className="font-medium">{b.id}</TableCell>
                  <TableCell>{formatDateTime(locale, b.createdAt)}</TableCell>
                  <TableCell>{t(`product.backup.history.${b.kind}`)}</TableCell>
                  <TableCell>
                    {formatNumber(locale, b.bytes / 1000, {
                      style: 'unit',
                      unit: 'kilobyte',
                      maximumFractionDigits: 0,
                    })}
                  </TableCell>
                  <TableCell>{formatNumber(locale, b.memories)}</TableCell>
                  <TableCell>{formatNumber(locale, b.commits)}</TableCell>
                  <TableCell>{b.schemaVersion}</TableCell>
                  <TableCell>
                    <Verification b={b} />
                  </TableCell>
                  <TableCell>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={verify.isPending}
                      aria-label={t('product.backup.history.verifyFor', {
                        id: b.id,
                      })}
                      onClick={() =>
                        verify.mutate(b.id, {
                          onError: (error) =>
                            toast.add({
                              title: t('product.backup.history.verifyFailed', {
                                id: b.id,
                              }),
                              description: t('product.backup.history.verifyFailedBody', {
                                code: asApiError(error)?.code ?? 'UNKNOWN',
                              }),
                            }),
                        })
                      }
                    >
                      {busy
                        ? t('product.backup.history.verifying')
                        : t('product.backup.history.verify')}
                    </Button>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

export default function Page() {
  const { t, i18n } = useTranslation();
  const locale: Locale = i18n.language === 'tr' ? 'tr' : 'en';
  const backups = useProtoQuery<{ items: ProtoBackup[] }>({
    operationId: 'proto.list_backups',
  });
  return (
    <div className="flex flex-col gap-4" data-screen="backup">
      <PageHeader screen="backup" />
      <Alert>
        <ShieldAlertIcon aria-hidden="true" />
        <AlertTitle>{t('product.backup.boundary.title')}</AlertTitle>
        <AlertDescription>{t('product.backup.boundary.body')}</AlertDescription>
      </Alert>
      <QueryBoundary
        query={backups}
        isEmpty={(d) => d.items.length === 0}
        empty={
          <Alert>
            <AlertTitle>{t('product.backup.status.none')}</AlertTitle>
            <AlertDescription>{t('product.backup.status.noneBody')}</AlertDescription>
          </Alert>
        }
      >
        {(data) => (
          <>
            <Section
              title={t('product.backup.status.title')}
              description={t('product.backup.status.description')}
            >
              <StatusSection items={data.items} locale={locale} />
            </Section>
            <Section
              title={t('product.backup.history.title')}
              description={t('product.backup.history.description')}
            >
              <HistoryTable items={data.items} locale={locale} />
            </Section>
          </>
        )}
      </QueryBoundary>
      <div className="grid gap-4 lg:grid-cols-2">
        <Section
          title={t('product.backup.export.title')}
          description={t('product.backup.export.description')}
        >
          <Term title={t('product.backup.export.contains')}>
            {t('product.backup.export.containsBody')}
          </Term>
          <Term title={t('product.backup.export.sensitive')}>
            {t('product.backup.export.sensitiveBody')}
          </Term>
          <Term title={t('product.backup.export.notIncluded')}>
            {t('product.backup.export.notIncludedBody')}
          </Term>
        </Section>
        <Section
          title={t('product.backup.restore.title')}
          description={t('product.backup.restore.description')}
        >
          <Term title={t('product.backup.restore.ownership')}>
            {t('product.backup.restore.ownershipBody')}
          </Term>
          <Term title={t('product.backup.restore.safety')}>
            {t('product.backup.restore.safetyBody')}
          </Term>
          <Term title={t('product.backup.restore.recovery')}>
            {t('product.backup.restore.recoveryBody')}
          </Term>
          <p className="text-sm text-muted-foreground">{t('product.backup.restore.redactions')}</p>
        </Section>
      </div>
      <Section
        title={t('product.backup.commands.title')}
        description={t('product.backup.commands.description')}
      >
        <Command title={t('product.backup.commands.create')} code={COMMANDS.create} />
        <Command title={t('product.backup.commands.list')} code={COMMANDS.list} />
        <Command title={t('product.backup.commands.restore')} code={COMMANDS.restore} />
      </Section>
    </div>
  );
}
