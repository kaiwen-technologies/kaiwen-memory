import { describe, expect, it } from 'vitest';
import type { ContextReceipt, Memory } from '@kaiwen-technologies/api-client';
import {
  DemoStore,
  RESTRICTED_HIDDEN_PROJECT_ID,
  RESTRICTED_WORKSPACE_ID,
  WS,
  createPrototypeAdapter,
  type ScenarioId,
} from '../../src/prototype/data';

/*
 * Regression tests for the derived mock-adapter answers (impact, get_receipt, replay_context, proto.list_receipts,
 * proto.list_conflicts) and for authorization-aware pagination. Only SYNTHETIC markers are used. Every assertion is
 * made on the serialized answer (ids and metadata included), never on rendered text.
 */

const adapterFor = (scenario: ScenarioId, store: DemoStore) =>
  createPrototypeAdapter(store, scenario, { delayMs: 0 });
const run = (a: ReturnType<typeof adapterFor>, operationId: string, extra = {}) =>
  a.call({ operationId, ...extra });
const json = (r: unknown) => JSON.stringify(r);

const LAB = { workspace_id: RESTRICTED_WORKSPACE_ID };
const ACME = { workspace_id: WS.acme };

interface Seed {
  store: DemoStore;
  /** The sensitive memory (hidden project in `restricted`, redacted project in `redacted`). */
  secret: Memory;
  /** A memory the caller may read in the same workspace. */
  visible: Memory;
  /** A visible memory that depends on the secret one. */
  throughSecret: Memory;
  /** A visible memory that depends on `visible`. */
  dependent: Memory;
  title: string;
  content: string;
  receiptId: string;
  conflictId: string;
}

/** Builds a store in which one sensitive memory is wired into every derived answer. */
function seed(kind: 'restricted' | 'redacted', suffix: string, multiline = false): Seed {
  const store = new DemoStore();
  const d = store.data;
  const wsId = kind === 'restricted' ? RESTRICTED_WORKSPACE_ID : WS.acme;
  const sensitiveProject = kind === 'restricted' ? RESTRICTED_HIDDEN_PROJECT_ID : 'prj_portal';
  const visibleProject = kind === 'restricted' ? 'prj_search' : 'prj_billing';
  const inWs = d.memories.filter((m) => m.workspace_id === wsId && m.status === 'active');
  const secret = inWs.find(
    (m) => m.project_id === sensitiveProject && !d.redactedMemoryIds.includes(m.id),
  )!;
  const [visible, dependent, throughSecret] = inWs.filter((m) => m.project_id === visibleProject);
  const title = `SYNTHETIC-HIDDEN-TITLE-${suffix}`;
  const content = multiline
    ? `SYNTHETIC-HIDDEN-CONTENT-${suffix}\nSYNTHETIC-HIDDEN-LINE-TWO-${suffix}\n- SYNTHETIC-HIDDEN-LINE-THREE-${suffix}`
    : `SYNTHETIC-HIDDEN-CONTENT-${suffix}`;
  if (multiline) {
    visible!.content = `SYNTHETIC-VISIBLE-LINE-ONE-${suffix}\nSYNTHETIC-VISIBLE-LINE-TWO-${suffix}`;
    dependent!.content = `SYNTHETIC-AFTER-LINE-${suffix}`;
  }
  secret.title = title;
  secret.content = content;

  const rel = (src: string, dst: string): void => {
    d.relations.push({
      ...d.relations[0]!,
      id: `rel_syn_${d.relations.length}`,
      workspace_id: wsId,
      src,
      dst,
      kind: 'depends_on',
      removed_at: undefined,
    } as (typeof d.relations)[number]);
  };
  rel(secret.id, visible!.id); // the secret memory depends on the visible one
  rel(dependent!.id, visible!.id); // an ordinary dependent
  rel(throughSecret!.id, secret.id); // a visible memory that depends on the secret one

  const base = d.receipts.find((r) => r.project_id === visibleProject)!;
  const receiptId = `ctx_syn_${suffix}`;
  const items = (multiline ? [visible!, secret, dependent!] : [secret, visible!]).map((m, k) => ({
    memory_id: m.id,
    revision: m.revision,
    label: m.title,
    mandatory: k === 0,
    reason: 'relevant_to_task',
    supports: [] as string[],
  }));
  const text = (multiline ? [visible!, secret, dependent!] : [secret, visible!])
    .map((m) => `- ${m.title}: ${m.content}`)
    .join('\n');
  const receipt: ContextReceipt = {
    ...base,
    context_id: receiptId,
    items,
    exclusions: [{ memory_id: secret.id, reason: 'archived' }],
    bytes: text.length,
    estimated_tokens: Math.ceil(text.length / 4),
  };
  d.receipts.push(receipt);
  d.compiledText[receiptId] = text;

  const conflictId = `cfl_syn_${suffix}`;
  d.conflicts.push(
    {
      ...d.conflicts[0]!,
      id: conflictId,
      workspaceId: wsId,
      memoryId: secret.id,
      state: 'open',
      mainText: content,
      branchText: `${content} (branch)`,
    },
    {
      ...d.conflicts[0]!,
      id: `${conflictId}_visible`,
      workspaceId: wsId,
      memoryId: visible!.id,
      state: 'open',
      mainText: visible!.content,
      branchText: `${visible!.content} (branch)`,
    },
  );
  return {
    store,
    secret,
    visible: visible!,
    dependent: dependent!,
    throughSecret: throughSecret!,
    title,
    content,
    receiptId,
    conflictId,
  };
}

const leaks = (s: Seed, serialized: string, ...extra: string[]): string[] =>
  [s.title, s.content, 'SYNTHETIC-HIDDEN', ...extra].filter((x) => serialized.includes(x));

describe('derived answers: restricted scenario (hidden project)', () => {
  const s = seed('restricted', 'R1');
  const a = adapterFor('restricted', s.store);
  const path = (extra = {}) => ({ path: { ...LAB, ...extra } });

  it('impact: no hidden dependent, title, edge or path; visible dependents remain', async () => {
    const hiddenDependent = s.store.data.memories.find(
      (m) => m.project_id === RESTRICTED_HIDDEN_PROJECT_ID && m.id !== s.secret.id,
    )!;
    // the hidden memory also depends on a hidden-chain: visible target <- secret <- throughSecret
    const r = await run(a, 'impact', {
      ...path({ memory_id: s.visible.id }),
      body: {},
    });
    expect(r.ok).toBe(true);
    const out = json(r);
    expect(leaks(s, out, s.secret.id, hiddenDependent.id)).toEqual([]);
    // a visible memory reached THROUGH the hidden one reveals the hidden edge, so it is dropped as well
    expect(out).not.toContain(s.throughSecret.id);
    expect(out).toContain(s.dependent.id);
    expect(out).toContain(s.dependent.title);
  });

  it('impact (control): the same data is shown when the caller is authorized', async () => {
    const r = await run(adapterFor('normal', s.store), 'impact', {
      path: { ...LAB, memory_id: s.visible.id },
      body: {},
    });
    const out = json(r);
    expect(out).toContain(s.secret.id);
    expect(out).toContain(s.title);
    expect(out).toContain(s.throughSecret.id);
  });

  it('get_receipt / replay_context / proto.list_receipts: hidden items, labels, text and ids are absent', async () => {
    const get = await run(a, 'get_receipt', path({ context_id: s.receiptId }));
    const replay = await run(a, 'replay_context', path({ context_id: s.receiptId }));
    const list = await run(a, 'proto.list_receipts', path());
    for (const r of [get, replay, list]) {
      expect(r.ok).toBe(true);
      expect(leaks(s, json(r), s.secret.id)).toEqual([]);
    }
    expect(json(get)).toContain(s.visible.title);
    expect(json(replay)).toContain(s.visible.content);
    expect(json(list)).toContain(s.receiptId);
    // size and digest are recomputed from what is shown
    const shown = (replay as { data: { text: string } }).data.text;
    expect((get as { data: ContextReceipt }).data.bytes).toBe(shown.length);
  });

  it('receipts (control): authorized callers still get the full receipt and text', async () => {
    const n = adapterFor('normal', s.store);
    const get = await run(n, 'get_receipt', {
      path: { ...LAB, context_id: s.receiptId },
    });
    const replay = await run(n, 'replay_context', {
      path: { ...LAB, context_id: s.receiptId },
    });
    expect(json(get)).toContain(s.title);
    expect(json(get)).toContain(s.secret.id);
    expect(json(replay)).toContain(s.content);
  });

  it('proto.list_conflicts: a conflict on a hidden memory is absent, a visible one is kept', async () => {
    const r = await run(a, 'proto.list_conflicts', path());
    expect(r.ok).toBe(true);
    const out = json(r);
    expect(leaks(s, out, s.secret.id, s.conflictId + '"')).toEqual([]);
    expect(out).toContain(`${s.conflictId}_visible`);
    expect(out).toContain(s.visible.content);
    // control
    const n = json(await run(adapterFor('normal', s.store), 'proto.list_conflicts', path()));
    expect(n).toContain(s.content);
  });
});

describe('derived answers: redacted scenario (redacted project)', () => {
  const s = seed('redacted', 'D1');
  const a = adapterFor('redacted', s.store);
  const path = (extra = {}) => ({ path: { ...ACME, ...extra } });

  it('impact: a redacted dependent keeps its id but loses its title and text', async () => {
    const r = await run(a, 'impact', {
      ...path({ memory_id: s.visible.id }),
      body: {},
    });
    expect(r.ok).toBe(true);
    const out = json(r);
    expect(leaks(s, out)).toEqual([]);
    expect(out).toContain(s.secret.id);
    expect(out).toContain(s.dependent.title);
  });

  it('impact (control): authorized callers (normal scenario) see the title', async () => {
    const r = await run(adapterFor('normal', s.store), 'impact', {
      ...path({ memory_id: s.visible.id }),
      body: {},
    });
    expect(json(r)).toContain(s.title);
  });

  it('get_receipt / replay_context / proto.list_receipts: labels and replayed text are withheld', async () => {
    const get = await run(a, 'get_receipt', path({ context_id: s.receiptId }));
    const replay = await run(a, 'replay_context', path({ context_id: s.receiptId }));
    const list = await run(a, 'proto.list_receipts', path());
    for (const r of [get, replay, list]) {
      expect(r.ok).toBe(true);
      expect(leaks(s, json(r))).toEqual([]);
    }
    expect(json(get)).toContain(s.visible.title);
    expect(json(replay)).toContain(s.visible.content);
    expect((get as { data: ContextReceipt }).data.redacted).toBe(true);
    // every redacted portal receipt in the fixtures is masked as well
    const portal = (list as { data: { items: ContextReceipt[] } }).data.items.filter(
      (x) => x.project_id === 'prj_portal',
    );
    expect(portal.length).toBeGreaterThan(0);
    for (const rc of portal)
      for (const it of rc.items)
        expect(s.store.data.redactedMemoryIds.includes(it.memory_id) ? it.label : '').toBe('');
  });

  it('receipts (control): authorized callers still get labels and replayed text', async () => {
    const n = adapterFor('normal', s.store);
    const replay = await run(n, 'replay_context', path({ context_id: s.receiptId }));
    expect(json(replay)).toContain(s.content);
    expect(json(await run(n, 'get_receipt', path({ context_id: s.receiptId })))).toContain(s.title);
  });

  it('proto.list_conflicts: a conflict on a redacted memory keeps its id but not its texts', async () => {
    const r = await run(a, 'proto.list_conflicts', path());
    const out = json(r);
    expect(leaks(s, out)).toEqual([]);
    expect(out).toContain(s.conflictId);
    expect(out).toContain(s.visible.content);
    expect(
      json(await run(adapterFor('normal', s.store), 'proto.list_conflicts', path())),
    ).toContain(s.content);
  });

  it('proto.resolve_conflict: the answer carries no redacted text either', async () => {
    const r = await run(a, 'proto.resolve_conflict', {
      path: { conflict_id: s.conflictId },
      body: { resolution: 'main' },
    });
    expect(leaks(s, json(r))).toEqual([]);
  });
});

describe('pagination is authorization-aware (filter before paging, counts and cursors)', () => {
  /** Pages through an operation; returns every page. */
  async function walk(
    a: ReturnType<typeof adapterFor>,
    operationId: string,
    path: Record<string, string>,
    limit: number,
  ) {
    const pages: { items: unknown[]; next_cursor: string | null }[] = [];
    let cursor: string | null = null;
    for (let i = 0; i < 100; i++) {
      const r = await run(a, operationId, {
        path,
        query: { limit, ...(cursor ? { cursor } : {}) },
      });
      expect(r.ok).toBe(true);
      if (!r.ok) break;
      const data = r.data as { items: unknown[]; next_cursor: string | null };
      pages.push(data);
      cursor = data.next_cursor;
      if (!cursor) break;
    }
    return pages;
  }

  /** The store a caller would see if the hidden records did not exist at all. */
  function withoutHidden(): {
    full: DemoStore;
    clean: DemoStore;
    hiddenIds: Set<string>;
  } {
    const full = new DemoStore();
    const clean = new DemoStore();
    const hiddenMem = (m: Memory) => m.project_id === RESTRICTED_HIDDEN_PROJECT_ID;
    const hiddenIds = new Set(full.data.memories.filter(hiddenMem).map((m) => m.id));
    // interleave: the newest memory and the newest session of the hidden project come first
    const newest = full.data.memories.find(hiddenMem)!;
    newest.updated_at = '2999-01-01T00:00:00.000Z';
    clean.data.memories.find((m) => m.id === newest.id)!.updated_at = newest.updated_at;
    const dropMem = clean.data.memories.filter((m) => !hiddenIds.has(m.id));
    clean.data.memories.splice(0, clean.data.memories.length, ...dropMem);
    const cleanCommits = clean.data.commits.filter(
      (c) => !c.changes.some((ch) => hiddenIds.has(ch.memory_id)),
    );
    const droppedCommitIds = new Set(
      clean.data.commits
        .filter((c) => c.changes.some((ch) => hiddenIds.has(ch.memory_id)))
        .map((c) => c.commit.commit_id),
    );
    clean.data.commits.splice(0, clean.data.commits.length, ...cleanCommits);
    const hiddenSessions = new Set(
      clean.data.sessions
        .filter((x) => x.project_id === RESTRICTED_HIDDEN_PROJECT_ID)
        .map((x) => x.id),
    );
    const cleanAct = clean.data.activity.filter(
      (x) => !droppedCommitIds.has(x.subjectId) && !hiddenSessions.has(x.subjectId),
    );
    clean.data.activity.splice(0, clean.data.activity.length, ...cleanAct);
    const cleanSessions = clean.data.sessions.filter((x) => !hiddenSessions.has(x.id));
    clean.data.sessions.splice(0, clean.data.sessions.length, ...cleanSessions);
    return { full, clean, hiddenIds };
  }

  it('list_memories: full pages, last cursor null, answer identical to a store without hidden records', async () => {
    const { full, clean, hiddenIds } = withoutHidden();
    const restricted = adapterFor('restricted', full);
    // precondition: without the fix a hidden record would sit inside the first page
    const unfiltered = await run(adapterFor('normal', full), 'list_memories', {
      path: LAB,
      query: { limit: 3 },
    });
    expect(
      (unfiltered as { data: { items: Memory[] } }).data.items.some((m) => hiddenIds.has(m.id)),
    ).toBe(true);

    const pages = await walk(restricted, 'list_memories', LAB, 3);
    const total = clean.data.memories.filter((m) => m.workspace_id === RESTRICTED_WORKSPACE_ID);
    expect(pages.length).toBe(Math.ceil(total.length / 3));
    pages.slice(0, -1).forEach((pg) => expect(pg.items).toHaveLength(3));
    expect(pages.at(-1)!.next_cursor).toBeNull();
    expect(pages.flatMap((pg) => pg.items as Memory[]).map((m) => m.id)).toHaveLength(total.length);
    // no existence leakage: indistinguishable from a workspace in which the hidden records never existed
    const reference = await walk(adapterFor('restricted', clean), 'list_memories', LAB, 3);
    expect(json(pages)).toBe(json(reference));
    expect(json(pages)).not.toContain('prj_pipeline');
  });

  it('list_memories: a cursor generated from a hidden-aware page continues without hidden records', async () => {
    const { full, hiddenIds } = withoutHidden();
    const a = adapterFor('restricted', full);
    const first = await run(a, 'list_memories', {
      path: LAB,
      query: { limit: 2 },
    });
    const cursor = (first as { data: { next_cursor: string } }).data.next_cursor;
    const second = await run(a, 'list_memories', {
      path: LAB,
      query: { limit: 2, cursor },
    });
    const items = (second as { data: { items: Memory[] } }).data.items;
    expect(items).toHaveLength(2);
    expect(items.some((m) => hiddenIds.has(m.id))).toBe(false);
  });

  it('list_commits: hidden commits never shorten a page or shape a cursor', async () => {
    const { full, clean } = withoutHidden();
    const pages = await walk(adapterFor('restricted', full), 'list_commits', LAB, 2);
    const reference = await walk(adapterFor('restricted', clean), 'list_commits', LAB, 2);
    expect(pages.length).toBeGreaterThan(1);
    pages.slice(0, -1).forEach((pg) => expect(pg.items).toHaveLength(2));
    expect(pages.at(-1)!.next_cursor).toBeNull();
    expect(json(pages)).toBe(json(reference));
  });

  it('proto.list_activity: hidden entries never shorten a page or shape a cursor', async () => {
    const { full, clean } = withoutHidden();
    const pages = await walk(adapterFor('restricted', full), 'proto.list_activity', LAB, 3);
    const reference = await walk(adapterFor('restricted', clean), 'proto.list_activity', LAB, 3);
    pages.slice(0, -1).forEach((pg) => expect(pg.items).toHaveLength(3));
    expect(pages.at(-1)!.next_cursor).toBeNull();
    expect(json(pages)).toBe(json(reference));
  });

  it('list_sessions: hidden sessions never shorten the limited answer', async () => {
    const { full, clean } = withoutHidden();
    const total = clean.data.sessions.filter((x) => x.project_id === 'prj_search').length;
    expect(total).toBeGreaterThan(0);
    const r = await run(adapterFor('restricted', full), 'list_sessions', {
      path: LAB,
      query: { limit: total },
    });
    const items = (r as { data: { items: unknown[] } }).data.items;
    expect(items).toHaveLength(total);
    const ref = await run(adapterFor('restricted', clean), 'list_sessions', {
      path: LAB,
      query: { limit: total },
    });
    expect(json(r)).toBe(json(ref));
  });

  it('control: without restriction the same pages include the hidden-project records', async () => {
    const { full, hiddenIds } = withoutHidden();
    const pages = await walk(adapterFor('normal', full), 'list_memories', LAB, 3);
    const ids = pages.flatMap((pg) => (pg.items as Memory[]).map((m) => m.id));
    expect([...hiddenIds].every((id) => ids.includes(id))).toBe(true);
  });
});

describe('replayed context masks the whole block of a multi-line memory', () => {
  const lines = (s: Seed) => [
    ...s.content.split('\n'),
    s.content.split('\n')[1]!.replace(/^.*(SYNTHETIC)/, '$1'),
  ];

  for (const [scenario, ws] of [
    ['restricted', LAB],
    ['redacted', ACME],
  ] as const) {
    it(`${scenario}: no continuation line survives in replay_context, get_receipt or list_receipts`, async () => {
      const s = seed(scenario, `M-${scenario}`, true);
      const a = adapterFor(scenario, s.store);
      const replay = await run(a, 'replay_context', { path: { ...ws, context_id: s.receiptId } });
      const get = await run(a, 'get_receipt', { path: { ...ws, context_id: s.receiptId } });
      const list = await run(a, 'proto.list_receipts', { path: ws });
      for (const r of [replay, get, list]) {
        expect(r.ok).toBe(true);
        const out = json(r);
        for (const l of lines(s)) expect(out.includes(l.replace(/^- /, ''))).toBe(false);
        expect(leaks(s, out)).toEqual([]);
      }
      const text = (replay as { data: { text: string } }).data.text;
      // authorized neighbours before and after the masked block are fully shown, both of their lines
      expect(text).toContain(s.visible.content);
      expect(text).toContain(s.dependent.content);
      expect((get as { data: ContextReceipt }).data.bytes).toBe(text.length);
    });
  }

  it('control: an authorized caller sees every line of the multi-line item', async () => {
    const s = seed('redacted', 'M-control', true);
    const r = await run(adapterFor('normal', s.store), 'replay_context', {
      path: { ...ACME, context_id: s.receiptId },
    });
    const text = (r as { data: { text: string } }).data.text;
    expect(text).toContain(s.content);
    expect(text).toContain(s.visible.content);
  });
});

describe('proto.list_branches and proto.list_session_events honour visibility', () => {
  const withBranch = (kind: 'restricted' | 'redacted') => {
    const s = seed(kind, `B-${kind}`);
    const wsId = kind === 'restricted' ? RESTRICTED_WORKSPACE_ID : WS.acme;
    const branch = s.store.data.branches.find((b) => b.workspaceId === wsId)!;
    branch.changedMemoryIds = [s.secret.id, s.visible.id];
    return { s, wsId, branch };
  };

  it('restricted: a hidden memory id is removed from changedMemoryIds, visible ids stay', async () => {
    const { s, wsId, branch } = withBranch('restricted');
    const r = await run(adapterFor('restricted', s.store), 'proto.list_branches', {
      path: { workspace_id: wsId },
    });
    const out = json(r);
    expect(out).toContain(branch.id);
    expect(out).not.toContain(s.secret.id);
    expect(out).toContain(s.visible.id);
    // control
    const n = await run(adapterFor('normal', s.store), 'proto.list_branches', {
      path: { workspace_id: wsId },
    });
    expect(json(n)).toContain(s.secret.id);
  });

  it('redacted: a redacted memory keeps its id (like every other masked record) and nothing else leaks', async () => {
    const { s, wsId } = withBranch('redacted');
    const out = json(
      await run(adapterFor('redacted', s.store), 'proto.list_branches', {
        path: { workspace_id: wsId },
      }),
    );
    expect(out).toContain(s.secret.id);
    expect(leaks(s, out)).toEqual([]);
  });

  it('restricted: events of a session in a workspace the caller cannot read are not served', async () => {
    const store = new DemoStore();
    const acmeSession = store.data.sessions.find(
      (x) => store.data.projects.find((pr) => pr.id === x.project_id)?.workspace_id === WS.acme,
    )!;
    expect(
      await run(adapterFor('restricted', store), 'proto.list_session_events', {
        path: { session_id: acmeSession.id },
      }),
    ).toMatchObject({ ok: false, status: 404 });
    // control: authorized callers still get the events
    const n = await run(adapterFor('normal', store), 'proto.list_session_events', {
      path: { session_id: acmeSession.id },
    });
    expect(n.ok).toBe(true);
  });
});
