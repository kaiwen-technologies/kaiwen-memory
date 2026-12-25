import { fingerprint } from '@kaiwen-technologies/api-client';
import type {
  Checkpoint,
  Commit,
  CommitDiff,
  CompiledContext,
  Memory,
  MemoryWriteResult,
  OperationStatus,
  Relation,
  SearchHit,
  Session,
} from '@kaiwen-technologies/api-client';
import type { OperationError, OperationResult } from '@kaiwen-technologies/platform';
import type { PrivacySignalMode } from './scenarios';
import { buildFixtures, DEMO_NOW, fakeDigest, OWNER_ID, WS } from './fixtures';
import type { EvidenceRecord, Fixtures, ProtoActivity, ProtoBackup, Revision } from './types';

/** Digest that marks a redacted record (a redacted memory has no title, no content and this digest). */
export const REDACTED_DIGEST = '0'.repeat(64);

/** True for a memory whose content was redacted by its owner: show a redaction state, never an empty text. */
export function isRedactedMemory(m: Pick<Memory, 'content_sha256'>): boolean {
  return m.content_sha256 === REDACTED_DIGEST;
}

export const DEFAULT_PAGE_LIMIT = 50;
export const MAX_PAGE_LIMIT = 200;

export type Dataset = 'normal' | 'empty';

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

export const ok = <T>(data: T, status = 200): OperationResult<T> => ({
  ok: true,
  status,
  data,
});
export const fail = (
  status: number,
  code: string,
  message: string,
  extra: Partial<OperationError> = {},
): OperationResult<never> => ({
  ok: false,
  status,
  error: { code, message, ...extra },
});

export const notFound = (what: string): OperationResult<never> =>
  fail(404, 'NOT_FOUND', `${what} was not found or is not visible.`);

/** The editable fields of a memory (the patch of `updateMemory`). Absent = unchanged. */
export interface MemoryPatch {
  title?: string | null;
  content?: string | null;
  kind?: string | null;
  pinned?: boolean | null;
  importance?: number | null;
  verification?: string | null;
  valid_from?: string | null;
  valid_to?: string | null;
  message?: string | null;
  evidence?: { kind: string; reference: string; note?: string | null }[] | null;
}

export interface MemoryFilter {
  project_id?: string | undefined;
  status?: string | undefined;
  kind?: string | undefined;
  validity?: string | undefined;
  pinned?: boolean | undefined;
  /** Case-insensitive text filter on title and content. */
  text?: string | undefined;
}

export interface Page<T> {
  items: T[];
  next_cursor: string | null;
}

/** The store itself always has the number; the contract allows it to be withheld from a caller. */
const seqOf = (c: { commit: { seq: number | null } }): number => c.commit.seq ?? 0;

interface StoredWrite {
  fingerprint: string;
  result: MemoryWriteResult;
}

const KINDS = new Set([
  'decision',
  'preference',
  'observation',
  'proposal',
  'verified_result',
  'note',
  'reference',
]);

const wsShort = (workspaceId: string): string => workspaceId.replace(/^ws_/, '');

/**
 * The mutable, in-memory synthetic database of the prototype. Nothing is persisted: a page reload or `reset()`
 * returns the dataset to its deterministic start. Write methods honour the daemon's rules in miniature: an
 * expected-revision check (409 CONFLICT with the current revision), idempotent replay by key (same key and same
 * request returns the stored result, same key and another request is a 422), bounded cursor pages.
 * Adapters and screens never touch the data object directly: they go through these methods (via handlers).
 */
export class DemoStore {
  private state: Fixtures;
  private dataset: Dataset = 'normal';
  private writes = new Map<string, StoredWrite>();
  private counters = {
    evidence: 0,
    context: 0,
    backup: 0,
    relation: 0,
    checkpoint: 0,
    session: 0,
  };
  /** What the simulated privacy change signal answers (`privacy_state`, ADR-0057). Only the desktop build asks. */
  privacySignal: PrivacySignalMode = 'normal';
  private vaultNumber = 1;
  private privacyChanges = 0;

  /** Incremented by every reset; adapters and providers use it to notice that everything changed. */
  generation = 0;

  constructor(private readonly build: () => Fixtures = buildFixtures) {
    this.state = this.make('normal');
    this.initCounters();
  }

  private make(dataset: Dataset): Fixtures {
    const f = this.build();
    if (dataset === 'normal') return f;
    return {
      ...f,
      memories: [],
      revisions: {},
      commits: [],
      evidence: [],
      relations: [],
      sessions: [],
      checkpoints: [],
      sessionEvents: [],
      receipts: [],
      compiledText: {},
      operations: [],
      activity: [],
      branches: [],
      conflicts: [],
      backups: [],
      redactedMemoryIds: [],
      storage: {
        ...f.storage,
        memories: 0,
        commits: 0,
        database_bytes: 24_576,
        wal_bytes: 0,
      },
    };
  }

  private initCounters(): void {
    this.counters = {
      evidence: this.state.evidence.length,
      context: this.state.receipts.length,
      backup: this.state.backups.length,
      relation: this.state.relations.length,
      checkpoint: this.state.checkpoints.length,
      session: this.state.sessions.length,
    };
  }

  /** Restores the deterministic starting data (optionally switching between the full and the empty dataset). */
  reset(dataset: Dataset = this.dataset): void {
    this.dataset = dataset;
    this.state = this.make(dataset);
    this.writes.clear();
    this.initCounters();
    this.generation += 1;
    this.privacySignal = 'normal';
    this.vaultNumber += 1;
  }

  setPrivacySignal(mode: PrivacySignalMode): void {
    this.privacySignal = mode;
  }

  /** The two opaque values of `privacy_state`, or its refusal. */
  privacyState(): OperationResult<{ vault_token: string; privacy_token: string }> {
    if (this.privacySignal === 'refused')
      return fail(403, 'FORBIDDEN', 'You are not permitted to do this.');
    return ok({
      vault_token: `synthetic-vault-${this.vaultNumber}`,
      privacy_token: `synthetic-privacy-${this.privacyChanges}`,
    });
  }

  /** Simulates that the owner redacts the newest visible memory of a workspace elsewhere. Returns its id. */
  simulateRedaction(workspaceId: string): string | undefined {
    this.privacyChanges += 1;
    const newest = this.state.memories
      .filter(
        (m) =>
          m.workspace_id === workspaceId &&
          m.status === 'active' &&
          !this.state.redactedMemoryIds.includes(m.id),
      )
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at) || b.id.localeCompare(a.id))[0];
    if (newest) this.state.redactedMemoryIds.push(newest.id);
    return newest?.id;
  }

  get currentDataset(): Dataset {
    return this.dataset;
  }

  /** Read-only view of the data for tests and inspection. Do not mutate. */
  get data(): Readonly<Fixtures> {
    return this.state;
  }

  // ---------------------------------------------------------------- small lookups
  private memory(workspaceId: string, id: string): Memory | undefined {
    return this.state.memories.find((m) => m.id === id && m.workspace_id === workspaceId);
  }
  private hasWorkspace(id: string): boolean {
    return this.state.workspaces.some((w) => w.id === id);
  }

  private page<T>(
    all: T[],
    params: {
      cursor?: string | null | undefined;
      limit?: number | null | undefined;
    },
    query: Record<string, unknown>,
  ): OperationResult<Page<T>> {
    const limit = params.limit ?? DEFAULT_PAGE_LIMIT;
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_PAGE_LIMIT)
      return fail(400, 'INVALID_ARGUMENT', `limit must be between 1 and ${MAX_PAGE_LIMIT}.`, {
        field: 'limit',
      });
    const fp = fingerprint(query);
    let offset = 0;
    if (params.cursor) {
      const m = /^o(\d+)\.(p:[0-9a-f]+)$/.exec(params.cursor);
      if (!m || m[2] !== fp)
        return fail(400, 'INVALID_ARGUMENT', 'The cursor is not valid for this query.', {
          field: 'cursor',
        });
      offset = Number(m[1]);
    }
    const items = all.slice(offset, offset + limit);
    const next = offset + limit < all.length ? `o${offset + limit}.${fp}` : null;
    return ok({ items: clone(items), next_cursor: next });
  }

  // ---------------------------------------------------------------- reads
  listWorkspaces() {
    return ok({ items: clone(this.state.workspaces) });
  }
  listProjects(workspaceId: string) {
    if (!this.hasWorkspace(workspaceId)) return notFound('The workspace');
    return ok({
      items: clone(this.state.projects.filter((p) => p.workspace_id === workspaceId)),
    });
  }

  listMemories(
    workspaceId: string,
    filter: MemoryFilter = {},
    paging: { cursor?: string | null; limit?: number | null } = {},
    /** Memories for which the text filter never matches (redacted ones: matching would reveal their content). */
    textExclude?: (m: Memory) => boolean,
    /** Authorization: records for which this is false are removed BEFORE paging, so they never shape a page or a cursor. */
    authorized: (m: Memory) => boolean = () => true,
  ) {
    if (!this.hasWorkspace(workspaceId)) return notFound('The workspace');
    const text = filter.text?.trim().toLowerCase();
    const all = this.state.memories
      .filter(
        (m) =>
          m.workspace_id === workspaceId &&
          authorized(m) &&
          (filter.project_id === undefined || m.project_id === filter.project_id) &&
          (filter.status === undefined || m.status === filter.status) &&
          (filter.kind === undefined || m.kind === filter.kind) &&
          (filter.validity === undefined || m.validity === filter.validity) &&
          (filter.pinned === undefined || m.pinned === filter.pinned) &&
          (!text || (!textExclude?.(m) && `${m.title} ${m.content}`.toLowerCase().includes(text))),
      )
      .sort((a, b) =>
        a.updated_at < b.updated_at ? 1 : a.updated_at > b.updated_at ? -1 : a.id < b.id ? -1 : 1,
      );
    return this.page(all, paging, { workspaceId, ...filter });
  }

  getMemory(workspaceId: string, id: string) {
    const m = this.memory(workspaceId, id);
    return m ? ok(clone(m)) : notFound('The memory');
  }

  memoryHistory(workspaceId: string, id: string) {
    if (!this.memory(workspaceId, id)) return notFound('The memory');
    const revs = this.state.revisions[id] ?? [];
    return ok({ items: clone([...revs].reverse()) });
  }

  listEvidence(workspaceId: string, id: string) {
    if (!this.memory(workspaceId, id)) return notFound('The memory');
    return ok({
      items: clone(this.state.evidence.filter((e) => e.memory_id === id)),
    });
  }

  listRelations(workspaceId: string, opts: { memoryId?: string; includeRemoved?: boolean } = {}) {
    if (!this.hasWorkspace(workspaceId)) return notFound('The workspace');
    return ok({
      items: clone(
        this.state.relations.filter(
          (r) =>
            r.workspace_id === workspaceId &&
            (opts.includeRemoved || !r.removed_at) &&
            (!opts.memoryId || r.src === opts.memoryId || r.dst === opts.memoryId),
        ),
      ),
    });
  }

  search(
    workspaceId: string,
    body: {
      query: string;
      project_id?: string | null;
      validity?: string | null;
      cursor?: string | null;
      limit?: number | null;
    },
    hidden: (m: Memory) => boolean = () => false,
  ) {
    if (!this.hasWorkspace(workspaceId)) return notFound('The workspace');
    const tokens = body.query.toLowerCase().split(/\s+/).filter(Boolean);
    if (tokens.length === 0)
      return fail(400, 'INVALID_ARGUMENT', 'The query must not be empty.', {
        field: 'query',
      });
    const hits: SearchHit[] = [];
    for (const m of this.state.memories) {
      if (m.workspace_id !== workspaceId || m.status !== 'active' || hidden(m)) continue;
      if (body.project_id && m.project_id !== body.project_id) continue;
      if (body.validity && m.validity !== body.validity) continue;
      const title = m.title.toLowerCase();
      const content = m.content.toLowerCase();
      let score = 0;
      for (const t of tokens) {
        if (title.includes(t)) score += 2;
        if (content.includes(t)) score += 1;
      }
      if (score === 0) continue;
      hits.push({
        memory: m,
        score: Math.round((score / (tokens.length * 3) + (m.pinned ? 0.05 : 0)) * 1000) / 1000,
      });
    }
    hits.sort((a, b) => b.score - a.score || (a.memory.id < b.memory.id ? -1 : 1));
    return this.page(hits, body, {
      workspaceId,
      query: body.query,
      project_id: body.project_id,
      validity: body.validity,
    });
  }

  listCommits(
    workspaceId: string,
    paging: { cursor?: string | null; limit?: number | null } = {},
    memoryId?: string,
    /** Authorization: removed BEFORE paging (see listMemories). */
    authorized: (c: Commit) => boolean = () => true,
  ) {
    if (!this.hasWorkspace(workspaceId)) return notFound('The workspace');
    const all = this.state.commits
      .filter(
        (c) =>
          c.commit.workspace_id === workspaceId &&
          authorized(c) &&
          (!memoryId || c.changes.some((ch) => ch.memory_id === memoryId)),
      )
      .sort((a, b) => seqOf(b) - seqOf(a));
    return this.page(all, paging, { workspaceId, memoryId });
  }

  showCommit(workspaceId: string, ref: string) {
    const c = this.state.commits.find(
      (x) =>
        x.commit.workspace_id === workspaceId &&
        (x.commit.commit_id === ref || String(x.commit.seq) === ref),
    );
    return c ? ok(clone(c)) : notFound('The commit');
  }

  diffCommit(workspaceId: string, ref: string): OperationResult<CommitDiff> {
    const shown = this.showCommit(workspaceId, ref);
    if (!shown.ok) return shown;
    const summary: Commit = shown.data;
    const memories = summary.changes.map((ch) => {
      const revs = this.state.revisions[ch.memory_id] ?? [];
      const after = revs.find((r) => r.revision === ch.after_revision);
      const before = ch.before_revision
        ? revs.find((r) => r.revision === ch.before_revision)
        : undefined;
      return {
        memory_id: ch.memory_id,
        op: ch.op,
        after_revision: ch.after_revision,
        ...(ch.before_revision ? { before_revision: ch.before_revision } : {}),
        diff: bodyDiff(before, after),
      };
    });
    return ok({ commit: summary, memories });
  }

  diffRevisions(workspaceId: string, id: string, from: number, to: number) {
    if (!this.memory(workspaceId, id)) return notFound('The memory');
    const revs = this.state.revisions[id] ?? [];
    const a = revs.find((r) => r.revision === from);
    const b = revs.find((r) => r.revision === to);
    if (!a || !b)
      return fail(400, 'INVALID_ARGUMENT', 'Unknown revision.', {
        field: 'revision',
      });
    return ok({
      memory_id: id,
      before_revision: from,
      after_revision: to,
      op: b.op,
      diff: bodyDiff(a, b),
    });
  }

  /** Direct and transitive dependents (depends_on / derived_from edges that point at the memory). */
  impact(workspaceId: string, id: string, proposal: string) {
    const m = this.memory(workspaceId, id);
    if (!m) return notFound('The memory');
    const edges = this.state.relations.filter(
      (r) => !r.removed_at && (r.kind === 'depends_on' || r.kind === 'derived_from'),
    );
    const seen = new Map<string, { depth: number; path: string[] }>();
    let frontier: { id: string; path: string[] }[] = [{ id, path: [id] }];
    for (let depth = 1; depth <= 5 && frontier.length > 0; depth++) {
      const next: typeof frontier = [];
      for (const f of frontier) {
        for (const e of edges.filter((r) => r.dst === f.id)) {
          if (seen.has(e.src) || e.src === id) continue;
          const path = [...f.path, e.src];
          seen.set(e.src, { depth, path });
          next.push({ id: e.src, path });
        }
      }
      frontier = next;
    }
    const node = (mid: string, info: { depth: number; path: string[] }) => {
      const dep = this.memory(workspaceId, mid)!;
      return {
        memory_id: mid,
        title: dep.title,
        depth: info.depth,
        path: info.path,
        current_validity: dep.validity,
        already_marked: dep.validity !== 'current',
        protected: dep.pinned,
        reason: 'depends_on_changed',
      };
    };
    const all = [...seen.entries()].map(([mid, info]) => node(mid, info));
    return ok({
      workspace_id: workspaceId,
      memory_id: id,
      proposal,
      current_revision: m.revision,
      proposed_revision: m.revision + 1,
      semantic: true,
      conflicts: [] as string[],
      warnings: [] as string[],
      truncated: false,
      state_token: fakeDigest(`${id}@${m.revision}`).slice(0, 24),
      direct_dependents: all.filter((n) => n.depth === 1),
      transitive_dependents: all.filter((n) => n.depth > 1),
      proposed_validity_changes: all.map((n) => ({
        memory_id: n.memory_id,
        from: n.current_validity,
        to: 'needs_review',
        depth: n.depth,
        path: n.path,
        reason: n.reason,
      })),
      evidence: clone(this.state.evidence.filter((e) => e.memory_id === id)),
      unaffected_edges: [] as unknown[],
      unaffected_support: [] as unknown[],
    });
  }

  listSessions(
    workspaceId: string,
    paging: { limit?: number | null } = {},
    /** Authorization: removed BEFORE the limit is applied, so hidden sessions never shorten the answer. */
    authorized: (s: Session) => boolean = () => true,
  ) {
    if (!this.hasWorkspace(workspaceId)) return notFound('The workspace');
    const projectIds = new Set(
      this.state.projects.filter((p) => p.workspace_id === workspaceId).map((p) => p.id),
    );
    const limit = Math.min(paging.limit ?? DEFAULT_PAGE_LIMIT, MAX_PAGE_LIMIT);
    const items = this.state.sessions
      .filter((s) => s.project_id && projectIds.has(s.project_id) && authorized(s))
      .sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
      .slice(0, limit);
    return ok({ items: clone(items) });
  }
  getSession(workspaceId: string, id: string) {
    const s = this.state.sessions.find((x) => x.id === id);
    const projectOk =
      s?.project_id &&
      this.state.projects.some((p) => p.id === s.project_id && p.workspace_id === workspaceId);
    return s && projectOk ? ok(clone(s)) : notFound('The session');
  }
  listCheckpoints(workspaceId: string, sessionId?: string) {
    if (!this.hasWorkspace(workspaceId)) return notFound('The workspace');
    const projectIds = new Set(
      this.state.projects.filter((p) => p.workspace_id === workspaceId).map((p) => p.id),
    );
    return ok({
      items: clone(
        this.state.checkpoints.filter(
          (c) =>
            c.project_id &&
            projectIds.has(c.project_id) &&
            (!sessionId || c.session_id === sessionId),
        ),
      ),
    });
  }
  getCheckpoint(workspaceId: string, id: string) {
    const list = this.listCheckpoints(workspaceId);
    if (!list.ok) return list;
    const c = list.data.items.find((x) => x.id === id);
    return c ? ok(clone(c)) : notFound('The checkpoint');
  }
  listSessionEvents(sessionId: string) {
    return ok({
      items: clone(this.state.sessionEvents.filter((e) => e.sessionId === sessionId)),
    });
  }
  listReceipts(workspaceId: string, sessionId?: string) {
    if (!this.hasWorkspace(workspaceId)) return notFound('The workspace');
    const projectIds = new Set(
      this.state.projects.filter((p) => p.workspace_id === workspaceId).map((p) => p.id),
    );
    return ok({
      items: clone(
        this.state.receipts.filter(
          (r) =>
            r.project_id &&
            projectIds.has(r.project_id) &&
            (!sessionId || r.session_id === sessionId),
        ),
      ),
    });
  }
  getReceipt(workspaceId: string, id: string) {
    const list = this.listReceipts(workspaceId);
    if (!list.ok) return list;
    const r = list.data.items.find((x) => x.context_id === id);
    return r
      ? ok({ receipt: clone(r), text: this.state.compiledText[id] ?? '' })
      : notFound('The context');
  }
  listActivity(
    workspaceId: string,
    paging: { cursor?: string | null; limit?: number | null } = {},
    /** Authorization: removed BEFORE paging (see listMemories). */
    authorized: (a: ProtoActivity) => boolean = () => true,
  ) {
    if (!this.hasWorkspace(workspaceId)) return notFound('The workspace');
    return this.page(
      this.state.activity.filter((a) => a.workspaceId === workspaceId && authorized(a)),
      paging,
      { workspaceId, what: 'activity' },
    );
  }
  listOperations(workspaceId: string) {
    if (!this.hasWorkspace(workspaceId)) return notFound('The workspace');
    return ok({
      items: clone(this.state.operations.filter((o) => o.workspaceId === workspaceId)),
    });
  }
  operationStatus(workspaceId: string, id: string) {
    const o = this.state.operations.find(
      (x) => x.operation_id === id && x.workspaceId === workspaceId,
    );
    if (!o) return notFound('The operation');
    const { workspaceId: _w, ...dto } = o;
    void _w;
    return ok(clone(dto) as OperationStatus);
  }
  /** Simulated recovery: asks "the daemon" what really happened to an unknown outcome. */
  reconcileOperation(workspaceId: string, id: string) {
    const o = this.state.operations.find(
      (x) => x.operation_id === id && x.workspaceId === workspaceId,
    );
    if (!o) return notFound('The operation');
    if (o.state !== 'unknown')
      return fail(
        409,
        'OPERATION_ALREADY_COMMITTED',
        'The outcome of this operation is already known.',
      );
    o.state = 'confirmed';
    o.result = 'not_committed';
    return this.operationStatus(workspaceId, id);
  }
  listConsents() {
    return ok({ items: clone(this.state.consents) });
  }

  // ---------------------------------------------------------------- writes
  private nextCommit(workspaceId: string, message: string, author = OWNER_ID): Commit['commit'] {
    const existing = this.state.commits.filter((c) => c.commit.workspace_id === workspaceId);
    const last = existing.reduce<Commit | undefined>(
      (a, c) => (!a || seqOf(c) > seqOf(a) ? c : a),
      undefined,
    );
    const seq = (last ? seqOf(last) : 0) + 1;
    // time moves forward from the newest known commit so history stays ordered, without reading the clock
    const base = Math.max(Date.parse(DEMO_NOW), last ? Date.parse(last.commit.created_at) : 0);
    return {
      commit_id: `cmt_${wsShort(workspaceId)}_${String(seq).padStart(4, '0')}`,
      seq,
      workspace_id: workspaceId,
      author,
      created_at: new Date(base + 60_000).toISOString(),
      message,
      ...(last ? { parent_commit_id: last.commit.commit_id } : {}),
    };
  }

  private replay(
    key: string | undefined,
    scope: string,
    fp: string,
  ): OperationResult<MemoryWriteResult> | undefined {
    if (!key) return undefined;
    const stored = this.writes.get(`${scope}|${key}`);
    if (!stored) return undefined;
    if (stored.fingerprint !== fp)
      return fail(
        422,
        'IDEMPOTENCY_MISMATCH',
        'The Idempotency-Key was used with a different request.',
      );
    return ok({ ...clone(stored.result), replayed: true });
  }
  private remember(
    key: string | undefined,
    scope: string,
    fp: string,
    result: MemoryWriteResult,
  ): void {
    if (key)
      this.writes.set(`${scope}|${key}`, {
        fingerprint: fp,
        result: clone(result),
      });
  }

  private validate(patch: MemoryPatch, creating: boolean): OperationResult<never> | undefined {
    if (creating && !patch.title?.trim())
      return fail(400, 'INVALID_ARGUMENT', 'A title is required.', {
        field: 'title',
      });
    if (patch.title != null && (patch.title.trim() === '' || patch.title.length > 200))
      return fail(400, 'INVALID_ARGUMENT', 'The title must be 1 to 200 characters.', {
        field: 'title',
      });
    if (patch.content != null && patch.content.length > 20_000)
      return fail(400, 'INVALID_ARGUMENT', 'The content is too long.', {
        field: 'content',
      });
    if (patch.kind != null && !KINDS.has(patch.kind))
      return fail(400, 'INVALID_ARGUMENT', 'Unknown kind.', { field: 'kind' });
    if (patch.importance != null && (patch.importance < 0 || patch.importance > 100))
      return fail(400, 'INVALID_ARGUMENT', 'The importance must be between 0 and 100.', {
        field: 'importance',
      });
    return undefined;
  }

  private writeRevision(
    m: Memory,
    op: Revision['op'],
    commit: Commit['commit'],
    status: string,
  ): void {
    const rev: Revision = {
      revision: m.revision,
      ...(m.revision > 1 ? { before_revision: m.revision - 1 } : {}),
      op,
      commit,
      title: m.title,
      content: m.content,
      content_sha256: m.content_sha256,
      evidence: clone(m.evidence),
      importance: m.importance,
      kind: m.kind,
      pinned: m.pinned,
      project_id: m.project_id ?? null,
      revision_author_kind: 'user',
      source_kind: m.source_kind,
      status,
      valid_from: m.valid_from ?? null,
      valid_to: m.valid_to ?? null,
      verification: m.verification,
    };
    (this.state.revisions[m.id] ??= []).push(rev);
    this.state.commits.push({
      commit,
      changes: [
        {
          memory_id: m.id,
          op,
          title: m.title,
          after_revision: m.revision,
          ...(m.revision > 1 ? { before_revision: m.revision - 1 } : {}),
        },
      ],
      events: [],
    });
    const activity: ProtoActivity = {
      id: `act_${commit.commit_id}`,
      at: commit.created_at,
      workspaceId: m.workspace_id,
      kind: 'commit',
      actorId: commit.author,
      subjectId: commit.commit_id,
      title: commit.message,
    };
    this.state.activity.unshift(activity);
    this.state.storage = {
      ...this.state.storage,
      commits: this.state.commits.length,
      memories: this.state.memories.length,
    };
  }

  /**
   * Revision-checked update. `expectedRevision` is mandatory: a stale value answers 409 CONFLICT with the current
   * revision and changes nothing. Replaying the same `idempotencyKey` with the same request returns the first
   * result (`replayed: true`) without a second revision.
   */
  updateMemory(
    workspaceId: string,
    id: string,
    expectedRevision: number,
    patch: MemoryPatch,
    idempotencyKey?: string,
  ): OperationResult<MemoryWriteResult> {
    const m = this.memory(workspaceId, id);
    if (!m) return notFound('The memory');
    const fp = fingerprint({ op: 'update', id, expectedRevision, patch });
    const replayed = this.replay(idempotencyKey, `update|${workspaceId}|${id}`, fp);
    if (replayed) return replayed;
    if (this.state.redactedMemoryIds.includes(id) || isRedactedMemory(m))
      return fail(409, 'MEMORY_REDACTED', 'The record was redacted by its owner.');
    if (m.revision !== expectedRevision)
      return fail(409, 'CONFLICT', 'The memory changed since it was read.', {
        expectedRevision,
        currentRevision: m.revision,
      });
    if (m.status === 'archived')
      return fail(400, 'INVALID_ARGUMENT', 'An archived memory cannot be changed.', {
        field: 'status',
      });
    const invalid = this.validate(patch, false);
    if (invalid) return invalid;
    const changed =
      (patch.title != null && patch.title !== m.title) ||
      (patch.content != null && patch.content !== m.content) ||
      (patch.kind != null && patch.kind !== m.kind) ||
      (patch.pinned != null && patch.pinned !== m.pinned) ||
      (patch.importance != null && patch.importance !== m.importance) ||
      (patch.verification != null && patch.verification !== m.verification) ||
      patch.valid_from !== undefined ||
      patch.valid_to !== undefined ||
      patch.evidence != null;
    if (!changed)
      return ok({
        memory: clone(m),
        commit: null,
        replayed: false,
        validity_changes: [],
      });
    const commit = this.nextCommit(
      workspaceId,
      patch.message?.trim() || `Update memory: ${patch.title ?? m.title}`,
    );
    if (patch.title != null) m.title = patch.title.trim();
    if (patch.content != null) m.content = patch.content;
    if (patch.kind != null) m.kind = patch.kind;
    if (patch.pinned != null) m.pinned = patch.pinned;
    if (patch.importance != null) m.importance = patch.importance;
    if (patch.verification != null) m.verification = patch.verification;
    if (patch.valid_from !== undefined) m.valid_from = patch.valid_from;
    if (patch.valid_to !== undefined) m.valid_to = patch.valid_to;
    if (patch.evidence != null) {
      m.evidence = patch.evidence.map((e) => ({
        kind: e.kind,
        reference: e.reference,
        note: e.note ?? null,
      }));
      this.addEvidence(m, commit, m.revision + 1, patch.evidence);
    }
    m.revision += 1;
    m.commit_id = commit.commit_id;
    m.author = commit.author;
    m.revision_author_kind = 'user';
    m.updated_at = commit.created_at;
    m.content_sha256 = fakeDigest(`${m.id}#${m.revision}#${m.content}`);
    this.writeRevision(m, 'update', commit, m.status);
    const result: MemoryWriteResult = {
      memory: clone(m),
      commit: clone(commit),
      replayed: false,
      validity_changes: [],
    };
    this.remember(idempotencyKey, `update|${workspaceId}|${id}`, fp, result);
    return ok(clone(result));
  }

  createMemory(
    workspaceId: string,
    body: MemoryPatch & { title: string; project_id?: string | null },
    idempotencyKey?: string,
  ): OperationResult<MemoryWriteResult> {
    if (!this.hasWorkspace(workspaceId)) return notFound('The workspace');
    const fp = fingerprint({ op: 'create', workspaceId, body });
    const replayed = this.replay(idempotencyKey, `create|${workspaceId}`, fp);
    if (replayed) return replayed;
    const invalid = this.validate(body, true);
    if (invalid) return invalid;
    if (
      body.project_id &&
      !this.state.projects.some((p) => p.id === body.project_id && p.workspace_id === workspaceId)
    )
      return fail(400, 'INVALID_ARGUMENT', 'Unknown project.', {
        field: 'project_id',
      });
    const n =
      this.state.memories
        .filter((m) => m.workspace_id === workspaceId)
        .reduce((max, m) => Math.max(max, Number(m.id.split('_').pop()) || 0), 0) + 1;
    const id = `mem_${wsShort(workspaceId)}_${String(n).padStart(3, '0')}`;
    const commit = this.nextCommit(
      workspaceId,
      body.message?.trim() || `Add memory: ${body.title.trim()}`,
    );
    const content = body.content ?? '';
    const m: Memory = {
      id,
      workspace_id: workspaceId,
      project_id: body.project_id ?? null,
      title: body.title.trim(),
      content,
      content_sha256: fakeDigest(`${id}#1#${content}`),
      kind: body.kind ?? 'note',
      status: 'active',
      pinned: body.pinned ?? false,
      importance: body.importance ?? 50,
      revision: 1,
      commit_id: commit.commit_id,
      author: OWNER_ID,
      source_kind: 'user',
      revision_author_kind: 'user',
      created_at: commit.created_at,
      updated_at: commit.created_at,
      valid_from: body.valid_from ?? null,
      valid_to: body.valid_to ?? null,
      validity: 'current',
      verification: body.verification ?? 'unverified',
      evidence: (body.evidence ?? []).map((e) => ({
        kind: e.kind,
        reference: e.reference,
        note: e.note ?? null,
      })),
      evidence_summary: {
        total: 0,
        asserted: 0,
        integrity_checked: 0,
        verified: 0,
        user_approved: 0,
        rejected: 0,
        tool_verified: false,
      },
      validity_marks: [],
    };
    this.state.memories.push(m);
    if (body.evidence?.length) this.addEvidence(m, commit, 1, body.evidence);
    this.writeRevision(m, 'create', commit, 'active');
    const result: MemoryWriteResult = {
      memory: clone(m),
      commit: clone(commit),
      replayed: false,
      validity_changes: [],
    };
    this.remember(idempotencyKey, `create|${workspaceId}`, fp, result);
    return ok(clone(result), 201);
  }

  archiveMemory(
    workspaceId: string,
    id: string,
    expectedRevision: number,
    message?: string | null,
    idempotencyKey?: string,
  ): OperationResult<MemoryWriteResult> {
    const m = this.memory(workspaceId, id);
    if (!m) return notFound('The memory');
    const fp = fingerprint({ op: 'archive', id, expectedRevision, message });
    const replayed = this.replay(idempotencyKey, `archive|${workspaceId}|${id}`, fp);
    if (replayed) return replayed;
    if (m.revision !== expectedRevision)
      return fail(409, 'CONFLICT', 'The memory changed since it was read.', {
        expectedRevision,
        currentRevision: m.revision,
      });
    if (m.status === 'archived')
      return fail(400, 'INVALID_ARGUMENT', 'The memory is already archived.', {
        field: 'status',
      });
    const commit = this.nextCommit(workspaceId, message?.trim() || `Archive memory: ${m.title}`);
    m.status = 'archived';
    m.revision += 1;
    m.commit_id = commit.commit_id;
    m.updated_at = commit.created_at;
    m.content_sha256 = fakeDigest(`${m.id}#${m.revision}#${m.content}`);
    this.writeRevision(m, 'archive', commit, 'archived');
    const result: MemoryWriteResult = {
      memory: clone(m),
      commit: clone(commit),
      replayed: false,
      validity_changes: [],
    };
    this.remember(idempotencyKey, `archive|${workspaceId}|${id}`, fp, result);
    return ok(clone(result));
  }

  private addEvidence(
    m: Memory,
    commit: Commit['commit'],
    revision: number,
    items: { kind: string; reference: string; note?: string | null }[],
  ): void {
    for (const e of items) {
      this.counters.evidence += 1;
      const rec: EvidenceRecord = {
        id: `evd_${String(this.counters.evidence).padStart(3, '0')}`,
        workspace_id: m.workspace_id,
        memory_id: m.id,
        revision,
        kind: e.kind as EvidenceRecord['kind'],
        reference: e.reference,
        note: e.note ?? null,
        author: OWNER_ID,
        source_kind: 'user',
        commit_id: commit.commit_id,
        created_at: commit.created_at,
        digest_sha256: null,
        state: 'asserted',
        state_at: null,
        state_by: null,
        state_note: null,
      };
      this.state.evidence.push(rec);
    }
    const recs = this.state.evidence.filter((r) => r.memory_id === m.id);
    m.evidence_summary = {
      total: recs.length,
      asserted: recs.filter((r) => r.state === 'asserted').length,
      integrity_checked: recs.filter((r) => r.state === 'integrity_checked').length,
      verified: recs.filter((r) => r.state === 'verified').length,
      user_approved: recs.filter((r) => r.state === 'user_approved').length,
      rejected: recs.filter((r) => r.state === 'rejected').length,
      tool_verified: recs.some((r) => r.state === 'verified'),
    };
  }

  /**
   * Scenario support: another principal edits the memory, so that the caller's next expected-revision check
   * fails for a real reason (the revision really changed). Returns the new revision.
   */
  simulateConcurrentEdit(workspaceId: string, id: string): number | undefined {
    const m = this.memory(workspaceId, id);
    if (!m || m.status !== 'active') return undefined;
    const commit = this.nextCommit(workspaceId, `Update memory: ${m.title}`, 'prn_reader');
    m.content = `${m.content} (edited by another user in the demo)`;
    m.revision += 1;
    m.commit_id = commit.commit_id;
    m.author = 'prn_reader';
    m.updated_at = commit.created_at;
    m.content_sha256 = fakeDigest(`${m.id}#${m.revision}#${m.content}`);
    this.writeRevision(m, 'update', commit, 'active');
    return m.revision;
  }

  // ---- context, sessions, backups, proto-only
  compileContext(
    workspaceId: string,
    body: {
      session_id: string;
      project_id?: string | null;
      query?: string | null;
      budget_tokens?: number | null;
    },
    hidden: (m: Memory) => boolean = () => false,
  ): OperationResult<CompiledContext> {
    if (!this.hasWorkspace(workspaceId)) return notFound('The workspace');
    const session = this.state.sessions.find((s) => s.id === body.session_id);
    if (!session) return notFound('The session');
    const project = body.project_id ?? session.project_id ?? undefined;
    const q = body.query?.toLowerCase().split(/\s+/).filter(Boolean) ?? [];
    const pool = this.state.memories.filter(
      (m) => m.workspace_id === workspaceId && (!project || m.project_id === project) && !hidden(m),
    );
    const eligible = pool.filter((m) => m.status === 'active');
    const exclusions = pool
      .filter((m) => m.status !== 'active')
      .slice(0, 3)
      .map((m) => ({ memory_id: m.id, reason: 'archived' }));
    const score = (m: Memory): number =>
      (m.pinned ? 100 : 0) +
      (m.kind === 'decision' ? 20 : 0) +
      q.filter((t) => `${m.title} ${m.content}`.toLowerCase().includes(t)).length * 30 +
      m.importance / 10;
    const budget = body.budget_tokens ?? 2000;
    const items: CompiledContext['receipt']['items'] = [];
    let text = '';
    for (const m of [...eligible].sort((a, b) => score(b) - score(a) || (a.id < b.id ? -1 : 1))) {
      const line = `- ${m.title}: ${m.content}\n`;
      if (Math.ceil((text.length + line.length) / 4) > budget || items.length >= 8) {
        exclusions.push({ memory_id: m.id, reason: 'budget' });
        continue;
      }
      text += line;
      items.push({
        memory_id: m.id,
        revision: m.revision,
        label: m.title,
        mandatory: m.pinned,
        reason: m.pinned ? 'pinned' : 'relevant_to_task',
        supports: [],
      });
    }
    this.counters.context += 1;
    const id = `ctx_${String(this.counters.context).padStart(3, '0')}`;
    const receipt: CompiledContext['receipt'] = {
      context_id: id,
      session_id: session.id,
      principal_id: session.principal_id,
      project_id: project ?? null,
      kind: 'full',
      profile: 'default',
      destination: session.client_type,
      created_at: DEMO_NOW,
      epoch: session.epoch,
      budget_tokens: budget,
      estimated_tokens: Math.ceil(text.length / 4),
      estimator: 'demo-chars-div-4',
      bytes: text.length,
      max_bytes: 16_000,
      complete: exclusions.every((e) => e.reason !== 'budget'),
      redacted: false,
      grant: 'read',
      compiler_version: 'demo',
      policy_version: 'demo',
      policy_revision: 1,
      context_sha256: fakeDigest(id + text),
      delivery_state: 'compiled',
      latency_us: 2100,
      items,
      exclusions,
      memory_commit_seq: this.state.commits.length,
    };
    this.state.receipts.push(receipt);
    this.state.compiledText[id] = text;
    return ok({ context_id: id, receipt: clone(receipt), text }, 201);
  }

  createSession(
    workspaceId: string,
    body: { project_id?: string | null; client_type?: string | null },
  ): OperationResult<Session> {
    if (!this.hasWorkspace(workspaceId)) return notFound('The workspace');
    this.counters.session += 1;
    const s: Session = {
      id: `ses_${String(this.counters.session).padStart(3, '0')}`,
      principal_id: OWNER_ID,
      client_type: body.client_type ?? 'demo',
      project_id: body.project_id ?? null,
      state: 'active',
      epoch: 1,
      revision: 1,
      created_at: DEMO_NOW,
      last_activity_at: DEMO_NOW,
      unsaved_events: 0,
      checkpoint_recommended: false,
    };
    this.state.sessions.push(s);
    return ok(clone(s), 201);
  }

  endSession(workspaceId: string, id: string): OperationResult<Session> {
    const s = this.getSession(workspaceId, id);
    if (!s.ok) return s;
    const live = this.state.sessions.find((x) => x.id === id)!;
    if (live.state !== 'active')
      return fail(409, 'SESSION_ENDED', 'The session has already ended.');
    live.state = 'ended';
    live.revision += 1;
    return ok(clone(live));
  }

  createCheckpoint(
    workspaceId: string,
    body: { session_id: string; task?: string | null },
  ): OperationResult<Checkpoint> {
    const s = this.getSession(workspaceId, body.session_id);
    if (!s.ok) return s;
    const live = this.state.sessions.find((x) => x.id === body.session_id)!;
    if (live.state !== 'active') return fail(409, 'SESSION_ENDED', 'The session has ended.');
    this.counters.checkpoint += 1;
    const number = this.state.checkpoints.filter((c) => c.session_id === live.id).length + 1;
    const c: Checkpoint = {
      id: `chk_${String(this.counters.checkpoint).padStart(3, '0')}`,
      session_id: live.id,
      session_revision: live.revision,
      number,
      principal_id: live.principal_id,
      project_id: live.project_id ?? null,
      created_at: DEMO_NOW,
      trigger: 'manual',
      task: body.task?.trim() || 'Synthetic checkpoint',
      completed: [],
      remaining: [],
      blockers: [],
      next_action: null,
      decisions: [],
      references: [],
      evidence: [],
      privacy: 'private',
      git_branch: null,
      git_commit: null,
      memory_commit_seq: this.state.commits.length,
    };
    this.state.checkpoints.push(c);
    live.unsaved_events = 0;
    live.checkpoint_recommended = false;
    return ok(clone(c), 201);
  }

  createBackup(): OperationResult<{
    bytes: number;
    path: string;
    schema_version: number;
    sha256: string;
  }> {
    this.counters.backup += 1;
    const id = `bak_${String(this.counters.backup).padStart(3, '0')}`;
    const b: ProtoBackup = {
      id,
      createdAt: DEMO_NOW,
      kind: 'manual',
      bytes: this.state.storage.database_bytes,
      memories: this.state.memories.length,
      commits: this.state.commits.length,
      schemaVersion: this.state.storage.schema_version,
      verified: null,
    };
    this.state.backups.unshift(b);
    return ok(
      {
        bytes: b.bytes,
        path: `synthetic://backups/${id}`,
        schema_version: b.schemaVersion,
        sha256: fakeDigest(id),
      },
      201,
    );
  }

  verifyBackup(id: string): OperationResult<ProtoBackup> {
    const b = this.state.backups.find((x) => x.id === id);
    if (!b) return notFound('The backup');
    b.verified = true;
    return ok(clone(b));
  }

  setAgentConnected(id: string, connected: boolean): OperationResult<Fixtures['agents'][number]> {
    const a = this.state.agents.find((x) => x.id === id);
    if (!a) return notFound('The agent');
    if (a.integration === 'planned')
      return fail(501, 'NOT_IMPLEMENTED', 'This integration is planned and cannot be connected.');
    a.connected = connected;
    return ok(clone(a));
  }

  resolveConflict(
    id: string,
    resolution: 'main' | 'branch',
  ): OperationResult<Fixtures['conflicts'][number]> {
    const c = this.state.conflicts.find((x) => x.id === id);
    if (!c) return notFound('The conflict');
    if (c.state === 'resolved')
      return fail(409, 'STALE_CONFLICT', 'The conflict is already resolved.');
    c.state = 'resolved';
    c.resolution = resolution;
    return ok(clone(c));
  }

  mergeBranch(id: string): OperationResult<Fixtures['branches'][number]> {
    const b = this.state.branches.find((x) => x.id === id);
    if (!b) return notFound('The branch');
    if (b.state !== 'open') return fail(409, 'BRANCH_NOT_OPEN', 'The branch is not open.');
    const open = this.state.conflicts.filter((c) => c.branchId === id && c.state === 'open');
    if (open.length > 0)
      return fail(409, 'MERGE_CONFLICTS', 'The branch has unresolved conflicts.');
    b.state = 'merged';
    b.ahead = 0;
    b.behind = 0;
    return ok(clone(b));
  }

  setSettings(patch: Partial<Fixtures['settings']>): OperationResult<Fixtures['settings']> {
    this.state.settings = { ...this.state.settings, ...patch };
    return ok(clone(this.state.settings));
  }

  addRelation(
    workspaceId: string,
    body: { src: string; dst: string; kind: string },
    key?: string,
  ): OperationResult<Relation> {
    void key;
    if (!this.memory(workspaceId, body.src) || !this.memory(workspaceId, body.dst))
      return notFound('The memory');
    if (body.src === body.dst)
      return fail(400, 'INVALID_ARGUMENT', 'A memory cannot relate to itself.', { field: 'dst' });
    this.counters.relation += 1;
    const commit = this.nextCommit(workspaceId, `Add relation ${body.kind}`);
    const r: Relation = {
      id: `rel_${String(this.counters.relation).padStart(3, '0')}`,
      workspace_id: workspaceId,
      src: body.src,
      dst: body.dst,
      kind: body.kind,
      created_at: commit.created_at,
      created_by: OWNER_ID,
      created_commit_id: commit.commit_id,
    };
    this.state.relations.push(r);
    return ok(clone(r), 201);
  }
}

type BodyDiff = CommitDiff['memories'][number]['diff'];

function bodyDiff(before: Revision | undefined, after: Revision | undefined): BodyDiff {
  // the generated schema types arbitrary JSON as `Record<string, never>`; the values here are plain scalars
  const fields = [] as { field: string; before: unknown; after: unknown }[];
  for (const f of ['title', 'kind', 'pinned', 'importance', 'status', 'verification'] as const) {
    if (before && after && before[f] !== after[f])
      fields.push({ field: f, before: before[f], after: after[f] });
    if (!before && after) fields.push({ field: f, before: null, after: after[f] });
  }
  const a = (before?.content ?? '').split('\n');
  const b = (after?.content ?? '').split('\n');
  const lines: { op: string; text: string }[] = [];
  const max = Math.max(a.length, b.length);
  for (let i = 0; i < max; i++) {
    if (a[i] === b[i]) lines.push({ op: 'equal', text: a[i]! });
    else {
      const left = a[i];
      const right = b[i];
      if (left !== undefined) lines.push({ op: 'remove', text: left });
      if (right !== undefined) lines.push({ op: 'add', text: right });
    }
  }
  const contentChanged = (before?.content ?? '') !== (after?.content ?? '');
  if (contentChanged)
    fields.push({
      field: 'content',
      before: before?.content ?? null,
      after: after?.content ?? null,
    });
  return {
    fields: fields as unknown as BodyDiff['fields'],
    content_lines: lines,
    content_lines_omitted: false,
    semantic: contentChanged || fields.some((f) => f.field === 'title'),
  };
}

export { WS as DEMO_WORKSPACES };
