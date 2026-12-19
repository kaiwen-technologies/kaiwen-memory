import type { Memory, Relation } from '@kaiwen-technologies/api-client';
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
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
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
} from '@kaiwen-technologies/ui';
import * as React from 'react';
import { useSearchParams } from 'react-router';
import { MAX_PAGE_LIMIT, isRedactedMemory, type EvidenceRecord } from '../../data';
import { PageHeader, QueryBoundary, useDemo, useProtoQuery } from '../../shell';
import { useLocale } from '../../../state/appearance';

const tk = (t: TFunction, key: string): string => tKey(t, key as ParseKeys);

interface ImpactNode {
  memory_id: string;
  title: string;
  depth: number;
  path: string[];
  current_validity: string;
  already_marked: boolean;
  protected: boolean;
}
interface ValidityChange {
  memory_id: string;
  from: string;
  to: string;
}
interface ImpactReport {
  memory_id: string;
  proposal: string;
  current_revision: number;
  proposed_revision?: number | null;
  truncated: boolean;
  warnings: string[];
  direct_dependents: ImpactNode[];
  transitive_dependents: ImpactNode[];
  proposed_validity_changes: ValidityChange[];
  evidence: EvidenceRecord[];
}

const DEPENDENCY_KINDS = new Set(['depends_on', 'derived_from']);

/** A memory's display name from the VISIBLE list only: never from the analysis answer, which is not masked. */
function nameOf(t: TFunction, byId: Map<string, Memory>, id: string): string | null {
  const m = byId.get(id);
  if (!m) return null;
  return isRedactedMemory(m) ? t('product.impact.dependents.redacted') : m.title;
}

function Incomplete({ report, byId }: { report: ImpactReport; byId: Map<string, Memory> }) {
  const { t } = useTranslation();
  const dependents = [...report.direct_dependents, ...report.transitive_dependents].filter((n) =>
    byId.has(n.memory_id),
  );
  const unverified = report.evidence.filter(
    (e) => e.state === 'asserted' || e.state === 'rejected',
  ).length;
  const lines = [
    t('product.impact.incomplete.scope'),
    t('product.impact.incomplete.visibility'),
    report.truncated ? t('product.impact.incomplete.truncated') : null,
    report.warnings.length > 0
      ? t('product.impact.incomplete.warning', { count: report.warnings.length })
      : null,
    dependents.length === 0 ? t('product.impact.incomplete.noDependents') : null,
    report.evidence.length === 0 ? t('product.impact.incomplete.noEvidence') : null,
    unverified > 0 ? t('product.impact.incomplete.unverified', { count: unverified }) : null,
  ].filter((x): x is string => x !== null);
  return (
    <Alert>
      <AlertTitle>{t('product.impact.incomplete.title')}</AlertTitle>
      <AlertDescription>
        <ul className="list-disc pl-5">
          {lines.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      </AlertDescription>
    </Alert>
  );
}

function Related({
  memoryId,
  relations,
  byId,
}: {
  memoryId: string;
  relations: Relation[];
  byId: Map<string, Memory>;
}) {
  const { t } = useTranslation();
  // a relation to a memory the caller cannot see is not listed (and not counted)
  const rows = relations
    .filter((r) => !r.removed_at && (r.src === memoryId || r.dst === memoryId))
    .map((r) => ({ r, other: r.src === memoryId ? r.dst : r.src, outgoing: r.src === memoryId }))
    .filter((x) => byId.has(x.other));
  return (
    <section aria-labelledby="imp-related-title" className="flex flex-col gap-2">
      <h2 id="imp-related-title" className="text-lg font-semibold">
        {t('product.impact.related.title')}
      </h2>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('product.impact.related.empty')}</p>
      ) : (
        <Table>
          <TableCaption>{t('product.impact.related.caption')}</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead scope="col">{t('product.impact.related.direction')}</TableHead>
              <TableHead scope="col">{t('product.impact.related.relation')}</TableHead>
              <TableHead scope="col">{t('product.impact.related.memory')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map(({ r, other, outgoing }) => (
              <TableRow key={r.id}>
                <TableCell>
                  {outgoing
                    ? t('product.impact.related.outgoing')
                    : t('product.impact.related.incoming')}
                </TableCell>
                <TableCell>{tk(t, `product.shell.enums.relation.${r.kind}`)}</TableCell>
                <TableCell>{nameOf(t, byId, other)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </section>
  );
}

function Dependents({ report, byId }: { report: ImpactReport; byId: Map<string, Memory> }) {
  const { t } = useTranslation();
  const nodes = [...report.direct_dependents, ...report.transitive_dependents].filter((n) =>
    byId.has(n.memory_id),
  );
  const change = new Map(report.proposed_validity_changes.map((c) => [c.memory_id, c.to] as const));
  const yesNo = (v: boolean) =>
    v ? t('product.impact.dependents.yes') : t('product.impact.dependents.no');
  return (
    <section aria-labelledby="imp-dep-title" className="flex flex-col gap-2">
      <h2 id="imp-dep-title" className="text-lg font-semibold">
        {t('product.impact.dependents.title')}
      </h2>
      {nodes.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('product.impact.dependents.empty')}</p>
      ) : (
        <Table>
          <TableCaption>{t('product.impact.dependents.caption')}</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead scope="col">{t('product.impact.dependents.memory')}</TableHead>
              <TableHead scope="col">{t('product.impact.dependents.depth')}</TableHead>
              <TableHead scope="col">{t('product.impact.dependents.path')}</TableHead>
              <TableHead scope="col">{t('product.impact.dependents.validity')}</TableHead>
              <TableHead scope="col">{t('product.impact.dependents.after')}</TableHead>
              <TableHead scope="col">{t('product.impact.dependents.marked')}</TableHead>
              <TableHead scope="col">{t('product.impact.dependents.protected')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {nodes.map((n) => {
              const after = change.get(n.memory_id);
              return (
                <TableRow key={n.memory_id}>
                  <TableCell>{nameOf(t, byId, n.memory_id)}</TableCell>
                  <TableCell>
                    {n.depth === 1
                      ? t('product.impact.dependents.direct')
                      : t('product.impact.dependents.indirect', { depth: n.depth })}
                  </TableCell>
                  <TableCell>
                    {n.path.map((id) => nameOf(t, byId, id) ?? '…').join(' → ')}
                  </TableCell>
                  <TableCell>
                    {tk(t, `product.shell.enums.validity.${n.current_validity}`)}
                  </TableCell>
                  <TableCell>
                    {after ? tk(t, `product.shell.enums.validity.${after}`) : '–'}
                  </TableCell>
                  <TableCell>{yesNo(n.already_marked)}</TableCell>
                  <TableCell>{yesNo(n.protected)}</TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}
    </section>
  );
}

function EvidenceSection({ evidence }: { evidence: EvidenceRecord[] }) {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const [picked, setPicked] = React.useState<string | null>(null);
  const current = evidence.find((e) => e.id === picked);
  return (
    <section aria-labelledby="imp-ev-title" className="flex flex-col gap-2">
      <h2 id="imp-ev-title" className="text-lg font-semibold">
        {t('product.impact.evidence.title')}
      </h2>
      {evidence.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('product.impact.evidence.empty')}</p>
      ) : (
        <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <Table>
            <TableCaption>{t('product.impact.evidence.caption')}</TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead scope="col">{t('product.impact.evidence.kind')}</TableHead>
                <TableHead scope="col">{t('product.impact.evidence.state')}</TableHead>
                <TableHead scope="col">{t('product.impact.evidence.reference')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {evidence.map((e) => (
                <TableRow key={e.id} data-state={e.id === picked ? 'selected' : undefined}>
                  <TableCell>
                    <button
                      type="button"
                      className="text-left font-medium underline underline-offset-4 focus-visible:ring-3 focus-visible:ring-ring/50"
                      aria-pressed={e.id === picked}
                      aria-label={t('product.impact.evidence.select', { id: e.id })}
                      onClick={() => setPicked(e.id)}
                    >
                      {tk(t, `product.shell.enums.evidenceKind.${e.kind}`)}
                    </button>
                    {e.id === picked ? (
                      <Badge variant="secondary" className="ml-2">
                        {t('product.impact.evidence.selected')}
                      </Badge>
                    ) : null}
                  </TableCell>
                  <TableCell>
                    <StatusIndicator
                      status={
                        e.state === 'rejected'
                          ? 'danger'
                          : e.state === 'asserted'
                            ? 'neutral'
                            : 'success'
                      }
                      label={tk(t, `product.shell.enums.evidenceState.${e.state}`)}
                    />
                  </TableCell>
                  <TableCell className="break-words">{e.reference}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <Card>
            <CardHeader>
              <CardTitle>
                <h3>{t('product.impact.evidence.detailTitle')}</h3>
              </CardTitle>
              {!current ? (
                <CardDescription>{t('product.impact.evidence.detailNone')}</CardDescription>
              ) : null}
            </CardHeader>
            {current ? (
              <CardContent>
                <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
                  <dt className="text-muted-foreground">{t('product.impact.evidence.kind')}</dt>
                  <dd>{tk(t, `product.shell.enums.evidenceKind.${current.kind}`)}</dd>
                  <dt className="text-muted-foreground">{t('product.impact.evidence.state')}</dt>
                  <dd>
                    {tk(t, `product.shell.enums.evidenceState.${current.state}`)} (
                    {current.state_at
                      ? t('product.impact.evidence.checked')
                      : t('product.impact.evidence.notChecked')}
                    )
                  </dd>
                  <dt className="text-muted-foreground">
                    {t('product.impact.evidence.reference')}
                  </dt>
                  <dd className="break-words">{current.reference}</dd>
                  <dt className="text-muted-foreground">{t('product.impact.evidence.author')}</dt>
                  <dd>{current.author}</dd>
                  <dt className="text-muted-foreground">{t('product.impact.evidence.created')}</dt>
                  <dd>{formatDateTime(locale, current.created_at)}</dd>
                  <dt className="text-muted-foreground">{t('product.impact.evidence.revision')}</dt>
                  <dd>{current.revision}</dd>
                  <dt className="text-muted-foreground">{t('product.impact.evidence.note')}</dt>
                  <dd>{current.note ?? t('product.impact.evidence.noNote')}</dd>
                  <dt className="text-muted-foreground">{t('product.impact.evidence.digest')}</dt>
                  <dd className="font-mono text-xs break-all">
                    {current.digest_sha256 ?? t('product.impact.evidence.noDigest')}
                  </dd>
                </dl>
              </CardContent>
            ) : null}
          </Card>
        </div>
      )}
    </section>
  );
}

function Analysis({
  memoryId,
  proposal,
  byId,
  relations,
}: {
  memoryId: string;
  proposal: string;
  byId: Map<string, Memory>;
  relations: Relation[];
}) {
  const { t } = useTranslation();
  const demo = useDemo();
  const query = useProtoQuery<ImpactReport>({
    operationId: 'impact',
    path: { workspace_id: demo.workspaceId, memory_id: memoryId },
    body: { proposal },
  });
  return (
    <QueryBoundary query={query}>
      {(report) => {
        const visibleDependents = [
          ...report.direct_dependents,
          ...report.transitive_dependents,
        ].filter((n) => byId.has(n.memory_id));
        const direct = visibleDependents.filter((n) => n.depth === 1).length;
        return (
          <div className="flex flex-col gap-6">
            <p role="status" className="sr-only">
              {t('product.impact.status.ready', {
                title: nameOf(t, byId, memoryId) ?? '',
              })}
            </p>
            <Incomplete report={report} byId={byId} />
            <section aria-labelledby="imp-sum-title" className="flex flex-col gap-2">
              <h2 id="imp-sum-title" className="text-lg font-semibold">
                {t('product.impact.summary.title')}
              </h2>
              <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 text-sm sm:max-w-md">
                <dt className="text-muted-foreground">{t('product.impact.summary.current')}</dt>
                <dd>{report.current_revision}</dd>
                <dt className="text-muted-foreground">{t('product.impact.summary.proposed')}</dt>
                <dd>{report.proposed_revision ?? '–'}</dd>
                <dt className="text-muted-foreground">{t('product.impact.summary.direct')}</dt>
                <dd>{direct}</dd>
                <dt className="text-muted-foreground">{t('product.impact.summary.transitive')}</dt>
                <dd>{visibleDependents.length - direct}</dd>
                <dt className="text-muted-foreground">{t('product.impact.summary.evidence')}</dt>
                <dd>{report.evidence.length}</dd>
              </dl>
              <p className="text-xs text-muted-foreground">
                {t('product.impact.summary.simulated')}
              </p>
            </section>
            <Related memoryId={memoryId} relations={relations} byId={byId} />
            <Dependents report={report} byId={byId} />
            <EvidenceSection key={memoryId} evidence={report.evidence} />
          </div>
        );
      }}
    </QueryBoundary>
  );
}

function ImpactBody({ memories, relations }: { memories: Memory[]; relations: Relation[] }) {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const [proposal, setProposal] = React.useState('update');
  const byId = React.useMemo(() => new Map(memories.map((m) => [m.id, m] as const)), [memories]);
  const candidates = memories.filter((m) => !isRedactedMemory(m) && m.status === 'active');
  const requested = params.get('memory');
  const defaultId = React.useMemo(() => {
    const dependedOn = new Set(
      relations.filter((r) => !r.removed_at && DEPENDENCY_KINDS.has(r.kind)).map((r) => r.dst),
    );
    return (candidates.find((m) => dependedOn.has(m.id)) ?? candidates[0])?.id ?? '';
  }, [relations, candidates]);
  const selected = candidates.some((m) => m.id === requested) ? requested! : defaultId;

  if (candidates.length === 0)
    return <p className="text-sm text-muted-foreground">{t('product.impact.picker.none')}</p>;
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end gap-4">
        <div className="flex min-w-0 flex-col gap-1.5">
          <Label htmlFor="imp-memory">{t('product.impact.picker.label')}</Label>
          <NativeSelect
            id="imp-memory"
            className="max-w-full"
            value={selected}
            onChange={(e) => setParams({ memory: e.target.value }, { replace: true })}
          >
            {candidates.map((m) => (
              <NativeSelectOption key={m.id} value={m.id}>
                {m.title}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="imp-proposal">{t('product.impact.picker.proposal')}</Label>
          <NativeSelect
            id="imp-proposal"
            value={proposal}
            onChange={(e) => setProposal(e.target.value)}
          >
            <NativeSelectOption value="update">
              {t('product.impact.picker.proposalUpdate')}
            </NativeSelectOption>
            <NativeSelectOption value="archive">
              {t('product.impact.picker.proposalArchive')}
            </NativeSelectOption>
          </NativeSelect>
        </div>
      </div>
      <Analysis
        key={`${selected}:${proposal}`}
        memoryId={selected}
        proposal={proposal}
        byId={byId}
        relations={relations}
      />
    </div>
  );
}

export default function Page() {
  const { t } = useTranslation();
  const demo = useDemo();
  const memories = useProtoQuery<{ items: Memory[] }>({
    operationId: 'list_memories',
    path: { workspace_id: demo.workspaceId },
    query: { limit: MAX_PAGE_LIMIT },
  });
  const relations = useProtoQuery<{ items: Relation[] }>({
    operationId: 'list_relations',
    path: { workspace_id: demo.workspaceId },
  });
  return (
    <div className="flex flex-col gap-4" data-screen="impact">
      <PageHeader screen="impact" />
      <Alert>
        <AlertTitle>{t('product.impact.notice.title')}</AlertTitle>
        <AlertDescription>{t('product.impact.notice.body')}</AlertDescription>
      </Alert>
      <QueryBoundary query={memories} isEmpty={(d) => d.items.length === 0}>
        {(m) => (
          <QueryBoundary query={relations}>
            {(r) => <ImpactBody key={demo.workspaceId} memories={m.items} relations={r.items} />}
          </QueryBoundary>
        )}
      </QueryBoundary>
    </div>
  );
}
