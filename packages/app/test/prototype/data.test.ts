import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MAX_READ_RETRIES } from '@kaiwen-technologies/api-client';
import type { Memory } from '@kaiwen-technologies/api-client';
import {
  CATALOGUE_OPERATIONS,
  DemoStore,
  PROTOTYPE_OPERATION_IDS,
  PROTO_OPERATIONS,
  REDACTED_COMMIT_MESSAGE,
  RESTRICTED_HIDDEN_PROJECT_ID,
  RESTRICTED_WORKSPACE_ID,
  WS,
  buildFixtures,
  createPrototypeAdapter,
  isRedactedMemory,
  type ScenarioId,
} from '../../src/prototype/data';

const catalogue = JSON.parse(
  readFileSync(join(__dirname, '../../../../contracts/api-catalogue.json'), 'utf8'),
) as { operations: { operation_id: string }[] };

const call = (
  adapter: ReturnType<typeof createPrototypeAdapter>,
  operationId: string,
  extra = {},
) => adapter.call({ operationId, ...extra });
const ws = { workspace_id: WS.acme };

describe('fixtures', () => {
  const f = buildFixtures();

  it('is deterministic and has the documented size', () => {
    expect(buildFixtures()).toEqual(f);
    expect(f.workspaces).toHaveLength(3);
    expect(f.projects).toHaveLength(6);
    expect(f.memories).toHaveLength(120);
    expect(f.memories.filter((m) => m.pinned).length).toBeGreaterThan(3);
    expect(f.memories.filter((m) => m.status === 'archived').length).toBeGreaterThan(5);
    expect(f.redactedMemoryIds.length).toBeGreaterThan(3);
    expect(new Set(f.memories.map((m) => m.kind)).size).toBeGreaterThanOrEqual(6);
    expect(f.agents.map((a) => a.integration)).toEqual(['supported', 'supported', 'planned']);
    expect(f.agents.every((a) => a.runtimeVerified === false)).toBe(true);
    expect(f.operations.filter((o) => o.state === 'unknown')).toHaveLength(1);
  });

  it('uses unique ids and keeps every reference pointing at an existing record', () => {
    const unique = (ids: string[]) => expect(new Set(ids).size).toBe(ids.length);
    unique(f.memories.map((m) => m.id));
    unique(f.commits.map((c) => c.commit.commit_id));
    unique(f.relations.map((r) => r.id));
    unique(f.evidence.map((e) => e.id));
    unique(f.sessions.map((s) => s.id));
    unique(f.checkpoints.map((c) => c.id));
    unique(f.receipts.map((r) => r.context_id));
    const memories = new Map(f.memories.map((m) => [m.id, m] as const));
    const projects = new Map(f.projects.map((p) => [p.id, p] as const));
    const workspaces = new Set(f.workspaces.map((w) => w.id));
    const principals = new Set(f.principals.map((p) => p.id));
    const commits = new Set(f.commits.map((c) => c.commit.commit_id));
    for (const p of f.projects) expect(workspaces.has(p.workspace_id)).toBe(true);
    for (const m of f.memories) {
      expect(workspaces.has(m.workspace_id)).toBe(true);
      expect(projects.get(m.project_id!)?.workspace_id).toBe(m.workspace_id);
      expect(principals.has(m.author)).toBe(true);
      expect(commits.has(m.commit_id)).toBe(true);
      const revs = f.revisions[m.id]!;
      expect(revs.map((r) => r.revision)).toEqual(revs.map((_, i) => i + 1));
      expect(revs[revs.length - 1]!.revision).toBe(m.revision);
      expect(m.evidence_summary?.total).toBe(f.evidence.filter((e) => e.memory_id === m.id).length);
    }
    for (const r of f.relations) {
      expect(memories.get(r.src)?.workspace_id).toBe(r.workspace_id);
      expect(memories.get(r.dst)?.workspace_id).toBe(r.workspace_id);
      expect(r.src).not.toBe(r.dst);
      expect(commits.has(r.created_commit_id)).toBe(true);
    }
    for (const e of f.evidence) {
      const m = memories.get(e.memory_id)!;
      expect(m).toBeDefined();
      expect(e.revision).toBeLessThanOrEqual(m.revision);
      expect(commits.has(e.commit_id)).toBe(true);
    }
    for (const c of f.commits) {
      expect(workspaces.has(c.commit.workspace_id)).toBe(true);
      for (const ch of c.changes) expect(memories.has(ch.memory_id)).toBe(true);
    }
    const sessionIds = new Set(f.sessions.map((s) => s.id));
    for (const s of f.sessions) expect(projects.has(s.project_id!)).toBe(true);
    for (const c of f.checkpoints) {
      expect(sessionIds.has(c.session_id)).toBe(true);
      for (const ref of [...c.decisions, ...c.references])
        expect(memories.has(ref.memory_id)).toBe(true);
    }
    for (const ev of f.sessionEvents) expect(sessionIds.has(ev.sessionId)).toBe(true);
    for (const r of f.receipts) {
      expect(sessionIds.has(r.session_id)).toBe(true);
      for (const it of r.items) expect(memories.has(it.memory_id)).toBe(true);
      for (const ex of r.exclusions) expect(memories.has(ex.memory_id)).toBe(true);
      expect(f.compiledText[r.context_id]).toBeTruthy();
    }
    const branchIds = new Set(f.branches.map((b) => b.id));
    for (const b of f.branches) {
      expect(commits.has(b.baseCommitId)).toBe(true);
      expect(commits.has(b.headCommitId)).toBe(true);
      for (const id of b.changedMemoryIds) expect(memories.has(id)).toBe(true);
    }
    for (const c of f.conflicts) {
      expect(branchIds.has(c.branchId)).toBe(true);
      expect(memories.has(c.memoryId)).toBe(true);
    }
    for (const id of f.redactedMemoryIds) expect(memories.has(id)).toBe(true);
    for (const a of f.activity) expect(workspaces.has(a.workspaceId)).toBe(true);
    for (const o of f.operations) expect(workspaces.has(o.workspaceId)).toBe(true);
  });

  it('keeps depends_on edges acyclic and commit chains linear per workspace', () => {
    const edges = f.relations.filter((r) => r.kind === 'depends_on' && !r.removed_at);
    const next = new Map<string, string[]>();
    for (const e of edges) next.set(e.src, [...(next.get(e.src) ?? []), e.dst]);
    const visiting = new Set<string>();
    const done = new Set<string>();
    const visit = (id: string): void => {
      if (done.has(id)) return;
      expect(visiting.has(id), `cycle through ${id}`).toBe(false);
      visiting.add(id);
      for (const n of next.get(id) ?? []) visit(n);
      visiting.delete(id);
      done.add(id);
    };
    for (const id of next.keys()) visit(id);
    for (const w of f.workspaces) {
      const chain = f.commits.filter((c) => c.commit.workspace_id === w.id).map((c) => c.commit);
      chain.forEach((c, i) => expect(c.seq).toBe(i + 1));
      chain.forEach((c, i) =>
        expect(c.parent_commit_id).toBe(i === 0 ? undefined : chain[i - 1]!.commit_id),
      );
    }
  });

  it('is obviously synthetic: no e-mail addresses, no web addresses', () => {
    const text = JSON.stringify(f);
    expect(text).not.toMatch(/[\w.-]+@[\w-]+\.[a-z]{2,}/i);
    expect(text).not.toMatch(/https?:\/\//i);
  });
});

describe('DemoStore', () => {
  it('rejects a stale expected revision with the current revision and changes nothing', () => {
    const store = new DemoStore();
    const m = { ...store.data.memories[0]! };
    const before = JSON.stringify(store.data.memories[0]);
    const r = store.updateMemory(m.workspace_id, m.id, m.revision - 1, { title: 'Changed' });
    expect(r).toMatchObject({
      ok: false,
      status: 409,
      error: { code: 'CONFLICT', expectedRevision: m.revision - 1, currentRevision: m.revision },
    });
    expect(JSON.stringify(store.data.memories[0])).toBe(before);
  });

  it('updates with the right revision, creating one commit and a new revision', () => {
    const store = new DemoStore();
    const m = { ...store.data.memories[0]! };
    const commits = store.data.commits.length;
    const r = store.updateMemory(
      m.workspace_id,
      m.id,
      m.revision,
      { title: 'Changed title' },
      'k1',
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.memory).toMatchObject({ title: 'Changed title', revision: m.revision + 1 });
    expect(r.data.replayed).toBe(false);
    expect(store.data.commits).toHaveLength(commits + 1);
    expect(store.data.revisions[m.id]!.at(-1)!.revision).toBe(m.revision + 1);
  });

  it('replays an idempotent write without a second revision, and refuses a different request on the same key', () => {
    const store = new DemoStore();
    const m = { ...store.data.memories[1]! };
    const first = store.updateMemory(m.workspace_id, m.id, m.revision, { importance: 99 }, 'same');
    const commits = store.data.commits.length;
    // the replay carries the OLD expected revision on purpose: the key decides, not the revision
    const again = store.updateMemory(m.workspace_id, m.id, m.revision, { importance: 99 }, 'same');
    expect(first.ok && again.ok).toBe(true);
    if (!first.ok || !again.ok) return;
    expect(again.data.replayed).toBe(true);
    expect(again.data.memory.revision).toBe(first.data.memory.revision);
    expect(store.data.commits).toHaveLength(commits);
    const other = store.updateMemory(m.workspace_id, m.id, m.revision, { importance: 5 }, 'same');
    expect(other).toMatchObject({
      ok: false,
      status: 422,
      error: { code: 'IDEMPOTENCY_MISMATCH' },
    });
  });

  it('creates and archives memories with revision checks and validation', () => {
    const store = new DemoStore();
    const bad = store.createMemory(WS.acme, { title: '   ' });
    expect(bad).toMatchObject({ ok: false, error: { code: 'INVALID_ARGUMENT', field: 'title' } });
    const created = store.createMemory(
      WS.acme,
      { title: 'New demo memory', project_id: 'prj_billing' },
      'c1',
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const id = created.data.memory.id;
    expect(
      store.createMemory(WS.acme, { title: 'New demo memory', project_id: 'prj_billing' }, 'c1'),
    ).toMatchObject({
      ok: true,
      data: { replayed: true, memory: { id } },
    });
    expect(store.data.memories.filter((m) => m.title === 'New demo memory')).toHaveLength(1);
    expect(store.archiveMemory(WS.acme, id, 7)).toMatchObject({
      ok: false,
      error: { code: 'CONFLICT', currentRevision: 1 },
    });
    const archived = store.archiveMemory(WS.acme, id, 1);
    expect(archived).toMatchObject({
      ok: true,
      data: { memory: { status: 'archived', revision: 2 } },
    });
    expect(store.updateMemory(WS.acme, id, 2, { title: 'x' })).toMatchObject({
      ok: false,
      error: { code: 'INVALID_ARGUMENT' },
    });
  });

  it('reset returns exactly the starting data, repeatedly', () => {
    const store = new DemoStore();
    const start = JSON.stringify(store.data);
    const m = { ...store.data.memories[2]! };
    store.updateMemory(m.workspace_id, m.id, m.revision, { title: 'Edited' }, 'r1');
    store.createMemory(WS.lab, { title: 'Another' });
    expect(JSON.stringify(store.data)).not.toBe(start);
    store.reset();
    expect(JSON.stringify(store.data)).toBe(start);
    // the idempotency memory is gone too: the same key is a fresh write again
    const again = store.updateMemory(m.workspace_id, m.id, m.revision, { title: 'Edited' }, 'r1');
    expect(again).toMatchObject({ ok: true, data: { replayed: false } });
    store.reset();
    expect(JSON.stringify(store.data)).toBe(start);
  });

  it('pages with bounded cursors that only work for the same query', () => {
    const store = new DemoStore();
    expect(store.listMemories(WS.acme, {}, { limit: 0 })).toMatchObject({
      ok: false,
      error: { code: 'INVALID_ARGUMENT' },
    });
    expect(store.listMemories(WS.acme, {}, { limit: 201 })).toMatchObject({
      ok: false,
      error: { code: 'INVALID_ARGUMENT' },
    });
    const seen: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const r = store.listMemories(WS.acme, {}, { limit: 25, cursor });
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(r.data.items.length).toBeLessThanOrEqual(25);
      seen.push(...r.data.items.map((m) => m.id));
      cursor = r.data.next_cursor;
      pages += 1;
    } while (cursor);
    expect(pages).toBe(3);
    expect(seen).toHaveLength(60);
    expect(new Set(seen).size).toBe(60);
    const first = store.listMemories(WS.acme, {}, { limit: 10 });
    if (!first.ok) return;
    expect(
      store.listMemories(
        WS.acme,
        { kind: 'decision' },
        { limit: 10, cursor: first.data.next_cursor },
      ),
    ).toMatchObject({
      ok: false,
      error: { code: 'INVALID_ARGUMENT', field: 'cursor' },
    });
  });

  it('searches with ranked, paged hits and rejects an empty query', () => {
    const store = new DemoStore();
    expect(store.search(WS.acme, { query: '  ' })).toMatchObject({
      ok: false,
      error: { field: 'query' },
    });
    const r = store.search(WS.acme, { query: 'invoice rounding' });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.items.length).toBeGreaterThan(0);
    expect(r.data.items[0]!.memory.title.toLowerCase()).toContain('invoice rounding');
    const scores = r.data.items.map((h) => h.score);
    expect(scores).toEqual([...scores].sort((a, b) => b - a));
  });

  it('the empty dataset keeps the structure but holds no memories, and reset can switch back', () => {
    const store = new DemoStore();
    store.reset('empty');
    expect(store.data.workspaces).toHaveLength(3);
    expect(store.data.memories).toHaveLength(0);
    expect(store.listMemories(WS.acme)).toMatchObject({
      ok: true,
      data: { items: [], next_cursor: null },
    });
    store.reset('normal');
    expect(store.data.memories).toHaveLength(120);
  });
});

describe('prototype adapter', () => {
  const adapterFor = (scenario: ScenarioId, store = new DemoStore()) =>
    createPrototypeAdapter(store, scenario, { delayMs: 0 });

  it('only serves catalogue operation ids that exist in the catalogue; the rest are prefixed proto.', () => {
    const ids = new Set(catalogue.operations.map((o) => o.operation_id));
    for (const id of CATALOGUE_OPERATIONS) expect(ids.has(id), id).toBe(true);
    for (const id of PROTO_OPERATIONS) expect(id.startsWith('proto.')).toBe(true);
    expect(PROTOTYPE_OPERATION_IDS.length).toBe(
      CATALOGUE_OPERATIONS.length + PROTO_OPERATIONS.length,
    );
  });

  it('answers every served operation without throwing in the normal scenario', async () => {
    const adapter = adapterFor('normal');
    const path = {
      workspace_id: WS.acme,
      memory_id: 'mem_acme_001',
      commit_ref: 'cmt_acme_0001',
      session_id: 'ses_001',
      checkpoint_id: 'chk_001',
      context_id: 'ctx_001',
      operation_id: 'op_001',
      agent_id: 'agt_claude',
      branch_id: 'brn_001',
      conflict_id: 'cfl_001',
      backup_id: 'bak_005',
    };
    for (const id of PROTOTYPE_OPERATION_IDS) {
      if (
        id.includes('set_') ||
        id.includes('reconcile') ||
        id.includes('merge') ||
        id.includes('resolve') ||
        id.includes('verify') ||
        id === 'backup'
      )
        continue;
      const r = await adapter.call({
        operationId: id,
        path,
        query: { from: '1', to: '1' },
        body: {
          query: 'invoice',
          session_id: 'ses_001',
          proposal: 'update',
          src: 'mem_acme_001',
          dst: 'mem_acme_002',
          kind: 'related_to',
        },
      });
      expect(r.status, id).not.toBe(404);
      expect(r.ok || r.error.code !== 'NOT_FOUND' || id === 'get_checkpoint', id).toBe(true);
    }
  });

  it('disconnected: every call answers DAEMON_UNAVAILABLE', async () => {
    const r = await call(adapterFor('disconnected'), 'list_workspaces');
    expect(r).toMatchObject({ ok: false, status: 503, error: { code: 'DAEMON_UNAVAILABLE' } });
    expect(await adapterFor('disconnected').getConnection()).toMatchObject({
      state: 'unavailable',
    });
  });

  it('restricted: one workspace is visible, hidden records are absent and uncounted, writes are refused', async () => {
    const store = new DemoStore();
    const adapter = adapterFor('restricted', store);
    const list = await call(adapter, 'list_workspaces');
    expect(list).toMatchObject({ ok: true, data: { items: [{ id: RESTRICTED_WORKSPACE_ID }] } });
    expect(await call(adapter, 'list_memories', { path: ws })).toMatchObject({
      ok: false,
      status: 404,
      error: { code: 'NOT_FOUND' },
    });
    const labPath = { workspace_id: RESTRICTED_WORKSPACE_ID };
    const projects = await call(adapter, 'list_projects', { path: labPath });
    expect(JSON.stringify(projects)).not.toContain(RESTRICTED_HIDDEN_PROJECT_ID);
    const memories = await call(adapter, 'list_memories', { path: labPath, query: { limit: 200 } });
    expect(memories.ok).toBe(true);
    if (!memories.ok) return;
    const data = memories.data as { items: Memory[]; total?: number };
    expect(data.items.some((m) => m.project_id === RESTRICTED_HIDDEN_PROJECT_ID)).toBe(false);
    expect(data).not.toHaveProperty('total');
    const visibleCount = store.data.memories.filter(
      (m) =>
        m.workspace_id === RESTRICTED_WORKSPACE_ID && m.project_id !== RESTRICTED_HIDDEN_PROJECT_ID,
    ).length;
    expect(data.items).toHaveLength(visibleCount);
    const hiddenId = store.data.memories.find(
      (m) => m.project_id === RESTRICTED_HIDDEN_PROJECT_ID,
    )!.id;
    expect(
      await call(adapter, 'get_memory', { path: { ...labPath, memory_id: hiddenId } }),
    ).toMatchObject({ ok: false, status: 404 });
    expect(
      await call(adapter, 'update_memory', {
        path: { ...labPath, memory_id: data.items[0]!.id },
        body: { expected_revision: 1, title: 'x' },
      }),
    ).toMatchObject({ ok: false, status: 403, error: { code: 'FORBIDDEN' } });
    expect(await call(adapter, 'list_consents')).toMatchObject({ ok: false, status: 403 });
    expect(await call(adapter, 'proto.list_agents')).toMatchObject({ ok: false, status: 403 });
  });

  it('conflict: the next save conflicts for a real reason, the one after succeeds', async () => {
    const store = new DemoStore();
    const adapter = adapterFor('conflict', store);
    const m = { ...store.data.memories[0]! };
    const path = { workspace_id: m.workspace_id, memory_id: m.id };
    const first = await call(adapter, 'update_memory', {
      path,
      body: { expected_revision: m.revision, title: 'Mine' },
      idempotencyKey: 'a',
    });
    expect(first).toMatchObject({
      ok: false,
      status: 409,
      error: { code: 'CONFLICT', expectedRevision: m.revision, currentRevision: m.revision + 1 },
    });
    const second = await call(adapter, 'update_memory', {
      path,
      body: { expected_revision: m.revision + 1, title: 'Mine' },
      idempotencyKey: 'b',
    });
    expect(second.ok).toBe(true);
  });

  it('error: each read fails until the retry budget is spent; a write fails once with an unknown outcome and replays safely', async () => {
    const store = new DemoStore();
    const adapter = adapterFor('error', store);
    for (let i = 0; i < MAX_READ_RETRIES + 1; i++)
      expect(await call(adapter, 'list_memories', { path: ws })).toMatchObject({
        ok: false,
        status: 500,
        error: { code: 'INTERNAL' },
      });
    expect((await call(adapter, 'list_memories', { path: ws })).ok).toBe(true);
    // the shell stays usable
    expect((await call(adapter, 'list_workspaces')).ok).toBe(true);
    const m = { ...store.data.memories[3]! };
    const req = {
      path: { workspace_id: m.workspace_id, memory_id: m.id },
      body: { expected_revision: m.revision, title: 'Retry me' },
      idempotencyKey: 'same-key',
    };
    expect(await call(adapter, 'update_memory', req)).toMatchObject({
      ok: false,
      status: 504,
      error: { code: 'TIMEOUT' },
    });
    expect(store.data.memories[3]!.revision).toBe(m.revision);
    expect(await call(adapter, 'update_memory', req)).toMatchObject({
      ok: true,
      data: { replayed: false },
    });
    expect(await call(adapter, 'update_memory', req)).toMatchObject({
      ok: true,
      data: { replayed: true },
    });
    expect(store.data.memories[3]!.revision).toBe(m.revision + 1);
  });

  it('redacted: a redacted project loses content; the record answers MEMORY_REDACTED and is absent from search and context', async () => {
    const store = new DemoStore();
    const adapter = adapterFor('redacted', store);
    const redacted = store.data.memories.find((m) => m.project_id === 'prj_portal')!;
    expect(
      await call(adapter, 'get_memory', {
        path: { workspace_id: redacted.workspace_id, memory_id: redacted.id },
      }),
    ).toMatchObject({ ok: false, status: 409, error: { code: 'MEMORY_REDACTED' } });
    const list = await call(adapter, 'list_memories', {
      path: ws,
      query: { project_id: 'prj_portal' },
    });
    expect(list.ok).toBe(true);
    if (!list.ok) return;
    const items = (list.data as { items: Memory[] }).items;
    expect(items.length).toBeGreaterThan(0);
    expect(items.every((m) => isRedactedMemory(m) && m.content === '' && m.title === '')).toBe(
      true,
    );
    const hits = await call(adapter, 'search', { path: ws, body: { query: 'login wording' } });
    expect(JSON.stringify(hits)).not.toContain('login wording');
    // the same record in the normal scenario is readable
    const normal = await call(adapterFor('normal', store), 'get_memory', {
      path: { workspace_id: redacted.workspace_id, memory_id: redacted.id },
    });
    expect(
      normal.ok ||
        (normal.error.code === 'MEMORY_REDACTED' &&
          store.data.redactedMemoryIds.includes(redacted.id)),
    ).toBe(true);
  });

  it('redacted: no commit or activity answer carries the title of a redacted memory', async () => {
    const store = new DemoStore();
    // the prototype keeps every memory title in fixture commit messages ("update memory: <title>")
    const touching = store.data.commits.filter((c) =>
      c.changes.some((ch) => store.data.redactedMemoryIds.includes(ch.memory_id)),
    );
    expect(touching.length).toBeGreaterThan(0);
    const titles = new Set<string>();
    for (const c of touching) {
      for (const ch of c.changes) {
        const m = store.data.memories.find((x) => x.id === ch.memory_id);
        if (m && store.data.redactedMemoryIds.includes(m.id)) {
          const original = c.commit.message.replace(/^[^:]*:\s*/, '');
          if (original) titles.add(original);
        }
      }
    }
    expect(titles.size).toBeGreaterThan(0);
    for (const scenario of ['normal', 'redacted'] as const) {
      const adapter = adapterFor(scenario, store);
      const commits = await call(adapter, 'list_commits', { path: ws, query: { limit: 200 } });
      const activity = await call(adapter, 'proto.list_activity', {
        path: ws,
        query: { limit: 200 },
      });
      expect(commits.ok && activity.ok).toBe(true);
      const text = JSON.stringify([commits, activity]);
      for (const title of titles) expect(text).not.toContain(title);
      expect(text).toContain(REDACTED_COMMIT_MESSAGE);
      const touchedId = touching[0]!.commit.commit_id;
      const shown = await call(adapter, 'show_commit', {
        path: { ...ws, commit_ref: touchedId },
      });
      const diffed = await call(adapter, 'diff_commit', {
        path: { ...ws, commit_ref: touchedId },
      });
      for (const r of [shown, diffed]) {
        const txt = JSON.stringify(r);
        for (const title of titles) expect(txt).not.toContain(title);
      }
    }
  });

  it('restricted: the activity feed and the session events never name or reveal the hidden project', async () => {
    const store = new DemoStore();
    const hiddenProject = store.data.projects.find((x) => x.id === RESTRICTED_HIDDEN_PROJECT_ID)!;
    const hiddenSessions = store.data.sessions.filter((x) => x.project_id === hiddenProject.id);
    expect(hiddenSessions.length).toBeGreaterThan(0);
    const adapter = adapterFor('restricted', store);
    const ws = { workspace_id: hiddenProject.workspace_id };
    const feed = await call(adapter, 'proto.list_activity', { path: ws, query: { limit: 200 } });
    expect(feed.ok).toBe(true);
    const text = JSON.stringify(feed);
    expect(text).not.toContain(hiddenProject.name);
    for (const sess of hiddenSessions) expect(text).not.toContain(sess.id);
    const own = store.data.sessions.find(
      (x) =>
        x.project_id &&
        x.project_id !== hiddenProject.id &&
        store.data.projects.find((pr) => pr.id === x.project_id)?.workspace_id === ws.workspace_id,
    );
    if (own) {
      const events = await call(adapter, 'proto.list_session_events', {
        path: { ...ws, session_id: own.id },
      });
      expect(events.ok).toBe(true);
    }
    const hiddenEvents = await call(adapter, 'proto.list_session_events', {
      path: { ...ws, session_id: hiddenSessions[0]!.id },
    });
    expect(hiddenEvents.ok).toBe(false);
    // the same feed in the normal scenario does contain them (the filter is what hides them)
    const normal = await call(adapterFor('normal', store), 'proto.list_activity', {
      path: ws,
      query: { limit: 200 },
    });
    expect(JSON.stringify(normal)).toContain(hiddenProject.name);
  });

  it('redacted: typing a word of a redacted memory into the text filter does not reveal it', async () => {
    const store = new DemoStore();
    const adapter = adapterFor('redacted', store);
    const redacted = store.data.memories.filter((m) => m.project_id === 'prj_portal');
    expect(redacted.length).toBeGreaterThan(0);
    const words = new Set(
      redacted.flatMap((m) => m.content.toLowerCase().match(/[a-z]{6,}/g) ?? []),
    );
    expect(words.size).toBeGreaterThan(5);
    for (const word of [...words].slice(0, 12)) {
      const r = await call(adapter, 'list_memories', {
        path: { workspace_id: redacted[0]!.workspace_id },
        query: { q: word, status: 'active', limit: 200 },
      });
      expect(r.ok).toBe(true);
      if (!r.ok) continue;
      const items = (r.data as { items: Memory[] }).items;
      // a masked (redacted) row never matches a typed word, whatever its hidden content says
      expect(items.filter((m) => isRedactedMemory(m))).toEqual([]);
    }
  });

  it('loading: answers are delayed and a cancelled read ends as ABORTED', async () => {
    const adapter = createPrototypeAdapter(new DemoStore(), 'loading', { delayMs: 30 });
    const t0 = Date.now();
    expect((await call(adapter, 'list_workspaces')).ok).toBe(true);
    expect(Date.now() - t0).toBeGreaterThanOrEqual(25);
    const ctl = new AbortController();
    const pending = call(adapter, 'list_workspaces', { signal: ctl.signal });
    ctl.abort();
    expect(await pending).toMatchObject({ ok: false, error: { code: 'ABORTED' } });
  });

  it('empty: reads answer empty lists, not errors', async () => {
    const store = new DemoStore();
    store.reset('empty');
    const r = await call(adapterFor('empty', store), 'list_memories', { path: ws });
    expect(r).toMatchObject({ ok: true, data: { items: [], next_cursor: null } });
  });
});
