import { MAX_READ_RETRIES } from '@kaiwen-technologies/api-client';
import type { ContextReceipt, Memory } from '@kaiwen-technologies/api-client';
import {
  MockPlatformAdapter,
  type MockHandler,
  type OperationCall,
  type OperationResult,
  type ThemeMode,
} from '@kaiwen-technologies/platform';
import { DEMO_NOW, OWNER_ID, READER_ID } from './fixtures';
import {
  LOADING_DELAY_MS,
  PRIVACY_SIGNAL_DELAY_MS,
  REDACTED_PROJECT_ID,
  RESTRICTED_HIDDEN_PROJECT_ID,
  RESTRICTED_WORKSPACE_ID,
  type ScenarioId,
} from './scenarios';
import { REDACTED_DIGEST, fail, notFound, ok, type DemoStore, type MemoryPatch } from './store';
import type { ProtoConflict } from './types';

/**
 * Operation ids served by the prototype adapter.
 *
 * - `CATALOGUE_OPERATIONS`: ids of contracts/api-catalogue.json (a test checks each exists there). The answers use
 *   the SDK wire shapes (snake_case DTOs). Revision checks, idempotency and error codes follow the catalogue.
 * - `PROTO_OPERATIONS`: ids prefixed `proto.`: concepts the API does not have (agent registry, branches, activity
 *   feed, diagnostics ...). They are inventions of the prototype and are NOT part of any contract.
 */
/** Shown instead of a commit message that would name a redacted memory's title (prototype fixture text, English). */
export const REDACTED_COMMIT_MESSAGE = 'Change to a redacted memory (details withheld)';

/** Replaces a replayed-context line that carried a redacted memory's text (prototype fixture text, English). */
export const REDACTED_CONTEXT_LINE = '- (redacted memory, content withheld)';

export const CATALOGUE_OPERATIONS = [
  'health',
  'status',
  'me',
  'list_workspaces',
  'list_projects',
  'list_memories',
  'get_memory',
  'memory_history',
  'list_evidence',
  'list_relations',
  'add_relation',
  'search',
  'list_commits',
  'show_commit',
  'diff_commit',
  'diff_revisions',
  'update_memory',
  'create_memory',
  'archive_memory',
  'impact',
  'list_sessions',
  'get_session',
  'create_session',
  'end_session',
  'list_checkpoints',
  'get_checkpoint',
  'create_checkpoint',
  'compile_context',
  'get_receipt',
  'replay_context',
  'list_consents',
  'operation_status',
  'backup',
  'indexing_status',
  'privacy_state',
] as const;

export const PROTO_OPERATIONS = [
  'proto.list_principals',
  'proto.list_activity',
  'proto.list_operations',
  'proto.reconcile_operation',
  'proto.list_session_events',
  'proto.list_receipts',
  'proto.list_agents',
  'proto.set_agent_connected',
  'proto.list_branches',
  'proto.list_conflicts',
  'proto.resolve_conflict',
  'proto.merge_branch',
  'proto.list_backups',
  'proto.verify_backup',
  'proto.list_checks',
  'proto.list_index_spaces',
  'proto.get_settings',
  'proto.set_settings',
] as const;

export const PROTOTYPE_OPERATION_IDS: readonly string[] = [
  ...CATALOGUE_OPERATIONS,
  ...PROTO_OPERATIONS,
];

type Kind = 'read' | 'write' | 'admin-read' | 'admin-write';

/** Operation kinds that matter to scenarios (everything else is a plain workspace read). */
const KIND: Record<string, Kind> = {
  add_relation: 'write',
  update_memory: 'write',
  create_memory: 'write',
  archive_memory: 'write',
  create_session: 'write',
  end_session: 'write',
  create_checkpoint: 'write',
  compile_context: 'write',
  'proto.reconcile_operation': 'write',
  'proto.resolve_conflict': 'write',
  'proto.merge_branch': 'write',
  backup: 'admin-write',
  'proto.verify_backup': 'admin-write',
  'proto.set_agent_connected': 'admin-write',
  'proto.set_settings': 'admin-write',
  list_consents: 'admin-read',
  indexing_status: 'admin-read',
  'proto.list_agents': 'admin-read',
  'proto.list_backups': 'admin-read',
  'proto.list_principals': 'admin-read',
  'proto.list_checks': 'admin-read',
  'proto.list_index_spaces': 'admin-read',
  'proto.get_settings': 'admin-read',
};
/** Never failed by the "recoverable error" scenario: the shell needs them to stay usable. */
const ERROR_EXEMPT = new Set(['list_workspaces', 'list_projects', 'me', 'health', 'privacy_state']);

export interface PrototypeAdapterOptions {
  /** Delay of every answer in the `loading` scenario (tests pass a small value). */
  delayMs?: number;
  systemTheme?: ThemeMode;
  systemLocale?: string;
}

const str = (v: unknown): string | undefined => (typeof v === 'string' && v !== '' ? v : undefined);
const num = (v: unknown): number | undefined => {
  if (v === undefined || v === '') return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
};
const bool = (v: unknown): boolean | undefined =>
  v === true || v === 'true' ? true : v === false || v === 'false' ? false : undefined;

function sleep(ms: number, signal?: AbortSignal): Promise<boolean> {
  return new Promise((resolve) => {
    if (signal?.aborted) return resolve(false);
    const t = setTimeout(() => resolve(true), ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(t);
        resolve(false);
      },
      { once: true },
    );
  });
}

/**
 * Builds a `MockPlatformAdapter` whose handlers serve the synthetic `DemoStore`, shaped by `scenario`. Nothing here
 * performs a network request. Scenario state (failure budgets, the armed conflict) lives in this closure, so a new
 * adapter (new scenario or reset) starts fresh.
 */
export function createPrototypeAdapter(
  store: DemoStore,
  scenario: ScenarioId,
  options: PrototypeAdapterOptions = {},
): MockPlatformAdapter {
  const delayMs = options.delayMs ?? LOADING_DELAY_MS;
  const readFailures = new Map<string, number>();
  const writeFailed = new Set<string>();
  let conflictArmed = scenario === 'conflict';

  const restricted = scenario === 'restricted';
  const isHiddenProject = (projectId: string | null | undefined): boolean =>
    restricted && projectId === RESTRICTED_HIDDEN_PROJECT_ID;
  /** Hidden memories behave as if they did not exist (never counted, never named). */
  const hidden = (m: Memory): boolean => isHiddenProject(m.project_id);
  const isRedacted = (m: Memory): boolean =>
    store.data.redactedMemoryIds.includes(m.id) ||
    (scenario === 'redacted' && m.project_id === REDACTED_PROJECT_ID);
  const mask = (m: Memory): Memory =>
    isRedacted(m)
      ? {
          ...m,
          title: '',
          content: '',
          content_sha256: REDACTED_DIGEST,
          evidence: [],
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
        }
      : m;
  const hiddenMemoryId = (workspaceId: string, id: string): boolean => {
    const m = store.data.memories.find((x) => x.id === id && x.workspace_id === workspaceId);
    return !m || hidden(m);
  };
  const hiddenCommit = (ids: string[], workspaceId: string): boolean =>
    ids.some((id) => hiddenMemoryId(workspaceId, id) && restricted);

  /** A commit message names the memory title ("update memory: <title>"): for a redacted memory it is withheld. */
  const touchesRedacted = (changes: readonly { memory_id: string }[]): boolean =>
    changes.some((ch) => {
      const m = store.data.memories.find((x) => x.id === ch.memory_id);
      return m !== undefined && isRedacted(m);
    });
  const maskCommitMessage = <
    T extends {
      commit: { message: string };
      changes: { memory_id: string; title?: string }[];
    },
  >(
    cm: T,
  ): T =>
    touchesRedacted(cm.changes)
      ? {
          ...cm,
          commit: { ...cm.commit, message: REDACTED_COMMIT_MESSAGE },
          // a change to a redacted memory keeps its id and operation but loses the title, like the memory itself
          changes: cm.changes.map((ch) => {
            const m = store.data.memories.find((x) => x.id === ch.memory_id);
            return m !== undefined && isRedacted(m) ? { ...ch, title: '' } : ch;
          }),
        }
      : cm;

  /** Restricted access only: the memory is hidden (or unknown to the caller). */
  const hiddenId = (workspaceId: string, id: string): boolean =>
    restricted && hiddenMemoryId(workspaceId, id);
  const redactedId = (id: string): boolean => {
    const m = store.data.memories.find((x) => x.id === id);
    return m !== undefined && isRedacted(m);
  };

  /**
   * Derived answers (impact, receipts, replayed context, conflicts) are masked at this boundary with the same two
   * rules as the records themselves: a hidden memory is absent (its id, title, text and edges are removed); a
   * redacted memory keeps its id but loses every title and text.
   */
  const maskImpact = <
    T extends {
      direct_dependents: { memory_id: string; title: string; path: string[] }[];
      transitive_dependents: {
        memory_id: string;
        title: string;
        path: string[];
      }[];
      proposed_validity_changes: { memory_id: string; path: string[] }[];
    },
  >(
    workspaceId: string,
    r: T,
  ): T => {
    // a dependent reached THROUGH a hidden memory would reveal that memory's edges: it is dropped with it
    const through = (path: string[]) => !path.some((id) => hiddenId(workspaceId, id));
    const node = <N extends { memory_id: string; title: string; path: string[] }>(n: N): N =>
      redactedId(n.memory_id) ? { ...n, title: '' } : n;
    return {
      ...r,
      direct_dependents: r.direct_dependents.filter((n) => through(n.path)).map(node),
      transitive_dependents: r.transitive_dependents.filter((n) => through(n.path)).map(node),
      proposed_validity_changes: r.proposed_validity_changes.filter((n) => through(n.path)),
    };
  };

  const maskReceipt = (
    workspaceId: string,
    receipt: ContextReceipt,
    text: string,
  ): { receipt: ContextReceipt; text: string } => {
    const sensitive = (id: string) => hiddenId(workspaceId, id) || redactedId(id);
    const touched =
      receipt.items.some((it) => sensitive(it.memory_id) || it.supports.some(sensitive)) ||
      receipt.exclusions.some((e) => sensitive(e.memory_id));
    if (!touched) return { receipt, text };
    // The replayed text is one block per item (`- <label>: <content>`), and a body may span several lines. Block
    // boundaries are the item starts, found in order: every line up to the next item start belongs to the item.
    const starts: number[] = [];
    let from = 0;
    for (const it of receipt.items) {
      const marker = `- ${it.label}: `;
      let at = -1;
      for (let i = text.indexOf(marker, from); i !== -1; i = text.indexOf(marker, i + 1)) {
        if (i === 0 || text[i - 1] === '\n') {
          at = i;
          break;
        }
      }
      starts.push(at);
      if (at !== -1) from = at + marker.length;
    }
    const found = starts.filter((x) => x !== -1).sort((x, y) => x - y);
    let masked = found.length > 0 ? text.slice(0, found[0]) : text;
    receipt.items.forEach((it, k) => {
      const start = starts[k]!;
      if (start === -1) return;
      const end = found[found.indexOf(start) + 1] ?? text.length;
      const block = text.slice(start, end);
      if (!sensitive(it.memory_id)) masked += block;
      else if (!hiddenId(workspaceId, it.memory_id))
        masked += REDACTED_CONTEXT_LINE + (block.endsWith('\n') ? '\n' : '');
    });
    // an item whose block could not be located (renamed since): scrub its stored title and content wherever they are
    receipt.items.forEach((it, k) => {
      const m = store.data.memories.find((x) => x.id === it.memory_id);
      if (starts[k] !== -1 || !m || !sensitive(it.memory_id)) return;
      for (const secret of [m.content, m.title, it.label])
        if (secret !== '') masked = masked.split(secret).join('');
    });
    return {
      text: masked,
      receipt: {
        ...receipt,
        items: receipt.items
          .filter((it) => !hiddenId(workspaceId, it.memory_id))
          .map((it) => ({
            ...it,
            label: redactedId(it.memory_id) ? '' : it.label,
            supports: it.supports.filter((id) => !hiddenId(workspaceId, id)),
          })),
        exclusions: receipt.exclusions.filter((e) => !hiddenId(workspaceId, e.memory_id)),
        // size and digest were derived from the unmasked text: they would be an oracle for it
        bytes: masked.length,
        estimated_tokens: Math.ceil(masked.length / 4),
        context_sha256: REDACTED_DIGEST,
        redacted: true,
      },
    };
  };

  const maskConflict = (x: ProtoConflict): ProtoConflict =>
    redactedId(x.memoryId) ? { ...x, mainText: '', branchText: '' } : x;

  const p = (c: OperationCall, name: string): string => c.path?.[name] ?? '';
  const q = (c: OperationCall) => c.query ?? {};
  const body = <T>(c: OperationCall): T => (c.body ?? {}) as T;

  const guardMemory = (ws: string, id: string): OperationResult<never> | undefined => {
    const m = store.data.memories.find((x) => x.id === id && x.workspace_id === ws);
    if (!m || hidden(m)) return notFound('The memory');
    if (isRedacted(m)) return fail(409, 'MEMORY_REDACTED', 'The record was redacted by its owner.');
    return undefined;
  };

  const handlers: Record<string, (c: OperationCall) => OperationResult> = {
    health: () => ok(store.data.health),
    status: () => ok(store.data.storage),
    privacy_state: () => store.privacyState(),
    me: () => {
      const id = restricted ? READER_ID : OWNER_ID;
      return ok(store.data.principals.find((x) => x.id === id));
    },
    list_workspaces: () => {
      const all = store.listWorkspaces();
      if (!restricted || !all.ok) return all;
      return ok({
        items: all.data.items.filter((w) => w.id === RESTRICTED_WORKSPACE_ID),
      });
    },
    list_projects: (c) => {
      const r = store.listProjects(p(c, 'workspace_id'));
      if (!restricted || !r.ok) return r;
      return ok({ items: r.data.items.filter((x) => !isHiddenProject(x.id)) });
    },
    list_memories: (c) => {
      const qq = q(c);
      if (isHiddenProject(str(qq.project_id))) return notFound('The project');
      const r = store.listMemories(
        p(c, 'workspace_id'),
        {
          project_id: str(qq.project_id),
          status: str(qq.status),
          kind: str(qq.kind),
          validity: str(qq.validity),
          pinned: bool(qq.pinned),
          text: str(qq.q),
        },
        { cursor: str(qq.cursor) ?? null, limit: num(qq.limit) ?? null },
        // a word typed into the filter must not reveal whether a redacted memory's content contains it
        isRedacted,
        // hidden records leave the set BEFORE paging: they never shorten a page or shape a cursor
        (m) => !hidden(m),
      );
      if (!r.ok) return r;
      return ok({
        items: r.data.items.map(mask),
        next_cursor: r.data.next_cursor,
      });
    },
    get_memory: (c) => {
      const ws = p(c, 'workspace_id');
      const id = p(c, 'memory_id');
      const m = store.data.memories.find((x) => x.id === id && x.workspace_id === ws);
      if (m && hidden(m)) return notFound('The memory');
      if (m && isRedacted(m))
        return fail(409, 'MEMORY_REDACTED', 'The record was redacted by its owner.');
      return store.getMemory(ws, id);
    },
    memory_history: (c) =>
      guardMemory(p(c, 'workspace_id'), p(c, 'memory_id')) ??
      store.memoryHistory(p(c, 'workspace_id'), p(c, 'memory_id')),
    list_evidence: (c) =>
      guardMemory(p(c, 'workspace_id'), p(c, 'memory_id')) ??
      store.listEvidence(p(c, 'workspace_id'), p(c, 'memory_id')),
    list_relations: (c) => {
      const ws = p(c, 'workspace_id');
      const r = store.listRelations(ws, { memoryId: str(q(c).memory_id) });
      if (!r.ok || !restricted) return r;
      return ok({
        items: r.data.items.filter((x) => !hiddenMemoryId(ws, x.src) && !hiddenMemoryId(ws, x.dst)),
      });
    },
    add_relation: (c) => {
      const b = body<{ src: string; dst: string; kind: string }>(c);
      return store.addRelation(p(c, 'workspace_id'), b, c.idempotencyKey);
    },
    search: (c) => store.search(p(c, 'workspace_id'), body(c), (m) => hidden(m) || isRedacted(m)),
    list_commits: (c) => {
      const ws = p(c, 'workspace_id');
      const qq = q(c);
      const r = store.listCommits(
        ws,
        { cursor: str(qq.cursor) ?? null, limit: num(qq.limit) ?? null },
        str(qq.memory_id),
        // hidden commits leave the set BEFORE paging (see list_memories)
        (x) =>
          !hiddenCommit(
            x.changes.map((ch) => ch.memory_id),
            ws,
          ),
      );
      if (!r.ok) return r;
      return ok({
        items: r.data.items.map(maskCommitMessage),
        next_cursor: r.data.next_cursor,
      });
    },
    show_commit: (c) => {
      const r = store.showCommit(p(c, 'workspace_id'), p(c, 'commit_ref'));
      if (
        r.ok &&
        hiddenCommit(
          r.data.changes.map((ch) => ch.memory_id),
          p(c, 'workspace_id'),
        )
      )
        return notFound('The commit');
      return r.ok ? ok(maskCommitMessage(r.data)) : r;
    },
    diff_commit: (c) => {
      const r = store.diffCommit(p(c, 'workspace_id'), p(c, 'commit_ref'));
      if (!r.ok) return r;
      if (
        hiddenCommit(
          r.data.commit.changes.map((ch) => ch.memory_id),
          p(c, 'workspace_id'),
        )
      )
        return notFound('The commit');
      // a redacted memory's diff is withheld, not blanked
      return ok({
        ...r.data,
        commit: maskCommitMessage(r.data.commit),
        memories: r.data.memories.filter((d) => {
          const m = store.data.memories.find((x) => x.id === d.memory_id);
          return !(m && isRedacted(m));
        }),
      });
    },
    diff_revisions: (c) => {
      const g = guardMemory(p(c, 'workspace_id'), p(c, 'memory_id'));
      if (g) return g;
      return store.diffRevisions(
        p(c, 'workspace_id'),
        p(c, 'memory_id'),
        num(q(c).from) ?? 1,
        num(q(c).to) ?? 2,
      );
    },
    update_memory: (c) => {
      const ws = p(c, 'workspace_id');
      const id = p(c, 'memory_id');
      const g = guardMemory(ws, id);
      if (g) return g;
      const b = body<MemoryPatch & { expected_revision?: number }>(c);
      if (typeof b.expected_revision !== 'number')
        return fail(400, 'INVALID_ARGUMENT', 'expected_revision is required.', {
          field: 'expected_revision',
        });
      if (conflictArmed) {
        conflictArmed = false;
        store.simulateConcurrentEdit(ws, id);
      }
      const { expected_revision, ...patch } = b;
      return store.updateMemory(ws, id, expected_revision, patch, c.idempotencyKey);
    },
    create_memory: (c) => {
      const b = body<MemoryPatch & { title: string; project_id?: string | null }>(c);
      if (isHiddenProject(b.project_id)) return notFound('The project');
      return store.createMemory(p(c, 'workspace_id'), b, c.idempotencyKey);
    },
    archive_memory: (c) => {
      const ws = p(c, 'workspace_id');
      const id = p(c, 'memory_id');
      const g = guardMemory(ws, id);
      if (g) return g;
      const b = body<{ expected_revision?: number; message?: string | null }>(c);
      if (typeof b.expected_revision !== 'number')
        return fail(400, 'INVALID_ARGUMENT', 'expected_revision is required.', {
          field: 'expected_revision',
        });
      if (conflictArmed) {
        conflictArmed = false;
        store.simulateConcurrentEdit(ws, id);
      }
      return store.archiveMemory(ws, id, b.expected_revision, b.message, c.idempotencyKey);
    },
    impact: (c) => {
      const g = guardMemory(p(c, 'workspace_id'), p(c, 'memory_id'));
      if (g) return g;
      const r = store.impact(
        p(c, 'workspace_id'),
        p(c, 'memory_id'),
        body<{ proposal?: string }>(c).proposal ?? 'update',
      );
      return r.ok ? ok(maskImpact(p(c, 'workspace_id'), r.data)) : r;
    },
    list_sessions: (c) => {
      // hidden sessions leave the set BEFORE the limit is applied (see list_memories)
      return store.listSessions(
        p(c, 'workspace_id'),
        { limit: num(q(c).limit) ?? null },
        (s) => !isHiddenProject(s.project_id),
      );
    },
    get_session: (c) => {
      const r = store.getSession(p(c, 'workspace_id'), p(c, 'session_id'));
      return r.ok && isHiddenProject(r.data.project_id) ? notFound('The session') : r;
    },
    create_session: (c) => store.createSession(p(c, 'workspace_id'), body(c)),
    end_session: (c) => store.endSession(p(c, 'workspace_id'), p(c, 'session_id')),
    list_checkpoints: (c) => {
      const r = store.listCheckpoints(p(c, 'workspace_id'), str(q(c).session_id));
      if (!r.ok || !restricted) return r;
      return ok({
        items: r.data.items.filter((x) => !isHiddenProject(x.project_id)),
      });
    },
    get_checkpoint: (c) => {
      const r = store.getCheckpoint(p(c, 'workspace_id'), p(c, 'checkpoint_id'));
      return r.ok && isHiddenProject(r.data.project_id) ? notFound('The checkpoint') : r;
    },
    create_checkpoint: (c) => store.createCheckpoint(p(c, 'workspace_id'), body(c)),
    compile_context: (c) =>
      store.compileContext(p(c, 'workspace_id'), body(c), (m) => hidden(m) || isRedacted(m)),
    get_receipt: (c) => {
      const r = store.getReceipt(p(c, 'workspace_id'), p(c, 'context_id'));
      if (!r.ok) return r;
      if (isHiddenProject(r.data.receipt.project_id)) return notFound('The context');
      return ok(maskReceipt(p(c, 'workspace_id'), r.data.receipt, r.data.text).receipt);
    },
    replay_context: (c) => {
      const r = store.getReceipt(p(c, 'workspace_id'), p(c, 'context_id'));
      if (!r.ok) return r;
      if (isHiddenProject(r.data.receipt.project_id)) return notFound('The context');
      const m = maskReceipt(p(c, 'workspace_id'), r.data.receipt, r.data.text);
      return ok({ context_id: m.receipt.context_id, text: m.text });
    },
    list_consents: () => store.listConsents(),
    operation_status: (c) => store.operationStatus(p(c, 'workspace_id'), p(c, 'operation_id')),
    backup: () => store.createBackup(),
    indexing_status: () =>
      ok({
        enabled: true,
        state: 'idle',
        space_id: store.data.spaces[0]?.id ?? null,
        model: store.data.spaces[0]?.model ?? null,
        pending: 0,
        claimed: 0,
        failed: 0,
        stored: store.data.memories.length,
        obsolete: 0,
        batches: 0,
        loads: 0,
        unloads: 0,
        lease_lost: 0,
        reasons: [],
      }),

    // ---- prototype-only
    'proto.list_principals': () => ok({ items: store.data.principals }),
    'proto.list_activity': (c) => {
      const ws = p(c, 'workspace_id');
      const qq = q(c);
      const commitOf = (a: { kind: string; subjectId: string }) =>
        a.kind === 'commit'
          ? store.data.commits.find((x) => x.commit.commit_id === a.subjectId)
          : undefined;
      const r = store.listActivity(
        ws,
        { cursor: str(qq.cursor) ?? null, limit: num(qq.limit) ?? null },
        // hidden entries leave the set BEFORE paging (see list_memories)
        (a) => {
          if (!restricted) return true;
          const cm = commitOf(a);
          if (cm)
            return !hiddenCommit(
              cm.changes.map((ch) => ch.memory_id),
              ws,
            );
          // session and checkpoint entries name the project's task and client: hidden with the project
          if (a.kind === 'session_start' || a.kind === 'session_end')
            return !isHiddenProject(
              store.data.sessions.find((s) => s.id === a.subjectId)?.project_id,
            );
          if (a.kind === 'checkpoint')
            return !isHiddenProject(
              store.data.checkpoints.find((x) => x.id === a.subjectId)?.project_id,
            );
          return true;
        },
      );
      if (!r.ok) return r;
      return ok({
        items: r.data.items.map((a) => {
          const cm = commitOf(a);
          return cm && touchesRedacted(cm.changes) ? { ...a, title: REDACTED_COMMIT_MESSAGE } : a;
        }),
        next_cursor: r.data.next_cursor,
      });
    },
    'proto.list_operations': (c) => store.listOperations(p(c, 'workspace_id')),
    'proto.reconcile_operation': (c) =>
      store.reconcileOperation(p(c, 'workspace_id'), p(c, 'operation_id')),
    'proto.list_session_events': (c) => {
      const session = store.data.sessions.find((s) => s.id === p(c, 'session_id'));
      if (session && isHiddenProject(session.project_id)) return notFound('The session');
      // a session of a workspace the caller cannot read is not visible either
      const sessionWs = store.data.projects.find((x) => x.id === session?.project_id)?.workspace_id;
      if (restricted && sessionWs !== RESTRICTED_WORKSPACE_ID) return notFound('The session');
      return store.listSessionEvents(p(c, 'session_id'));
    },
    'proto.list_receipts': (c) => {
      const ws = p(c, 'workspace_id');
      const r = store.listReceipts(ws, str(q(c).session_id));
      if (!r.ok) return r;
      return ok({
        items: r.data.items
          .filter((x) => !isHiddenProject(x.project_id))
          .map((x) => maskReceipt(ws, x, store.data.compiledText[x.context_id] ?? '').receipt),
      });
    },
    'proto.list_agents': () => ok({ items: store.data.agents }),
    'proto.set_agent_connected': (c) =>
      store.setAgentConnected(p(c, 'agent_id'), body<{ connected: boolean }>(c).connected),
    'proto.list_branches': (c) => {
      const ws = p(c, 'workspace_id');
      // changed memories: hidden ones are removed (as if absent); redacted ones keep their id like every masked record
      return ok({
        items: store.data.branches
          .filter((b) => b.workspaceId === ws)
          .map((b) => ({
            ...b,
            changedMemoryIds: b.changedMemoryIds.filter((id) => !hiddenId(ws, id)),
          })),
      });
    },
    'proto.list_conflicts': (c) =>
      ok({
        items: store.data.conflicts
          .filter(
            (x) =>
              x.workspaceId === p(c, 'workspace_id') && !hiddenId(p(c, 'workspace_id'), x.memoryId),
          )
          .map(maskConflict),
      }),
    'proto.resolve_conflict': (c) => {
      const r = store.resolveConflict(
        p(c, 'conflict_id'),
        body<{ resolution: 'main' | 'branch' }>(c).resolution,
      );
      return r.ok ? ok(maskConflict(r.data)) : r;
    },
    'proto.merge_branch': (c) => store.mergeBranch(p(c, 'branch_id')),
    'proto.list_backups': () => ok({ items: store.data.backups }),
    'proto.verify_backup': (c) => store.verifyBackup(p(c, 'backup_id')),
    'proto.list_checks': () => ok({ items: store.data.checks }),
    'proto.list_index_spaces': () => ok({ items: store.data.spaces }),
    'proto.get_settings': () => ok(store.data.settings),
    'proto.set_settings': (c) => store.setSettings(body(c)),
  };

  const wrap =
    (operationId: string, run: (c: OperationCall) => OperationResult): MockHandler =>
    async (call) => {
      const kind: Kind = KIND[operationId] ?? 'read';
      const isWrite = kind === 'write' || kind === 'admin-write';

      if (scenario === 'loading') {
        const completed = await sleep(delayMs, call.signal);
        if (!completed) return fail(0, 'ABORTED', 'The request was cancelled.');
      }

      if (operationId === 'privacy_state') {
        const wait = PRIVACY_SIGNAL_DELAY_MS[store.privacySignal];
        if (wait !== undefined && !(await sleep(wait, call.signal)))
          return fail(0, 'ABORTED', 'The request was cancelled.');
      }

      if (restricted) {
        const ws = call.path?.workspace_id;
        if (ws !== undefined && ws !== RESTRICTED_WORKSPACE_ID) return notFound('The workspace');
        if (kind === 'admin-read' || kind === 'admin-write' || isWrite)
          return fail(403, 'FORBIDDEN', 'You are not permitted to do this.');
      }

      if (scenario === 'error' && !ERROR_EXEMPT.has(operationId)) {
        if (isWrite) {
          if (!writeFailed.has(operationId)) {
            writeFailed.add(operationId);
            // outcome unknown by contract; in the demo nothing was applied, so a retry with the same key is safe
            return fail(
              504,
              'TIMEOUT',
              'No acknowledgement in time; the write may not have been applied.',
            );
          }
        } else {
          const n = readFailures.get(operationId) ?? 0;
          if (n < MAX_READ_RETRIES + 1) {
            readFailures.set(operationId, n + 1);
            return fail(500, 'INTERNAL', 'An unexpected failure happened in the demo daemon.');
          }
        }
      }
      return run(call);
    };

  const wired: Record<string, MockHandler> = {};
  for (const [id, fn] of Object.entries(handlers)) wired[id] = wrap(id, fn);

  return new MockPlatformAdapter({
    handlers: wired,
    systemTheme: options.systemTheme ?? 'light',
    systemLocale: options.systemLocale ?? 'en',
    ...(scenario === 'disconnected'
      ? {
          connection: {
            state: 'unavailable' as const,
            reason: 'not_running' as const,
          },
        }
      : {}),
  });
}

export { DEMO_NOW };
