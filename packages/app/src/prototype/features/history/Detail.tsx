import type { Commit, CommitDiff, EvidenceList } from '@kaiwen-technologies/api-client';
import { useTranslation } from '@kaiwen-technologies/i18n';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@kaiwen-technologies/ui';
import { EyeOffIcon, Undo2Icon } from 'lucide-react';
import * as React from 'react';
import { Link } from 'react-router';
import { QueryBoundary, useDemo, useProtoQuery, useRedactionText } from '../../shell';
import { RevisionBadge, TimeText, useEnumLabel, useTimeFormat } from '../memories/parts';
import { useActorName } from './actors';
import { FieldDiffTable, LineDiff, type DiffLine, type FieldChange } from './diff';

type MemoryDiff = CommitDiff['memories'][number];

/** The change of one commit: who, when, why, which memories, and what each looked like before and after. */
export function CommitDetail({ commitId }: { commitId: string }) {
  const demo = useDemo();
  const path = { workspace_id: demo.workspaceId, commit_ref: commitId };
  const shown = useProtoQuery<Commit>({ operationId: 'show_commit', path });
  const diff = useProtoQuery<CommitDiff>({ operationId: 'diff_commit', path });
  return (
    <QueryBoundary query={shown}>
      {(commit) => (
        <QueryBoundary query={diff}>
          {(d) => <Loaded commit={commit} diffs={d.memories} />}
        </QueryBoundary>
      )}
    </QueryBoundary>
  );
}

function Loaded({ commit, diffs }: { commit: Commit; diffs: MemoryDiff[] }) {
  const redact = useRedactionText();
  const { t } = useTranslation();
  const actor = useActorName();
  const time = useTimeFormat();
  const [revertOpen, setRevertOpen] = React.useState(false);
  const c = commit.commit;
  // the diff of a redacted memory is withheld by the daemon: a change without a diff is shown as redacted
  const diffOf = (memoryId: string) => diffs.find((d) => d.memory_id === memoryId);
  return (
    <article className="flex flex-col gap-5" data-testid="commit-detail">
      <header className="flex flex-col gap-2">
        <h3 className="text-lg leading-snug font-semibold wrap-break-word">{redact(c.message)}</h3>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
          <dt className="text-muted-foreground">{t('product.history.detail.commit')}</dt>
          <dd className="font-mono text-xs wrap-break-word">{c.commit_id}</dd>
          <dt className="text-muted-foreground">{t('product.history.detail.actor')}</dt>
          <dd>{actor(c.author)}</dd>
          <dt className="text-muted-foreground">{t('product.history.detail.time')}</dt>
          <dd>
            <TimeText value={c.created_at} />{' '}
            <span className="text-muted-foreground">({time.absolute(c.created_at)})</span>
          </dd>
          <dt className="text-muted-foreground">{t('product.history.detail.reason')}</dt>
          <dd className="wrap-break-word">{redact(c.message)}</dd>
          {c.parent_commit_id ? (
            <>
              <dt className="text-muted-foreground">{t('product.history.detail.parent')}</dt>
              <dd>
                <Link
                  to={`/app/history/${c.parent_commit_id}`}
                  className="font-mono text-xs underline underline-offset-4"
                >
                  {c.parent_commit_id}
                </Link>
              </dd>
            </>
          ) : null}
        </dl>
        <div>
          <Button variant="outline" size="sm" onClick={() => setRevertOpen(true)}>
            <Undo2Icon aria-hidden="true" />
            {t('product.history.revert.open')}
          </Button>
        </div>
      </header>

      <section className="flex flex-col gap-3" aria-labelledby="commit-affected-heading">
        <h4 id="commit-affected-heading" className="text-sm font-semibold">
          {t('product.history.detail.affected')}
        </h4>
        <ul className="flex flex-col gap-4">
          {commit.changes.map((ch) => (
            <ChangeItem
              key={`${ch.memory_id}-${ch.after_revision}`}
              change={ch}
              diff={diffOf(ch.memory_id)}
              commitId={c.commit_id}
            />
          ))}
        </ul>
      </section>

      <RevertPreview
        open={revertOpen}
        onOpenChange={setRevertOpen}
        commit={commit}
        diffOf={diffOf}
      />
    </article>
  );
}

const asFields = (diff: MemoryDiff): FieldChange[] =>
  diff.diff.fields.map((f) => ({ field: f.field, before: f.before, after: f.after }));
const asLines = (diff: MemoryDiff): DiffLine[] =>
  (diff.diff.content_lines ?? []).map((l) => ({
    op: l.op === 'add' || l.op === 'remove' ? l.op : 'equal',
    text: l.text,
  }));

function ChangeItem({
  change,
  diff,
  commitId,
}: {
  change: Commit['changes'][number];
  diff: MemoryDiff | undefined;
  commitId: string;
}) {
  const { t } = useTranslation();
  const label = useEnumLabel();
  const redacted = diff === undefined;
  return (
    <li className="flex flex-col gap-2 rounded-md border p-3" data-testid="commit-change">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="secondary">{label('op', change.op)}</Badge>
        {redacted ? (
          <span className="font-medium">{t('product.history.redacted.title')}</span>
        ) : (
          <Link
            to={`/app/memories/${change.memory_id}`}
            className="font-medium underline-offset-4 hover:underline"
          >
            {change.title}
          </Link>
        )}
        <span className="font-mono text-xs text-muted-foreground">{change.memory_id}</span>
      </div>
      <p className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
        {change.before_revision ? (
          <>
            <RevisionBadge revision={change.before_revision} />
            <span aria-hidden="true">→</span>
            <span className="sr-only">{t('product.history.detail.to')}</span>
          </>
        ) : null}
        <RevisionBadge revision={change.after_revision} />
      </p>
      {redacted ? (
        <Alert data-testid="commit-redacted">
          <EyeOffIcon aria-hidden="true" />
          <AlertTitle>{t('product.history.redacted.title')}</AlertTitle>
          <AlertDescription>{t('product.history.redacted.body')}</AlertDescription>
        </Alert>
      ) : (
        <>
          {diff.diff.fields.length > 0 ? (
            <FieldDiffTable
              fields={asFields(diff)}
              caption={t('product.history.diff.caption', { title: change.title })}
            />
          ) : (
            <p className="text-sm text-muted-foreground">{t('product.history.diff.noFields')}</p>
          )}
          {asLines(diff).some((l) => l.op !== 'equal') ? (
            <LineDiff lines={asLines(diff)} label={t('product.history.diff.lines')} />
          ) : null}
          <ChangeEvidence memoryId={change.memory_id} commitId={commitId} />
        </>
      )}
    </li>
  );
}

/** Evidence recorded by this commit for the memory. Reads only; never rendered for a redacted memory. */
function ChangeEvidence({ memoryId, commitId }: { memoryId: string; commitId: string }) {
  const { t } = useTranslation();
  const label = useEnumLabel();
  const demo = useDemo();
  const query = useProtoQuery<EvidenceList>({
    operationId: 'list_evidence',
    path: { workspace_id: demo.workspaceId, memory_id: memoryId },
  });
  const items = query.data?.items.filter((e) => e.commit_id === commitId) ?? [];
  if (items.length === 0) return null;
  return (
    <section className="flex flex-col gap-1.5">
      <h5 className="text-xs font-semibold text-muted-foreground">
        {t('product.history.detail.evidence')}
      </h5>
      <ul className="flex flex-col gap-1.5">
        {items.map((e) => (
          <li key={e.id} className="flex flex-wrap items-center gap-1.5 text-sm">
            <Badge variant="outline">{label('evidenceKind', e.kind)}</Badge>
            <Badge variant="secondary">{label('evidenceState', e.state)}</Badge>
            <span className="font-mono text-xs wrap-break-word">{e.reference}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Revert is a SIMULATED PREVIEW: it shows what going back would restore. It writes nothing; the API has no revert. */
function RevertPreview({
  open,
  onOpenChange,
  commit,
  diffOf,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  commit: Commit;
  diffOf: (memoryId: string) => MemoryDiff | undefined;
}) {
  const { t } = useTranslation();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        closeLabel={t('product.history.revert.close')}
        className="max-h-[85vh] overflow-y-auto sm:max-w-2xl"
      >
        <DialogHeader>
          <DialogTitle>{t('product.history.revert.title')}</DialogTitle>
          <DialogDescription>
            {t('product.history.revert.body', { commit: commit.commit.commit_id })}
          </DialogDescription>
        </DialogHeader>
        <Alert>
          <AlertTitle>{t('product.history.revert.simulatedTitle')}</AlertTitle>
          <AlertDescription>{t('product.history.revert.simulatedBody')}</AlertDescription>
        </Alert>
        <ul className="flex flex-col gap-4">
          {commit.changes.map((ch) => {
            const diff = diffOf(ch.memory_id);
            if (!diff)
              return (
                <li key={ch.memory_id} className="text-sm">
                  <span className="font-medium">{t('product.history.redacted.title')}</span>:{' '}
                  {t('product.history.revert.redacted')}
                </li>
              );
            // going back swaps what the commit changed: the current text is the "before", the earlier text the "after"
            const reversed: FieldChange[] = asFields(diff).map((f) => ({
              field: f.field,
              before: f.after,
              after: f.before,
            }));
            const lines: DiffLine[] = asLines(diff).map((l) => ({
              op: l.op === 'add' ? 'remove' : l.op === 'remove' ? 'add' : 'equal',
              text: l.text,
            }));
            return (
              <li key={ch.memory_id} className="flex flex-col gap-2">
                <p className="text-sm font-medium">{ch.title}</p>
                {ch.op === 'create' ? (
                  <p className="text-sm text-muted-foreground">
                    {t('product.history.revert.create')}
                  </p>
                ) : reversed.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    {t('product.history.diff.noFields')}
                  </p>
                ) : (
                  <FieldDiffTable
                    fields={reversed}
                    caption={t('product.history.revert.caption', { title: ch.title })}
                  />
                )}
                {ch.op !== 'create' && lines.some((l) => l.op !== 'equal') ? (
                  <LineDiff lines={lines} label={t('product.history.revert.lines')} />
                ) : null}
              </li>
            );
          })}
        </ul>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t('product.history.revert.close')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
