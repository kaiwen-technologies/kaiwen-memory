import type { Memory, MemoryWriteResult, Project } from '@kaiwen-technologies/api-client';
import { useTranslation } from '@kaiwen-technologies/i18n';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  buttonVariants,
  ConfirmationDialog,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FormField,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
  toast,
  cn,
} from '@kaiwen-technologies/ui';
import { CircleCheckIcon, TriangleAlertIcon } from 'lucide-react';
import * as React from 'react';
import { Link } from 'react-router';
import {
  asApiError,
  QueryBoundary,
  useDemo,
  useIdempotencyKey,
  useKeepInput,
  useKeptInput,
  useProtoMutation,
  useProtoQuery,
  useUnsavedChangesGuard,
  type ProtoCall,
  PANEL,
} from '../../shell';
import { FieldDiffTable, LineDiff, lineDiff } from '../history/diff';
import { EvidenceBlock, RelationsBlock } from '../memories/Detail';
import { RevisionBadge, ValidityBadge, useEnumLabel } from '../memories/parts';
import { ConflictPanel } from './Conflict';
import { MarkdownPreview } from './MarkdownPreview';
import {
  MAX_CONTENT,
  MAX_TITLE,
  changedFields,
  draftOf,
  fieldChanges,
  isSemantic,
  validate,
  type Draft,
  type Reload,
} from './model';

const KINDS = [
  'decision',
  'preference',
  'observation',
  'proposal',
  'verified_result',
  'note',
  'reference',
] as const;
const NO_PROJECT = '__none';
/** The record id of the input for a memory that does not exist yet. */
const NEW_RECORD = '__new';

interface EditorInput {
  readonly draft: Draft;
  readonly reason: string;
  readonly projectId: string | null;
  /** What the draft started from: a newer record leads to the conflict screen, as without hiding. */
  readonly base: Memory | null;
  /** Of a save whose answer never reached this form: the same request again must not write twice. */
  readonly key: string | undefined;
  /** A save without a known result: sent again as it was, at once when it was still under way. */
  readonly unanswered: { readonly request: SaveVars; readonly underWay: boolean } | undefined;
}

interface SaveVars {
  mode: 'create' | 'update';
  memoryId?: string;
  expectedRevision?: number;
  draft: Draft;
  projectId: string | null;
  patchFields: readonly string[];
  reason: string;
  key: string;
}

interface Saved {
  commitId: string | null;
  memoryId: string;
  replayed: boolean;
  created: boolean;
}

/**
 * Whether an error says that the creation was not done. A lost answer, a lost connection or a failure of the service
 * says nothing. Neither does a refusal of a repeated request that is about the caller or the moment.
 */
function wasNotDone(error: ReturnType<typeof asApiError>, repeated: boolean): boolean {
  if (!error || error.code === 'TIMEOUT' || error.status < 400 || error.status >= 500) return false;
  return !(repeated && [401, 403, 408, 429].includes(error.status));
}

type Failure = { code: string; field?: string; currentRevision?: number };

export interface MemoryFormProps {
  /** The memory being edited; null for a new one. */
  memory: Memory | null;
  /** Reads the memory again (used to learn the current revision after a conflict). */
  reload?: Reload;
}

/** The editor: draft, safe preview, review of the changes, save with the expected revision, conflict resolution. */
export function MemoryForm({ memory, reload }: MemoryFormProps) {
  const { t } = useTranslation();
  const demo = useDemo();
  const { kept } = useKeptInput<EditorInput>(memory?.id ?? NEW_RECORD);
  const idem = useIdempotencyKey(kept?.key);
  const enumLabel = useEnumLabel();

  // what the draft started from (the server's memory at that revision); it moves only when a save or a resolution says so
  const [base, setBase] = React.useState<Memory | null>(kept ? kept.base : memory);
  const baseDraft = React.useMemo(() => draftOf(base), [base]);
  const [draft, setDraft] = React.useState<Draft>(kept?.draft ?? baseDraft);
  const [reason, setReason] = React.useState(kept?.reason ?? '');
  const [projectId, setProjectId] = React.useState<string | null>(
    kept ? kept.projectId : demo.projectId,
  );
  const [errors, setErrors] = React.useState<ReturnType<typeof validate>>({});
  const [reviewOpen, setReviewOpen] = React.useState(kept?.unanswered?.underWay === true);
  const [failure, setFailure] = React.useState<Failure | null>(null);
  const [saved, setSaved] = React.useState<Saved | null>(null);
  // After a save the review dialog closes and its opener is replaced; focus the confirmation so keyboard and screen
  // reader users land on the result (with its links) instead of at the top of the page.
  const savedRef = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (saved) savedRef.current?.focus();
  }, [saved]);
  const [conflict, setConflict] = React.useState<{ base: Memory; current: Memory | null } | null>(
    null,
  );
  const [archiveOpen, setArchiveOpen] = React.useState(false);
  const [announce, setAnnounce] = React.useState('');

  const creating = base === null;
  const archived = base?.status === 'archived';
  const changed = changedFields(baseDraft, draft);
  const dirty = creating
    ? changed.length > 0 || draft.title !== '' || draft.content !== ''
    : changed.length > 0;
  useUnsavedChangesGuard(dirty);

  const semantic = !creating && isSemantic(changed);
  const reasonRequired = semantic;

  const edit = (patch: Partial<Draft>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setSaved(null);
    setFailure(null);
    setErrors({});
    idem.renew(); // another request: another Idempotency-Key
  };

  const projects = useProtoQuery<{ items: Project[] }>(
    { operationId: 'list_projects', path: { workspace_id: demo.workspaceId } },
    { enabled: creating },
  );

  const save = useProtoMutation<MemoryWriteResult, SaveVars>({
    name: 'save_memory',
    buildCall: (v): ProtoCall =>
      v.mode === 'create'
        ? {
            operationId: 'create_memory',
            path: { workspace_id: demo.workspaceId },
            idempotencyKey: v.key,
            body: {
              title: v.draft.title.trim(),
              content: v.draft.content,
              kind: v.draft.kind,
              importance: Number(v.draft.importance),
              pinned: v.draft.pinned,
              ...(v.projectId ? { project_id: v.projectId } : {}),
              ...(v.reason.trim() ? { message: v.reason.trim() } : {}),
            },
          }
        : {
            operationId: 'update_memory',
            path: { workspace_id: demo.workspaceId, memory_id: v.memoryId ?? '' },
            idempotencyKey: v.key,
            body: {
              expected_revision: v.expectedRevision,
              ...(v.patchFields.includes('title') ? { title: v.draft.title.trim() } : {}),
              ...(v.patchFields.includes('content') ? { content: v.draft.content } : {}),
              ...(v.patchFields.includes('kind') ? { kind: v.draft.kind } : {}),
              ...(v.patchFields.includes('importance')
                ? { importance: Number(v.draft.importance) }
                : {}),
              ...(v.patchFields.includes('pinned') ? { pinned: v.draft.pinned } : {}),
              ...(v.reason.trim() ? { message: v.reason.trim() } : {}),
            },
          },
  });

  const archive = useProtoMutation<
    MemoryWriteResult,
    { id: string; revision: number; key: string }
  >({
    name: 'archive_memory',
    buildCall: (v) => ({
      operationId: 'archive_memory',
      path: { workspace_id: demo.workspaceId, memory_id: v.id },
      idempotencyKey: v.key,
      body: { expected_revision: v.revision },
    }),
  });

  /** What was typed after the request was made stays, as an unsaved change of the new version. */
  const rebase = (next: Memory, request?: SaveVars) => {
    setBase(next);
    setDraft((d) => (request && changedFields(request.draft, d).length > 0 ? d : draftOf(next)));
    setReason((r) => (request && r !== request.reason ? r : ''));
  };

  const commitToast = (commitId: string | null, replayed: boolean) =>
    toast.add({
      title: commitId
        ? t('product.editor.toast.savedTitle')
        : t('product.editor.toast.noChangeTitle'),
      description: commitId
        ? t(replayed ? 'product.editor.toast.replayedBody' : 'product.editor.toast.savedBody', {
            commit: commitId,
          })
        : t('product.editor.toast.noChangeBody'),
      type: 'success',
    });

  const onReview = (e: React.FormEvent) => {
    e.preventDefault();
    const found = validate(draft, reason, reasonRequired);
    setErrors(found);
    if (Object.keys(found).length > 0) {
      setAnnounce(t('product.editor.validation.summary', { count: Object.keys(found).length }));
      return;
    }
    setAnnounce('');
    setReviewOpen(true);
  };

  // A creation without a clear answer may have been done. Its request goes first, unchanged, even when the text was
  // edited since: a new request would make a second memory. (A repeated update cannot: its revision is then an old one.)
  const confirmSave = () =>
    send(
      unanswered.current?.request ?? {
        mode: creating ? 'create' : 'update',
        ...(base ? { memoryId: base.id, expectedRevision: base.revision } : {}),
        draft,
        projectId,
        patchFields: changed,
        reason,
        key: idem.current(),
      },
    );

  // not `save.isPending`: that is known only after the next render
  const unanswered = React.useRef<EditorInput['unanswered']>(kept?.unanswered);
  // the same for the screen: this request is sent again as it was, so the project is fixed and a later text waits
  const [openCreation, setOpenCreation] = React.useState<SaveVars | undefined>(
    kept?.unanswered?.request.mode === 'create' ? kept.unanswered.request : undefined,
  );
  const editedSince =
    openCreation !== undefined &&
    (changedFields(openCreation.draft, draft).length > 0 || openCreation.reason !== reason);
  const send = (request: SaveVars) => {
    const repeated = unanswered.current !== undefined;
    setOpenCreation(request.mode === 'create' ? request : undefined);
    unanswered.current = { request, underWay: true };
    save.mutate(request, {
      onSuccess: (data) => {
        unanswered.current = undefined;
        setOpenCreation(undefined);
        setReviewOpen(false);
        setFailure(null);
        setConflict(null);
        setSaved({
          commitId: data.commit?.commit_id ?? null,
          memoryId: data.memory.id,
          replayed: data.replayed,
          created: creating,
        });
        commitToast(data.commit?.commit_id ?? null, data.replayed);
        rebase(data.memory, request);
        idem.renew();
      },
      onError: (error) => {
        setReviewOpen(false);
        const api = asApiError(error);
        const code = api?.code ?? 'INTERNAL';
        const open = request.mode === 'create' && !wasNotDone(api, repeated);
        unanswered.current = open ? { request, underWay: false } : undefined;
        if (!open) setOpenCreation(undefined);
        if (code === 'CONFLICT' && base) {
          setConflict({ base, current: null });
          void (reload?.() ?? Promise.resolve(undefined)).then((current) =>
            setConflict((c) => (c ? { ...c, current: current ?? null } : c)),
          );
          return;
        }
        setFailure({
          code,
          ...(api?.field ? { field: api.field } : {}),
          ...(api?.currentRevision !== undefined ? { currentRevision: api.currentRevision } : {}),
        });
      },
    });
  };

  // under the address of the screen: that is what looks for it, also after a new memory got its id
  useKeepInput<EditorInput>(memory?.id ?? NEW_RECORD, () =>
    // also when the text is back at its start: the request may have changed the record
    dirty || unanswered.current
      ? {
          draft,
          reason,
          projectId,
          base,
          key: idem.peek(),
          unanswered: unanswered.current,
        }
      : null,
  );
  // the same request with the same key: the service answers with the first result, or does it now
  const finishSave = React.useEffectEvent(() => {
    if (kept?.unanswered?.underWay) send(kept.unanswered.request);
  });
  React.useEffect(() => finishSave(), []);

  const confirmArchive = () => {
    if (!base) return;
    archive.mutate(
      { id: base.id, revision: base.revision, key: idem.current() },
      {
        onSuccess: (data) => {
          setFailure(null);
          setSaved({
            commitId: data.commit?.commit_id ?? null,
            memoryId: data.memory.id,
            replayed: data.replayed,
            created: false,
          });
          commitToast(data.commit?.commit_id ?? null, data.replayed);
          rebase(data.memory);
          idem.renew();
        },
        onError: (error) => {
          const api = asApiError(error);
          setFailure({
            code: api?.code ?? 'INTERNAL',
            ...(api?.currentRevision !== undefined ? { currentRevision: api.currentRevision } : {}),
          });
        },
      },
    );
  };

  const backTo = base ? `/app/memories/${base.id}` : '/app/memories';
  const lines = React.useMemo(
    () => (changed.includes('content') ? lineDiff(baseDraft.content, draft.content) : []),
    [changed, baseDraft.content, draft.content],
  );
  const changes = fieldChanges(baseDraft, draft);

  const failureText = (f: Failure): string => {
    switch (f.code) {
      case 'TIMEOUT':
        return t('product.editor.failure.timeout');
      case 'FORBIDDEN':
        return t('product.editor.failure.forbidden');
      case 'DAEMON_UNAVAILABLE':
        return t('product.editor.failure.disconnected');
      case 'MEMORY_REDACTED':
        return t('product.editor.failure.redacted');
      case 'NOT_FOUND':
        return t('product.editor.failure.notFound');
      case 'CONFLICT':
        return t('product.editor.failure.archiveConflict', { current: f.currentRevision ?? 0 });
      case 'INVALID_ARGUMENT':
        return t('product.editor.failure.invalid');
      default:
        return t('product.editor.failure.generic');
    }
  };

  const errorText = (key: keyof typeof ERRORS | undefined) => (key ? t(ERRORS[key]) : undefined);

  return (
    <form
      noValidate
      onSubmit={onReview}
      aria-label={creating ? t('product.editor.formNew') : t('product.editor.formEdit')}
      className="flex flex-col gap-4"
      data-testid="editor-form"
    >
      <div className="flex flex-wrap items-center gap-2">
        <p role="status" className="text-sm" data-testid="editor-dirty">
          {dirty ? (
            <Badge variant="secondary">{t('product.editor.unsaved')}</Badge>
          ) : (
            <span className="text-muted-foreground">{t('product.editor.clean')}</span>
          )}
        </p>
        {base ? (
          <RevisionBadge revision={base.revision} />
        ) : (
          <Badge variant="outline">{t('product.editor.newBadge')}</Badge>
        )}
        <span className="text-xs text-muted-foreground">{t('product.editor.simulated')}</span>
      </div>
      <p role="status" className="sr-only">
        {announce}
      </p>

      {archived ? (
        <Alert>
          <TriangleAlertIcon aria-hidden="true" />
          <AlertTitle>{t('product.editor.archived.title')}</AlertTitle>
          <AlertDescription>{t('product.editor.archived.body')}</AlertDescription>
        </Alert>
      ) : null}

      {saved ? (
        <Alert
          data-testid="editor-saved"
          role="status"
          ref={savedRef}
          tabIndex={-1}
          className="outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <CircleCheckIcon aria-hidden="true" />
          <AlertTitle>
            {saved.commitId
              ? t('product.editor.saved.title')
              : t('product.editor.toast.noChangeTitle')}
          </AlertTitle>
          <AlertDescription>
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
              {saved.commitId ? (
                <span>{t('product.editor.saved.commit', { commit: saved.commitId })}</span>
              ) : null}
              <Link to={`/app/memories/${saved.memoryId}`} className="underline underline-offset-4">
                {t('product.editor.saved.open')}
              </Link>
              {saved.commitId ? (
                <Link
                  to={`/app/history/${saved.commitId}`}
                  className="underline underline-offset-4"
                >
                  {t('product.editor.saved.viewCommit')}
                </Link>
              ) : null}
            </span>
          </AlertDescription>
        </Alert>
      ) : null}

      {failure ? (
        <Alert variant="destructive" data-testid="editor-failure">
          <TriangleAlertIcon aria-hidden="true" />
          <AlertTitle>{t('product.editor.failure.title')}</AlertTitle>
          <AlertDescription>
            {failureText(failure)} <span className="font-mono text-xs">{failure.code}</span>
          </AlertDescription>
        </Alert>
      ) : null}

      {conflict ? (
        conflict.current ? (
          <ConflictPanel
            base={conflict.base}
            current={conflict.current}
            mine={draft}
            onApply={(resolved, current) => {
              setBase(current);
              setDraft(resolved);
              setConflict(null);
              setFailure(null);
              idem.renew();
              setAnnounce(t('product.editor.conflict.applied', { revision: current.revision }));
            }}
            onDiscardMine={(current) => {
              rebase(current);
              setConflict(null);
              idem.renew();
              setAnnounce(t('product.editor.conflict.discarded', { revision: current.revision }));
            }}
            onClose={() => setConflict(null)}
          />
        ) : (
          <p role="status" className="text-sm text-muted-foreground">
            {t('product.editor.conflict.loading')}
          </p>
        )
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
        <div className={cn(PANEL, 'flex min-w-0 flex-col gap-5')}>
          <FormField
            label={t('product.editor.fields.title')}
            required
            requiredLabel={t('product.editor.required')}
            description={t('product.editor.fields.titleHelp', { max: MAX_TITLE })}
            error={errorText(errors.title)}
          >
            {(control) => (
              <Input
                {...control}
                value={draft.title}
                disabled={archived}
                autoComplete="off"
                onChange={(e) => edit({ title: e.currentTarget.value })}
              />
            )}
          </FormField>

          <Tabs defaultValue="write" className="relative flex-1">
            <TabsList className="sm:absolute sm:top-0 sm:right-0">
              <TabsTrigger value="write">{t('product.editor.tabs.write')}</TabsTrigger>
              <TabsTrigger value="preview">{t('product.editor.tabs.preview')}</TabsTrigger>
            </TabsList>
            <TabsContent value="write" className="flex flex-col">
              <FormField
                className="flex-1 sm:[&>[data-slot=field-label]]:min-h-9"
                label={t('product.editor.fields.content')}
                description={t('product.editor.fields.contentHelp', {
                  count: draft.content.length,
                  max: MAX_CONTENT,
                })}
                error={errorText(errors.content)}
              >
                {(control) => (
                  <Textarea
                    {...control}
                    value={draft.content}
                    disabled={archived}
                    rows={14}
                    spellCheck
                    className="min-h-60 flex-1 font-mono text-sm lg:min-h-72"
                    onChange={(e) => edit({ content: e.currentTarget.value })}
                  />
                )}
              </FormField>
            </TabsContent>
            <TabsContent value="preview" className="flex flex-col gap-3">
              <p aria-hidden="true" className="flex items-center text-sm font-medium sm:min-h-9">
                {t('product.editor.fields.content')}
              </p>
              <div
                aria-label={t('product.editor.preview.label')}
                role="region"
                className="flex min-h-60 flex-1 flex-col gap-2 rounded-lg border p-4"
              >
                <p className="text-xs text-muted-foreground">{t('product.editor.preview.note')}</p>
                {draft.content.trim() === '' ? (
                  <p className="text-sm text-muted-foreground">
                    {t('product.editor.preview.empty')}
                  </p>
                ) : (
                  <MarkdownPreview source={draft.content} />
                )}
              </div>
            </TabsContent>
          </Tabs>
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          <aside
            className={cn(PANEL, 'flex min-w-0 flex-1 flex-col gap-4')}
            aria-label={t('product.editor.metadata.label')}
          >
            <h2 className="text-base font-semibold">{t('product.editor.metadata.heading')}</h2>
            <FormField label={t('product.editor.fields.kind')}>
              {(control) => (
                <Select
                  items={KINDS.map((k) => ({ value: k, label: enumLabel('kind', k) }))}
                  value={draft.kind}
                  disabled={archived}
                  onValueChange={(v) => {
                    if (typeof v === 'string') edit({ kind: v });
                  }}
                >
                  <SelectTrigger id={control.id} className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent alignItemWithTrigger={false}>
                    {KINDS.map((k) => (
                      <SelectItem key={k} value={k}>
                        {enumLabel('kind', k)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </FormField>
            <FormField
              label={t('product.editor.fields.importance')}
              description={t('product.editor.fields.importanceHelp')}
              error={errorText(errors.importance)}
            >
              {(control) => (
                <Input
                  {...control}
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={100}
                  value={draft.importance}
                  disabled={archived}
                  onChange={(e) => edit({ importance: e.currentTarget.value })}
                />
              )}
            </FormField>
            <div className="flex items-center gap-2">
              <Switch
                id="editor-pinned"
                checked={draft.pinned}
                disabled={archived}
                onCheckedChange={(on) => edit({ pinned: on })}
              />
              <label htmlFor="editor-pinned" className="text-sm">
                {t('product.editor.fields.pinned')}
              </label>
            </div>
            {creating ? (
              <FormField label={t('product.editor.fields.project')}>
                {(control) => (
                  <QueryBoundary query={projects} loadingRows={1}>
                    {(data) => {
                      const items = [
                        { value: NO_PROJECT, label: t('product.editor.fields.noProject') },
                        ...data.items.map((p) => ({ value: p.id, label: p.name })),
                      ];
                      return (
                        <Select
                          items={items}
                          value={projectId ?? NO_PROJECT}
                          disabled={openCreation !== undefined}
                          onValueChange={(v) => {
                            if (typeof v !== 'string') return;
                            setProjectId(v === NO_PROJECT ? null : v);
                            idem.renew(); // another request body: another Idempotency-Key
                          }}
                        >
                          <SelectTrigger id={control.id} className="w-full">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent alignItemWithTrigger={false}>
                            {items.map((i) => (
                              <SelectItem key={i.value} value={i.value}>
                                {i.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      );
                    }}
                  </QueryBoundary>
                )}
              </FormField>
            ) : null}
            {base ? (
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-sm">
                <dt className="text-muted-foreground">{t('product.editor.metadata.status')}</dt>
                <dd>{enumLabel('status', base.status)}</dd>
                <dt className="text-muted-foreground">{t('product.editor.metadata.validity')}</dt>
                <dd>
                  <ValidityBadge validity={base.validity} />
                </dd>
                <dt className="text-muted-foreground">{t('product.editor.metadata.revision')}</dt>
                <dd>{base.revision}</dd>
                <dt className="text-muted-foreground">{t('product.editor.metadata.commit')}</dt>
                <dd className="font-mono text-xs wrap-break-word">{base.commit_id}</dd>
              </dl>
            ) : null}
            <p className="text-xs text-muted-foreground">{t('product.editor.metadata.tagsNote')}</p>
          </aside>
          <div className={cn(PANEL, 'flex flex-col gap-4')}>
            <FormField
              label={t('product.editor.fields.reason')}
              required={reasonRequired}
              requiredLabel={t('product.editor.required')}
              description={
                reasonRequired
                  ? t('product.editor.fields.reasonRequired')
                  : t('product.editor.fields.reasonOptional')
              }
              error={errorText(errors.reason)}
            >
              {(control) => (
                <Input
                  {...control}
                  value={reason}
                  disabled={archived}
                  autoComplete="off"
                  onChange={(e) => {
                    setReason(e.currentTarget.value);
                    setErrors({});
                    idem.renew();
                  }}
                />
              )}
            </FormField>
            <div className="flex flex-col gap-2">
              <Button
                type="submit"
                disabled={archived || save.isPending || (!creating && changed.length === 0)}
              >
                {t('product.editor.actions.review')}
              </Button>
              <Link to={backTo} className={buttonVariants({ variant: 'outline' })}>
                {t('product.editor.actions.cancel')}
              </Link>
              {base && !archived ? (
                <Button
                  type="button"
                  variant="destructive"
                  disabled={dirty || archive.isPending}
                  aria-describedby={dirty ? 'editor-archive-hint' : undefined}
                  onClick={() => setArchiveOpen(true)}
                >
                  {t('product.editor.actions.archive')}
                </Button>
              ) : null}
              {dirty && base && !archived ? (
                <span id="editor-archive-hint" className="text-xs text-muted-foreground">
                  {t('product.editor.archiveHint')}
                </span>
              ) : null}
            </div>
          </div>
        </div>
      </div>

      {base ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <section className={cn(PANEL, 'flex min-w-0 flex-col gap-2')}>
            <h2 className="text-base font-semibold">{t('product.editor.evidence')}</h2>
            <EvidenceBlock memoryId={base.id} />
            <p className="text-xs text-muted-foreground">{t('product.editor.evidenceNote')}</p>
          </section>
          <section className={cn(PANEL, 'flex min-w-0 flex-col gap-2')}>
            <h2 className="text-base font-semibold">{t('product.editor.relations')}</h2>
            <RelationsBlock memoryId={base.id} />
          </section>
        </div>
      ) : null}

      <Dialog open={reviewOpen} onOpenChange={setReviewOpen}>
        <DialogContent
          closeLabel={t('product.editor.review.close')}
          className="max-h-[85vh] overflow-y-auto sm:max-w-2xl"
        >
          <DialogHeader>
            <DialogTitle>{t('product.editor.review.title')}</DialogTitle>
            <DialogDescription>
              {creating
                ? t('product.editor.review.descriptionNew')
                : t('product.editor.review.description', { revision: base?.revision ?? 0 })}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-3" data-testid="editor-review">
            {creating ? (
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
                <dt className="text-muted-foreground">{t('product.editor.fields.title')}</dt>
                <dd className="wrap-break-word">{draft.title}</dd>
                <dt className="text-muted-foreground">{t('product.editor.fields.kind')}</dt>
                <dd>{enumLabel('kind', draft.kind)}</dd>
                <dt className="text-muted-foreground">{t('product.editor.fields.importance')}</dt>
                <dd>{draft.importance}</dd>
              </dl>
            ) : (
              <>
                <FieldDiffTable fields={changes} caption={t('product.editor.review.fields')} />
                {lines.length > 0 ? (
                  <LineDiff lines={lines} label={t('product.editor.review.contentDiff')} />
                ) : null}
              </>
            )}
            {reason.trim() ? (
              <p className="text-sm">
                <span className="text-muted-foreground">{t('product.editor.fields.reason')}: </span>
                {reason.trim()}
              </p>
            ) : null}
            {editedSince ? (
              <Alert data-testid="editor-earlier-request">
                <TriangleAlertIcon aria-hidden="true" />
                <AlertTitle>{t('product.editor.review.earlierTitle')}</AlertTitle>
                <AlertDescription>
                  {t('product.editor.review.earlierBody', { title: openCreation.draft.title })}
                </AlertDescription>
              </Alert>
            ) : null}
            <p className="text-xs text-muted-foreground">
              {creating
                ? t('product.editor.review.noteNew')
                : t('product.editor.review.note', { revision: base?.revision ?? 0 })}
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setReviewOpen(false)}>
              {t('product.editor.review.back')}
            </Button>
            <Button onClick={confirmSave} disabled={save.isPending}>
              {save.isPending ? t('product.editor.review.saving') : t('product.editor.review.save')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmationDialog
        open={archiveOpen}
        onOpenChange={setArchiveOpen}
        title={t('product.editor.archiveDialog.title')}
        description={t('product.editor.archiveDialog.body', { revision: base?.revision ?? 0 })}
        confirmLabel={t('product.editor.archiveDialog.confirm')}
        cancelLabel={t('product.editor.archiveDialog.cancel')}
        destructive
        onConfirm={confirmArchive}
      />
    </form>
  );
}

const ERRORS = {
  titleRequired: 'product.editor.errors.titleRequired',
  titleLong: 'product.editor.errors.titleLong',
  contentLong: 'product.editor.errors.contentLong',
  importanceRange: 'product.editor.errors.importanceRange',
  reasonRequired: 'product.editor.errors.reasonRequired',
} as const;
