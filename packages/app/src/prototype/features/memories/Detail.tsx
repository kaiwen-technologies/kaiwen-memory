import type {
  EvidenceList,
  Memory,
  MemoryHistory,
  RelationList,
} from '@kaiwen-technologies/api-client';
import { useTranslation } from '@kaiwen-technologies/i18n';
import { Badge, buttonVariants, StatusIndicator } from '@kaiwen-technologies/ui';
import { HistoryIcon, PencilIcon } from 'lucide-react';
import * as React from 'react';
import { Link } from 'react-router';
import { useDemo } from '../../shell/DemoContext';
import { Facts, QueryBoundary, useProtoQuery } from '../../shell';
import {
  EvidenceIndicator,
  KindBadge,
  PlainText,
  RevisionBadge,
  TimeText,
  ValidityBadge,
  useEnumLabel,
} from './parts';

/** The detail of one memory: content, metadata, evidence, relations and revision information. Reads only. */
export function MemoryDetail({ memoryId, search }: { memoryId: string; search: string }) {
  const demo = useDemo();
  const query = useProtoQuery<Memory>({
    operationId: 'get_memory',
    path: { workspace_id: demo.workspaceId, memory_id: memoryId },
  });
  return (
    <QueryBoundary query={query}>
      {(memory) => <Loaded memory={memory} search={search} />}
    </QueryBoundary>
  );
}

/** Short values: more of them share a row than in a full-width panel. */
const FACTS = 'grid-cols-[repeat(auto-fill,minmax(min(100%,9rem),1fr))]';

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3 border-t pt-5">
      <h4 className="text-sm font-semibold">{title}</h4>
      {children}
    </section>
  );
}

function Loaded({ memory, search }: { memory: Memory; search: string }) {
  const { t } = useTranslation();
  const label = useEnumLabel();
  return (
    <article className="flex flex-col gap-5" data-testid="memory-detail">
      <header className="flex flex-col gap-3">
        <h3 className="text-xl leading-snug font-semibold wrap-break-word">{memory.title}</h3>
        <div className="flex flex-wrap items-center gap-1.5">
          <KindBadge kind={memory.kind} />
          <ValidityBadge validity={memory.validity} />
          <RevisionBadge revision={memory.revision} />
          {memory.pinned ? (
            <Badge variant="outline">{t('product.shell.common.pinned')}</Badge>
          ) : null}
          {memory.status === 'archived' ? (
            <Badge variant="secondary">{t('product.shell.enums.status.archived')}</Badge>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            to={`/app/memories/${memory.id}/edit`}
            className={buttonVariants({ variant: 'outline', size: 'sm' })}
          >
            <PencilIcon aria-hidden="true" />
            {t('product.memories.detail.edit')}
          </Link>
          <Link
            to={{ pathname: '/app/history', search: `?memory=${encodeURIComponent(memory.id)}` }}
            className={buttonVariants({ variant: 'outline', size: 'sm' })}
            state={{ from: search }}
          >
            <HistoryIcon aria-hidden="true" />
            {t('product.memories.detail.history')}
          </Link>
        </div>
      </header>

      <Section title={t('product.memories.detail.content')}>
        <PlainText className="rounded-md border bg-muted/30 p-4">{memory.content}</PlainText>
      </Section>

      <Section title={t('product.memories.detail.metadata')}>
        <Facts
          className={FACTS}
          items={[
            {
              term: t('product.memories.detail.id'),
              value: <span className="font-mono text-xs wrap-break-word">{memory.id}</span>,
            },
            { term: t('product.memories.detail.status'), value: label('status', memory.status) },
            {
              term: t('product.memories.detail.verification'),
              value: label('verification', memory.verification),
            },
            { term: t('product.memories.detail.importance'), value: memory.importance },
            {
              term: t('product.memories.detail.project'),
              value: (
                <span className="font-mono text-xs">
                  {memory.project_id ?? t('product.memories.detail.none')}
                </span>
              ),
            },
            {
              term: t('product.memories.detail.validFrom'),
              value: memory.valid_from ? (
                <TimeText value={memory.valid_from} />
              ) : (
                t('product.memories.detail.none')
              ),
            },
            {
              term: t('product.memories.detail.validTo'),
              value: memory.valid_to ? (
                <TimeText value={memory.valid_to} />
              ) : (
                t('product.memories.detail.none')
              ),
            },
          ]}
        />
        {memory.validity_marks && memory.validity_marks.length > 0 ? (
          <ul
            className="flex flex-col gap-1 text-sm"
            aria-label={t('product.memories.detail.marks')}
          >
            {memory.validity_marks.map((m) => (
              <li key={m.id}>
                <StatusIndicator status="warning" label={label('validity', memory.validity)} />{' '}
                <span className="text-muted-foreground">{m.reason}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </Section>

      <Section title={t('product.memories.detail.evidence')}>
        <p className="text-sm">
          <EvidenceIndicator memory={memory} />
        </p>
        <EvidenceBlock memoryId={memory.id} />
      </Section>

      <Section title={t('product.memories.detail.relations')}>
        <RelationsBlock memoryId={memory.id} />
      </Section>

      <Section title={t('product.memories.detail.revision')}>
        <Facts
          className={FACTS}
          items={[
            { term: t('product.memories.detail.current'), value: memory.revision },
            {
              term: t('product.memories.detail.author'),
              value: (
                <>
                  {label('authorKind', memory.revision_author_kind)}{' '}
                  <span className="font-mono text-xs">{memory.author}</span>
                </>
              ),
            },
            {
              term: t('product.memories.detail.updated'),
              value: <TimeText value={memory.updated_at} />,
            },
            {
              term: t('product.memories.detail.commit'),
              value: (
                <Link
                  to={`/app/history/${memory.commit_id}`}
                  className="font-mono text-xs underline underline-offset-4"
                >
                  {memory.commit_id}
                </Link>
              ),
            },
          ]}
        />
        <RevisionsBlock memoryId={memory.id} />
      </Section>
    </article>
  );
}

export function EvidenceBlock({ memoryId }: { memoryId: string }) {
  const { t } = useTranslation();
  const label = useEnumLabel();
  const demo = useDemo();
  const query = useProtoQuery<EvidenceList>({
    operationId: 'list_evidence',
    path: { workspace_id: demo.workspaceId, memory_id: memoryId },
  });
  return (
    <QueryBoundary
      query={query}
      loadingRows={1}
      isEmpty={(d) => d.items.length === 0}
      empty={<p className="text-sm text-muted-foreground">{t('product.memories.evidence.none')}</p>}
    >
      {(data) => (
        <ul
          className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,13rem),1fr))] gap-3"
          aria-label={t('product.memories.detail.evidence')}
        >
          {data.items.map((e) => (
            <li key={e.id} className="rounded-md border p-3 text-sm">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge variant="outline">{label('evidenceKind', e.kind)}</Badge>
                <Badge variant="secondary">{label('evidenceState', e.state)}</Badge>
              </div>
              <p className="mt-1 font-mono text-xs wrap-break-word">{e.reference}</p>
              {e.note ? <p className="mt-1 text-muted-foreground">{e.note}</p> : null}
            </li>
          ))}
        </ul>
      )}
    </QueryBoundary>
  );
}

export function RelationsBlock({ memoryId }: { memoryId: string }) {
  const { t } = useTranslation();
  const label = useEnumLabel();
  const demo = useDemo();
  const query = useProtoQuery<RelationList>({
    operationId: 'list_relations',
    path: { workspace_id: demo.workspaceId },
    query: { memory_id: memoryId },
  });
  return (
    <QueryBoundary
      query={query}
      loadingRows={1}
      isEmpty={(d) => d.items.length === 0}
      empty={
        <p className="text-sm text-muted-foreground">{t('product.memories.relations.none')}</p>
      }
    >
      {(data) => (
        <ul className="flex flex-col gap-2.5" aria-label={t('product.memories.detail.relations')}>
          {data.items.map((r) => {
            const outgoing = r.src === memoryId;
            const other = outgoing ? r.dst : r.src;
            return (
              <li key={r.id} className="flex flex-wrap items-center gap-1.5 text-sm">
                <Badge variant="outline">{label('relation', r.kind)}</Badge>
                <span className="text-muted-foreground">
                  {outgoing
                    ? t('product.memories.relations.outgoing')
                    : t('product.memories.relations.incoming')}
                </span>
                <Link
                  to={`/app/memories/${other}`}
                  className="font-mono text-xs underline underline-offset-4"
                >
                  {other}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </QueryBoundary>
  );
}

const SHOWN_REVISIONS = 5;

function RevisionsBlock({ memoryId }: { memoryId: string }) {
  const { t } = useTranslation();
  const label = useEnumLabel();
  const demo = useDemo();
  const query = useProtoQuery<MemoryHistory>({
    operationId: 'memory_history',
    path: { workspace_id: demo.workspaceId, memory_id: memoryId },
  });
  return (
    <QueryBoundary query={query} loadingRows={1} isEmpty={(d) => d.items.length === 0}>
      {(data) => (
        <ol className="flex flex-col gap-2.5" aria-label={t('product.memories.detail.revisions')}>
          {data.items.slice(0, SHOWN_REVISIONS).map((r) => (
            <li key={r.revision} className="flex flex-wrap items-center gap-1.5 text-sm">
              <RevisionBadge revision={r.revision} />
              <span>{label('op', r.op)}</span>
              <Link
                to={`/app/history/${r.commit.commit_id}`}
                className="text-muted-foreground underline underline-offset-4"
              >
                <TimeText value={r.commit.created_at} />
              </Link>
            </li>
          ))}
          {data.items.length > SHOWN_REVISIONS ? (
            <li className="text-xs text-muted-foreground">
              {t('product.memories.detail.moreRevisions', {
                count: data.items.length - SHOWN_REVISIONS,
              })}
            </li>
          ) : null}
        </ol>
      )}
    </QueryBoundary>
  );
}
