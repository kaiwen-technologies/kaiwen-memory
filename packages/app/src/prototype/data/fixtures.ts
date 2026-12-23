import type {
  Checkpoint,
  Commit,
  Consent,
  ContextReceipt,
  Memory,
  Principal,
  Project,
  Relation,
  Session,
  Workspace,
} from '@kaiwen-technologies/api-client';
import type {
  EvidenceRecord,
  Fixtures,
  ProtoActivity,
  ProtoAgent,
  ProtoBackup,
  ProtoBranch,
  ProtoCheck,
  ProtoConflict,
  ProtoSessionEvent,
  Revision,
} from './types';

/**
 * ONE deterministic synthetic dataset. Nothing here is random and nothing reads the clock: `buildFixtures()` returns
 * an equal value every time. All text is invented (no real person, company or data). Digests are fake: they look
 * like SHA-256 values but are derived by a toy function, so nothing here can be mistaken for an integrity proof.
 */

export const DEMO_NOW = '2026-12-17T09:00:00.000Z';
const NOW_MS = Date.parse(DEMO_NOW);
const MINUTE = 60_000;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const BASE_MS = NOW_MS - 64 * DAY;
const iso = (ms: number): string => new Date(ms).toISOString();
const pad = (n: number, width = 3): string => String(n).padStart(width, '0');

/** Toy 64-hex-digit value (NOT a cryptographic digest). */
export function fakeDigest(seed: string): string {
  let out = '';
  let h = 0x811c9dc5;
  for (let round = 0; out.length < 64; round++) {
    for (let i = 0; i < seed.length; i++) {
      h ^= seed.charCodeAt(i) + round;
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    out += h.toString(16).padStart(8, '0');
  }
  return out.slice(0, 64);
}

export const OWNER_ID = 'prn_owner';
export const READER_ID = 'prn_reader';
const CLAUDE = 'prn_claude';
const CODEX = 'prn_codex';

const principals: Principal[] = [
  { id: OWNER_ID, kind: 'user', name: 'Demo Owner', is_admin: true },
  { id: READER_ID, kind: 'user', name: 'Demo Reader', is_admin: false },
  { id: CLAUDE, kind: 'agent', name: 'Claude Code (demo)', is_admin: false },
  { id: CODEX, kind: 'agent', name: 'Codex (demo)', is_admin: false },
];

export const WS = { acme: 'ws_acme', lab: 'ws_lab', home: 'ws_home' } as const;
type WsKey = keyof typeof WS;

const workspaces: Workspace[] = [
  { id: WS.acme, name: 'Acme Demo Studio', created_at: iso(BASE_MS), created_by: OWNER_ID },
  {
    id: WS.lab,
    name: 'Example Research Lab',
    created_at: iso(BASE_MS + 2 * HOUR),
    created_by: OWNER_ID,
  },
  {
    id: WS.home,
    name: 'Sandbox Personal',
    created_at: iso(BASE_MS + 4 * HOUR),
    created_by: OWNER_ID,
  },
];

interface ProjectDef {
  id: string;
  ws: WsKey;
  name: string;
}
const PROJECT_DEFS: ProjectDef[] = [
  { id: 'prj_billing', ws: 'acme', name: 'Billing Service' },
  { id: 'prj_portal', ws: 'acme', name: 'Customer Portal' },
  { id: 'prj_mobile', ws: 'acme', name: 'Mobile App' },
  { id: 'prj_search', ws: 'lab', name: 'Search Experiments' },
  { id: 'prj_pipeline', ws: 'lab', name: 'Data Pipeline' },
  { id: 'prj_homelab', ws: 'home', name: 'Home Lab' },
];
const projects: Project[] = PROJECT_DEFS.map((p, i) => ({
  id: p.id,
  name: p.name,
  workspace_id: WS[p.ws],
  created_at: iso(BASE_MS + (6 + i) * HOUR),
  created_by: OWNER_ID,
}));

/** [project, name, rule, finding]; five areas per project, four memories per area (30 x 4 = 120). */
const AREAS: [string, string, string, string][] = [
  [
    'prj_billing',
    'invoice rounding',
    'invoice totals round half to even at the line level',
    'rounding at the invoice level drifted by one cent in 3 of 200 sample invoices',
  ],
  [
    'prj_billing',
    'currency codes',
    'every amount carries an ISO 4217 currency code',
    'two sample exports dropped the currency column',
  ],
  [
    'prj_billing',
    'retry policy',
    'payment retries use exponential backoff capped at five attempts',
    'the third retry succeeded most often in the sample logs',
  ],
  [
    'prj_billing',
    'tax rules',
    'tax rates live in a versioned table and never in code',
    'one rate change needed a code deploy in the sample history',
  ],
  [
    'prj_billing',
    'refunds',
    'refunds always reference the original charge id',
    'refunds without a charge id were hard to reconcile',
  ],
  [
    'prj_portal',
    'login wording',
    'error messages never reveal whether an account exists',
    'support tickets mentioned confusing login errors',
  ],
  [
    'prj_portal',
    'session length',
    'portal sessions expire after thirty minutes of inactivity',
    'users on shared devices asked for shorter sessions',
  ],
  [
    'prj_portal',
    'accessibility',
    'every form field has a visible label',
    'two screens had unlabeled search boxes in the audit',
  ],
  [
    'prj_portal',
    'notification emails',
    'emails carry a plain text part before the HTML part',
    'one mail client rendered the HTML part poorly',
  ],
  [
    'prj_portal',
    'export requests',
    'data export requests are fulfilled within the demo target of 48 hours',
    'exports queued overnight finished sooner than daytime ones',
  ],
  [
    'prj_mobile',
    'offline mode',
    'the app queues edits locally and syncs when it is online again',
    'sync conflicts clustered after long offline periods',
  ],
  [
    'prj_mobile',
    'push topics',
    'push notifications use opt-in topics only',
    'opt-in rates were higher with fewer topics',
  ],
  [
    'prj_mobile',
    'release trains',
    'releases ship every second Tuesday',
    'hotfixes were rare in the last quarter of the sample',
  ],
  [
    'prj_mobile',
    'crash reports',
    'crash reports omit user content',
    'stack traces alone were enough to find the top issue',
  ],
  [
    'prj_mobile',
    'dark mode',
    'dark mode follows the system setting by default',
    'few users changed the setting by hand',
  ],
  [
    'prj_search',
    'query logging',
    'query logs store hashed identifiers only',
    'analysts still found trends in the hashed data',
  ],
  [
    'prj_search',
    'ranking features',
    'ranking uses recency and importance and never click counts',
    'click-based features amplified old popular items',
  ],
  [
    'prj_search',
    'evaluation sets',
    'evaluation sets are frozen and versioned',
    'one drifting set invalidated a comparison',
  ],
  [
    'prj_search',
    'tokenization',
    'tokenization is language aware',
    'suffixes in Turkish hurt exact matching',
  ],
  [
    'prj_search',
    'abstention',
    'the system abstains when the evidence is thin',
    'abstaining reduced wrong answers in the sample',
  ],
  [
    'prj_pipeline',
    'batch size',
    'batches are capped at 500 records',
    'larger batches stalled the sample worker',
  ],
  [
    'prj_pipeline',
    'schema changes',
    'schema changes ship with a migration and a rollback note',
    'one change in the sample lacked a rollback note',
  ],
  [
    'prj_pipeline',
    'dead letters',
    'failed records go to a dead-letter queue with a reason',
    'reasons made triage faster',
  ],
  [
    'prj_pipeline',
    'scheduling',
    'jobs run off-peak with random start jitter',
    'simultaneous starts caused load spikes',
  ],
  [
    'prj_pipeline',
    'data retention',
    'raw files are deleted after thirty days',
    'storage use dropped sharply after the first cleanup',
  ],
  [
    'prj_homelab',
    'backups',
    'backups run nightly to an external drive',
    'one drive was found unplugged during a check',
  ],
  [
    'prj_homelab',
    'network',
    'the guest network is isolated from household devices',
    'a smart plug was moved to the guest network by mistake',
  ],
  [
    'prj_homelab',
    'media server',
    'media is organised by year and title',
    'duplicate files appeared after a bulk import',
  ],
  [
    'prj_homelab',
    'updates',
    'firmware updates are applied monthly',
    'a skipped update caused a long catch-up later',
  ],
  [
    'prj_homelab',
    'notes',
    'notes are tagged with the room they concern',
    'untagged notes were hard to find',
  ],
];

const KIND4 = ['note', 'reference', 'proposal', 'verified_result'] as const;
const KIND4_PREFIX: Record<(typeof KIND4)[number], string> = {
  note: 'How to check',
  reference: 'Reference:',
  proposal: 'Proposal:',
  verified_result: 'Verified:',
};

interface Plan {
  g: number;
  id: string;
  ws: WsKey;
  projectId: string;
  slot: number;
  kind: string;
  title: string;
  content: string;
  authorId: string;
  sourceKind: 'user' | 'agent';
  pinned: boolean;
  archived: boolean;
  revisions: number;
  importance: number;
  createdMs: number;
}

const wsOfProject = (projectId: string): WsKey => PROJECT_DEFS.find((p) => p.id === projectId)!.ws;

function buildPlans(): Plan[] {
  const counters: Record<WsKey, number> = { acme: 0, lab: 0, home: 0 };
  const plans: Plan[] = [];
  AREAS.forEach(([projectId, name, rule, finding], area) => {
    const ws = wsOfProject(projectId);
    for (let slot = 0; slot < 4; slot++) {
      const g = area * 4 + slot;
      counters[ws] += 1;
      const kind4 = KIND4[area % 4]!;
      const kind = ['decision', 'observation', 'preference', kind4][slot]!;
      const title = [
        `Decision: ${name}`,
        `Observation: ${name}`,
        `Preference: ${name}`,
        `${KIND4_PREFIX[kind4]} ${name}`,
      ][slot]!;
      const content = [
        `We decided that ${rule}. This is synthetic demo content.`,
        `Synthetic observation: ${finding}.`,
        `Reviewers prefer that ${rule}, with a short comment explaining why.`,
        `1. Open the demo checklist for ${name}. 2. Confirm that ${rule}. 3. Record the result as a note.`,
      ][slot]!;
      const byAgent = slot === 1 || (slot === 3 && g % 2 === 1);
      const archived = g % 11 === 5;
      plans.push({
        g,
        id: `mem_${ws}_${pad(counters[ws])}`,
        ws,
        projectId,
        slot,
        kind,
        title,
        content,
        authorId: byAgent ? (g % 2 ? CODEX : CLAUDE) : OWNER_ID,
        sourceKind: byAgent ? 'agent' : 'user',
        pinned: g % 17 === 0,
        archived,
        revisions: 1 + (g % 5 === 0 ? 2 : g % 3 === 0 ? 1 : 0) + (archived ? 1 : 0),
        importance: 30 + ((g * 13) % 7) * 10,
        createdMs: BASE_MS + 12 * HOUR + g * 11 * HOUR + (g % 7) * MINUTE,
      });
    }
  });
  return plans;
}

/** Plan indexes whose records were redacted by their owner (content gone, record kept). */
const REDACTED_G = [6, 31, 52, 77, 90, 113];

export function buildFixtures(): Fixtures {
  const plans = buildPlans();
  const byG = (g: number): Plan => plans[g]!;
  const commitSeq: Record<WsKey, number> = { acme: 0, lab: 0, home: 0 };

  // ---- one commit per revision, chronological per workspace
  interface Ev {
    plan: Plan;
    rev: number;
    op: Revision['op'];
    ms: number;
  }
  const events: Ev[] = [];
  for (const p of plans) {
    for (let r = 1; r <= p.revisions; r++) {
      const isArchive = p.archived && r === p.revisions && r > 1;
      events.push({
        plan: p,
        rev: r,
        op: r === 1 ? 'create' : isArchive ? 'archive' : 'update',
        ms: p.createdMs + (r - 1) * 3 * DAY + (isArchive ? 2 * HOUR : 0),
      });
    }
  }
  events.sort((a, b) => a.ms - b.ms || a.plan.g - b.plan.g || a.rev - b.rev);

  const commitOf = new Map<string, Commit['commit']>(); // `${memoryId}@${revision}`
  const lastCommit: Record<WsKey, string | undefined> = {
    acme: undefined,
    lab: undefined,
    home: undefined,
  };
  const commits: Commit[] = [];
  const verbs: Record<string, string> = {
    create: 'Add',
    update: 'Update',
    archive: 'Archive',
    revalidate: 'Revalidate',
    revert: 'Revert',
  };
  for (const ev of events) {
    const ws = ev.plan.ws;
    commitSeq[ws] += 1;
    const seq = commitSeq[ws];
    const id = `cmt_${ws}_${pad(seq, 4)}`;
    const commit: Commit['commit'] = {
      commit_id: id,
      seq,
      workspace_id: WS[ws],
      author: ev.plan.authorId,
      created_at: iso(ev.ms),
      message: `${verbs[ev.op]} memory: ${ev.plan.title}`,
      ...(lastCommit[ws] ? { parent_commit_id: lastCommit[ws] } : {}),
    };
    lastCommit[ws] = id;
    commitOf.set(`${ev.plan.id}@${ev.rev}`, commit);
    commits.push({
      commit,
      changes: [
        {
          memory_id: ev.plan.id,
          op: ev.op,
          title: ev.plan.title,
          after_revision: ev.rev,
          ...(ev.rev > 1 ? { before_revision: ev.rev - 1 } : {}),
        },
      ],
      events: [],
    });
  }

  // ---- evidence
  const evidence: EvidenceRecord[] = [];
  const evKinds = ['user_decision', 'tool_result', 'user_decision', 'file_content'] as const;
  for (const p of plans) {
    if (p.g % 5 === 4) continue;
    const count = p.g % 4 === 0 ? 2 : 1;
    for (let k = 0; k < count; k++) {
      const kind =
        k === 1 ? 'git_commit' : p.slot === 1 && p.g % 2 ? 'test_result' : evKinds[p.slot]!;
      const state =
        p.g % 23 === 0
          ? 'rejected'
          : kind === 'user_decision'
            ? 'user_approved'
            : p.g % 7 === 0
              ? 'verified'
              : 'asserted';
      const c = commitOf.get(`${p.id}@1`)!;
      evidence.push({
        id: `evd_${pad(evidence.length + 1)}`,
        workspace_id: WS[p.ws],
        memory_id: p.id,
        revision: 1,
        kind,
        reference:
          kind === 'git_commit' ? `git:synthetic-${pad(p.g)}` : `synthetic://notes/${p.id}`,
        note: kind === 'user_decision' ? 'Approved in a synthetic review.' : null,
        author: p.authorId,
        source_kind: p.sourceKind,
        commit_id: c.commit_id,
        created_at: c.created_at,
        digest_sha256: state === 'asserted' ? null : fakeDigest(`${p.id}/${k}`),
        state,
        state_at: state === 'asserted' ? null : c.created_at,
        state_by: state === 'asserted' ? null : OWNER_ID,
        state_note: null,
      });
    }
  }

  // ---- relations
  const relations: Relation[] = [];
  const memId = (area: number, slot: number): string => byG(area * 4 + slot).id;
  const planById = new Map(plans.map((p) => [p.id, p] as const));
  const addRel = (src: string, dst: string, kind: string, removed = false): void => {
    const srcPlan = planById.get(src)!;
    const dstPlan = planById.get(dst)!;
    const later = srcPlan.g > dstPlan.g ? srcPlan : dstPlan;
    const c = commitOf.get(`${later.id}@1`)!;
    relations.push({
      id: `rel_${pad(relations.length + 1)}`,
      workspace_id: WS[srcPlan.ws],
      src,
      dst,
      kind,
      created_at: c.created_at,
      created_by: OWNER_ID,
      created_commit_id: c.commit_id,
      ...(removed
        ? {
            removed_at: iso(NOW_MS - 9 * DAY),
            removed_by: OWNER_ID,
            removed_commit_id: c.commit_id,
          }
        : {}),
    });
  };
  const disputed = new Set<string>();
  const superseded = new Set<string>();
  const reviewTriggers = new Map<string, { trigger: string; revision: number }>();
  for (let a = 0; a < AREAS.length; a++) {
    addRel(memId(a, 1), memId(a, 0), 'supports');
    addRel(memId(a, 2), memId(a, 0), 'related_to');
    addRel(memId(a, 3), memId(a, 0), 'derived_from');
    if (a % 5 !== 0) {
      addRel(memId(a, 0), memId(a - 1, 0), 'depends_on');
      const dst = byG((a - 1) * 4);
      if (dst.revisions > 1 && a % 2 === 0)
        reviewTriggers.set(memId(a, 0), { trigger: dst.id, revision: dst.revisions });
    }
    if (a % 5 !== 4 && a % 7 === 2) {
      addRel(memId(a, 1), memId(a + 1, 0), 'contradicts');
      disputed.add(memId(a + 1, 0));
    }
    if (a % 12 === 6) {
      addRel(memId(a, 3), memId(a, 0), 'supersedes');
      superseded.add(memId(a, 0));
    }
  }
  // one relation that was removed again (kept in the data so history shows it)
  addRel(memId(0, 0), memId(3, 0), 'related_to', true);

  // ---- memories and their revisions
  const evidenceOf = (id: string): EvidenceRecord[] => evidence.filter((e) => e.memory_id === id);
  const revisions: Record<string, Revision[]> = {};
  const memories: Memory[] = plans.map((p) => {
    const revs: Revision[] = [];
    for (let r = 1; r <= p.revisions; r++) {
      const isArchive = p.archived && r === p.revisions && r > 1;
      const c = commitOf.get(`${p.id}@${r}`)!;
      revs.push({
        revision: r,
        ...(r > 1 ? { before_revision: r - 1 } : {}),
        op: r === 1 ? 'create' : isArchive ? 'archive' : 'update',
        commit: c,
        title: p.title,
        content:
          r === 1
            ? p.content
            : `${p.content} Revision ${r}: wording clarified after a synthetic review.`,
        content_sha256: fakeDigest(`${p.id}#${r}`),
        evidence:
          r === 1
            ? evidenceOf(p.id).map((e) => ({
                kind: e.kind,
                reference: e.reference,
                note: e.note ?? null,
              }))
            : [],
        importance: p.importance + (r > 1 ? 10 : 0),
        kind: p.kind,
        pinned: p.pinned,
        project_id: p.projectId,
        revision_author_kind: r === 1 ? p.sourceKind : 'user',
        source_kind: p.sourceKind,
        status: isArchive ? 'archived' : 'active',
        valid_from: null,
        valid_to: null,
        verification: p.slot === 0 && p.g % 3 === 0 ? 'user_confirmed' : 'unverified',
      });
    }
    revisions[p.id] = revs;
    const last = revs[revs.length - 1]!;
    const recs = evidenceOf(p.id);
    const validity = disputed.has(p.id)
      ? 'disputed'
      : superseded.has(p.id)
        ? 'superseded'
        : reviewTriggers.has(p.id)
          ? 'needs_review'
          : 'current';
    const trig = reviewTriggers.get(p.id);
    return {
      id: p.id,
      workspace_id: WS[p.ws],
      project_id: p.projectId,
      title: last.title,
      content: last.content,
      content_sha256: last.content_sha256,
      kind: p.kind,
      status: last.status,
      pinned: p.pinned,
      importance: last.importance,
      revision: last.revision,
      commit_id: last.commit.commit_id,
      author: last.commit.author,
      source_kind: p.sourceKind,
      revision_author_kind: last.revision_author_kind,
      created_at: revs[0]!.commit.created_at,
      updated_at: last.commit.created_at,
      valid_from: null,
      valid_to: null,
      validity,
      verification: last.verification,
      evidence: recs.map((e) => ({ kind: e.kind, reference: e.reference, note: e.note ?? null })),
      evidence_summary: {
        total: recs.length,
        asserted: recs.filter((e) => e.state === 'asserted').length,
        integrity_checked: recs.filter((e) => e.state === 'integrity_checked').length,
        verified: recs.filter((e) => e.state === 'verified').length,
        user_approved: recs.filter((e) => e.state === 'user_approved').length,
        rejected: recs.filter((e) => e.state === 'rejected').length,
        tool_verified: recs.some((e) => e.state === 'verified'),
      },
      validity_marks:
        validity === 'current'
          ? []
          : [
              {
                id: `mark_${p.id}`,
                kind: validity,
                reason: validity === 'needs_review' ? 'depends_on_changed' : validity,
                depth: 1,
                path: trig ? [p.id, trig.trigger] : [p.id],
                created_at: iso(NOW_MS - 5 * DAY),
                ...(trig
                  ? { trigger_memory_id: trig.trigger, trigger_revision: trig.revision }
                  : {}),
              },
            ],
    };
  });

  // ---- sessions, checkpoints, events, receipts, consents
  const sessionDefs = [
    {
      id: 'ses_001',
      principal: CLAUDE,
      client: 'claude-code',
      project: 'prj_billing',
      state: 'ended',
      daysAgo: 14,
    },
    {
      id: 'ses_002',
      principal: CODEX,
      client: 'codex',
      project: 'prj_billing',
      state: 'ended',
      daysAgo: 11,
    },
    {
      id: 'ses_003',
      principal: CLAUDE,
      client: 'claude-code',
      project: 'prj_portal',
      state: 'ended',
      daysAgo: 9,
    },
    {
      id: 'ses_004',
      principal: CLAUDE,
      client: 'claude-code',
      project: 'prj_mobile',
      state: 'ended',
      daysAgo: 6,
    },
    {
      id: 'ses_005',
      principal: CODEX,
      client: 'codex',
      project: 'prj_search',
      state: 'ended',
      daysAgo: 5,
    },
    {
      id: 'ses_006',
      principal: CLAUDE,
      client: 'claude-code',
      project: 'prj_pipeline',
      state: 'ended',
      daysAgo: 3,
    },
    {
      id: 'ses_007',
      principal: CLAUDE,
      client: 'claude-code',
      project: 'prj_billing',
      state: 'active',
      daysAgo: 0,
    },
    {
      id: 'ses_008',
      principal: CODEX,
      client: 'codex',
      project: 'prj_portal',
      state: 'active',
      daysAgo: 0,
    },
  ];
  const sessions: Session[] = sessionDefs.map((s, i) => ({
    id: s.id,
    principal_id: s.principal,
    client_type: s.client,
    project_id: s.project,
    state: s.state,
    epoch: 1 + (i % 3),
    revision: 3 + i,
    created_at: iso(NOW_MS - s.daysAgo * DAY - 5 * HOUR),
    last_activity_at: iso(
      NOW_MS - s.daysAgo * DAY - (s.state === 'active' ? 20 * MINUTE : 2 * HOUR),
    ),
    unsaved_events: s.state === 'active' ? 4 + i : 0,
    checkpoint_recommended: s.state === 'active' && i === 6,
  }));

  const activeMemories = (projectId: string): Memory[] =>
    memories.filter((m) => m.project_id === projectId && m.status === 'active');
  const checkpoints: Checkpoint[] = [];
  sessionDefs.forEach((s, i) => {
    const mem = activeMemories(s.project);
    const count = i % 3 === 0 ? 2 : 1;
    for (let n = 1; n <= count; n++) {
      const ended = n === count && s.state === 'ended';
      checkpoints.push({
        id: `chk_${pad(checkpoints.length + 1)}`,
        session_id: s.id,
        session_revision: 2 + n,
        number: n,
        principal_id: s.principal,
        project_id: s.project,
        created_at: iso(NOW_MS - s.daysAgo * DAY - (4 - n) * HOUR),
        trigger: ended ? 'session_end' : n === 1 && count === 2 ? 'compaction' : 'manual',
        task: `Synthetic task ${i + 1}: review the demo notes of ${PROJECT_DEFS.find((p) => p.id === s.project)!.name}`,
        completed: ['Read the relevant memories', 'Summarised the open questions'],
        remaining: ended ? [] : ['Write the follow-up note'],
        blockers: i === 4 ? ['Waiting for a synthetic review'] : [],
        next_action: ended ? null : 'Write the follow-up note',
        decisions: mem.slice(0, 1).map((m) => ({ memory_id: m.id, revision: m.revision })),
        references: mem.slice(1, 3).map((m) => ({ memory_id: m.id, revision: m.revision })),
        evidence: [],
        privacy: 'private',
        git_branch: 'demo/synthetic',
        git_commit: null,
        memory_commit_seq: commits.filter(
          (c) => c.commit.workspace_id === WS[wsOfProject(s.project)],
        ).length,
      });
    }
  });

  const eventKinds: ProtoSessionEvent['kind'][] = [
    'prompt',
    'memory_read',
    'tool_result',
    'memory_write',
    'checkpoint',
  ];
  const sessionEvents: ProtoSessionEvent[] = sessionDefs.flatMap((s, i) =>
    eventKinds.map((kind, k) => ({
      id: `sev_${pad(i * 5 + k + 1)}`,
      sessionId: s.id,
      at: iso(NOW_MS - s.daysAgo * DAY - (5 - k) * HOUR),
      kind,
      summary: `Synthetic ${kind.replace('_', ' ')} event ${k + 1} of session ${i + 1}`,
    })),
  );

  const receipts: ContextReceipt[] = [];
  const compiledText: Record<string, string> = {};
  const memoryById = new Map(memories.map((m) => [m.id, m] as const));
  sessionDefs.forEach((s, i) => {
    if (i % 2 === 1 && i > 3) return;
    const mem = activeMemories(s.project);
    const items = mem.slice(0, 4).map((m, k) => ({
      memory_id: m.id,
      revision: m.revision,
      label: m.title,
      mandatory: k === 0,
      reason: k === 0 ? 'pinned_or_decision' : 'relevant_to_task',
      supports: [] as string[],
    }));
    const archived = memories.find((m) => m.project_id === s.project && m.status === 'archived');
    const id = `ctx_${pad(receipts.length + 1)}`;
    const text = items
      .map((it) => `- ${it.label}: ${memoryById.get(it.memory_id)!.content}`)
      .join('\n');
    compiledText[id] = text;
    receipts.push({
      context_id: id,
      session_id: s.id,
      principal_id: s.principal,
      project_id: s.project,
      kind: 'full',
      profile: 'default',
      destination: s.client,
      created_at: iso(NOW_MS - s.daysAgo * DAY - 4 * HOUR),
      epoch: 1,
      budget_tokens: 2000,
      estimated_tokens: Math.ceil(text.length / 4),
      estimator: 'demo-chars-div-4',
      bytes: text.length,
      max_bytes: 16_000,
      complete: true,
      redacted: false,
      grant: 'read',
      compiler_version: 'demo',
      policy_version: 'demo',
      policy_revision: 1,
      context_sha256: fakeDigest(id),
      delivery_state: s.state === 'active' ? 'dispatched' : 'confirmed',
      latency_us: 1800 + i * 150,
      items,
      exclusions: archived ? [{ memory_id: archived.id, reason: 'archived' }] : [],
      memory_commit_seq: 1,
    });
  });

  const consents: Consent[] = [
    {
      principal_id: CLAUDE,
      client: 'claude-code',
      conversation: 'conv_demo_1',
      generation: 'gen_1',
      read: true,
      capture: true,
      granted_at: iso(NOW_MS - 20 * DAY),
      granted_by: OWNER_ID,
    },
    {
      principal_id: CLAUDE,
      client: 'claude-code',
      conversation: 'conv_demo_2',
      generation: 'gen_1',
      read: true,
      capture: false,
      granted_at: iso(NOW_MS - 10 * DAY),
      granted_by: OWNER_ID,
    },
    {
      principal_id: CODEX,
      client: 'codex',
      conversation: 'conv_demo_3',
      generation: 'gen_2',
      read: true,
      capture: true,
      granted_at: iso(NOW_MS - 8 * DAY),
      granted_by: OWNER_ID,
    },
    {
      principal_id: CODEX,
      client: 'codex',
      conversation: 'conv_demo_4',
      generation: 'gen_2',
      read: false,
      capture: false,
      granted_at: iso(NOW_MS - 2 * DAY),
      granted_by: OWNER_ID,
    },
  ];

  const wsCommits = (ws: WsKey): Commit[] =>
    commits.filter((c) => c.commit.workspace_id === WS[ws]);
  const commitAt = (ws: WsKey, n: number): string => wsCommits(ws)[n]!.commit.commit_id;
  const operations: Fixtures['operations'] = [
    {
      operation_id: 'op_001',
      workspaceId: WS.acme,
      recorded: true,
      redacted: false,
      state: 'confirmed',
      result: 'committed',
      result_ref: commitAt('acme', 3),
      tool: 'memory_write',
      session_id: 'ses_001',
      generation: 'gen_1',
      current_generation: 'gen_1',
      committed_at: iso(NOW_MS - 14 * DAY),
    },
    {
      operation_id: 'op_002',
      workspaceId: WS.acme,
      recorded: true,
      redacted: false,
      state: 'confirmed',
      result: 'committed',
      result_ref: commitAt('acme', 7),
      tool: 'memory_write',
      session_id: 'ses_002',
      generation: 'gen_2',
      current_generation: 'gen_2',
      committed_at: iso(NOW_MS - 11 * DAY),
    },
    {
      operation_id: 'op_003',
      workspaceId: WS.acme,
      recorded: true,
      redacted: false,
      state: 'dispatched',
      result: null,
      tool: 'capture',
      session_id: 'ses_007',
      generation: 'gen_1',
      current_generation: 'gen_1',
      committed_at: null,
    },
    {
      operation_id: 'op_004',
      workspaceId: WS.lab,
      recorded: true,
      redacted: false,
      state: 'confirmed',
      result: 'committed',
      result_ref: commitAt('lab', 2),
      tool: 'memory_write',
      session_id: 'ses_005',
      generation: 'gen_2',
      current_generation: 'gen_2',
      committed_at: iso(NOW_MS - 5 * DAY),
    },
    // The one UnknownOutcome: the answer was lost and the daemon is the authority.
    {
      operation_id: 'op_005',
      workspaceId: WS.acme,
      recorded: true,
      redacted: false,
      state: 'unknown',
      result: null,
      tool: 'memory_write',
      session_id: 'ses_008',
      generation: 'gen_2',
      current_generation: 'gen_2',
      committed_at: null,
    },
    {
      operation_id: 'op_006',
      workspaceId: WS.home,
      recorded: true,
      redacted: true,
      state: 'confirmed',
      result: 'committed',
      tool: 'capture',
      session_id: null,
      generation: null,
      current_generation: null,
      committed_at: iso(NOW_MS - 30 * DAY),
    },
  ];

  const acmeMem = (n: number): Memory => memories.filter((m) => m.workspace_id === WS.acme)[n]!;
  const branches: ProtoBranch[] = [
    {
      id: 'brn_001',
      name: 'feature/billing-rounding',
      state: 'open',
      workspaceId: WS.acme,
      baseCommitId: commitAt('acme', 40),
      headCommitId: commitAt('acme', 44),
      createdBy: OWNER_ID,
      createdAt: iso(NOW_MS - 6 * DAY),
      ahead: 3,
      behind: 12,
      changedMemoryIds: [acmeMem(0).id, acmeMem(8).id],
    },
    {
      id: 'brn_002',
      name: 'experiment/portal-wording',
      state: 'open',
      workspaceId: WS.acme,
      baseCommitId: commitAt('acme', 50),
      headCommitId: commitAt('acme', 52),
      createdBy: CLAUDE,
      createdAt: iso(NOW_MS - 3 * DAY),
      ahead: 2,
      behind: 6,
      changedMemoryIds: [acmeMem(20).id],
    },
    {
      id: 'brn_003',
      name: 'spike/offline-sync',
      state: 'merged',
      workspaceId: WS.acme,
      baseCommitId: commitAt('acme', 20),
      headCommitId: commitAt('acme', 25),
      createdBy: OWNER_ID,
      createdAt: iso(NOW_MS - 30 * DAY),
      ahead: 0,
      behind: 0,
      changedMemoryIds: [acmeMem(40).id],
    },
    {
      id: 'brn_004',
      name: 'try/hybrid-ranking',
      state: 'abandoned',
      workspaceId: WS.lab,
      baseCommitId: commitAt('lab', 10),
      headCommitId: commitAt('lab', 12),
      createdBy: CODEX,
      createdAt: iso(NOW_MS - 25 * DAY),
      ahead: 2,
      behind: 20,
      changedMemoryIds: [],
    },
  ];
  const conflicts: ProtoConflict[] = [
    {
      id: 'cfl_001',
      branchId: 'brn_001',
      workspaceId: WS.acme,
      memoryId: acmeMem(0).id,
      baseRevision: 1,
      mainRevision: acmeMem(0).revision,
      branchRevision: acmeMem(0).revision + 1,
      field: 'content',
      state: 'open',
      mainText: acmeMem(0).content,
      branchText: `${acmeMem(0).content} Branch edit: round half up instead.`,
    },
    {
      id: 'cfl_002',
      branchId: 'brn_001',
      workspaceId: WS.acme,
      memoryId: acmeMem(8).id,
      baseRevision: 1,
      mainRevision: acmeMem(8).revision,
      branchRevision: acmeMem(8).revision + 1,
      field: 'title',
      state: 'open',
      mainText: acmeMem(8).title,
      branchText: `${acmeMem(8).title} (revised)`,
    },
    {
      id: 'cfl_003',
      branchId: 'brn_002',
      workspaceId: WS.acme,
      memoryId: acmeMem(20).id,
      baseRevision: 1,
      mainRevision: acmeMem(20).revision,
      branchRevision: acmeMem(20).revision + 1,
      field: 'content',
      state: 'resolved',
      mainText: acmeMem(20).content,
      branchText: `${acmeMem(20).content} Branch edit: shorter wording.`,
    },
  ];

  const agents: ProtoAgent[] = [
    {
      id: 'agt_claude',
      name: 'Claude Code',
      principalId: CLAUDE,
      integration: 'supported',
      runtimeVerified: false,
      documentedEvents: [
        'SessionStart',
        'SessionResume',
        'PreCompact',
        'PostCompact',
        'SessionEnd',
      ],
      connected: true,
      lastSeenAt: iso(NOW_MS - 20 * MINUTE),
      grants: [
        { workspaceId: WS.acme, read: true, write: true, capture: true },
        { workspaceId: WS.lab, read: true, write: false, capture: false },
      ],
    },
    {
      id: 'agt_codex',
      name: 'Codex',
      principalId: CODEX,
      integration: 'supported',
      runtimeVerified: false,
      documentedEvents: ['SessionStart', 'PreCompact', 'PostCompact', 'Stop'],
      connected: true,
      lastSeenAt: iso(NOW_MS - 45 * MINUTE),
      grants: [{ workspaceId: WS.acme, read: true, write: true, capture: true }],
    },
    {
      id: 'agt_antigravity',
      name: 'Antigravity',
      principalId: null,
      integration: 'planned',
      runtimeVerified: false,
      documentedEvents: ['SessionStart', 'PreToolUse', 'PostToolUse', 'Stop'],
      connected: false,
      lastSeenAt: null,
      grants: [],
    },
  ];

  const total = commits.length;
  const backups: ProtoBackup[] = [
    {
      id: 'bak_005',
      createdAt: iso(NOW_MS - 1 * DAY),
      kind: 'scheduled',
      bytes: 1_482_752,
      memories: 120,
      commits: total,
      schemaVersion: 1,
      verified: true,
    },
    {
      id: 'bak_004',
      createdAt: iso(NOW_MS - 8 * DAY),
      kind: 'scheduled',
      bytes: 1_351_680,
      memories: 114,
      commits: total - 12,
      schemaVersion: 1,
      verified: true,
    },
    {
      id: 'bak_003',
      createdAt: iso(NOW_MS - 15 * DAY),
      kind: 'manual',
      bytes: 1_208_320,
      memories: 101,
      commits: total - 40,
      schemaVersion: 1,
      verified: false,
    },
    {
      id: 'bak_002',
      createdAt: iso(NOW_MS - 22 * DAY),
      kind: 'scheduled',
      bytes: 1_011_712,
      memories: 88,
      commits: total - 66,
      schemaVersion: 1,
      verified: null,
    },
    {
      id: 'bak_001',
      createdAt: iso(NOW_MS - 29 * DAY),
      kind: 'manual',
      bytes: 802_816,
      memories: 70,
      commits: total - 90,
      schemaVersion: 1,
      verified: true,
    },
  ];

  const checks: ProtoCheck[] = [
    { id: 'storage.integrity', area: 'storage', status: 'ok' },
    { id: 'storage.wal', area: 'storage', status: 'ok', value: 98_304 },
    { id: 'storage.backupAge', area: 'storage', status: 'warning', value: 1 },
    { id: 'index.lexical', area: 'index', status: 'ok' },
    { id: 'index.dense', area: 'index', status: 'warning', value: 50 },
    { id: 'integrations.claudeCode', area: 'integrations', status: 'unknown' },
    { id: 'integrations.codex', area: 'integrations', status: 'unknown' },
    { id: 'privacy.pendingRedactions', area: 'privacy', status: 'ok', value: 0 },
    { id: 'runtime.unknownOutcomes', area: 'runtime', status: 'warning', value: 1 },
    { id: 'runtime.latency', area: 'runtime', status: 'ok', value: 12 },
  ];

  const activity: ProtoActivity[] = [
    ...commits.map<ProtoActivity>((c) => ({
      id: `act_${c.commit.commit_id}`,
      at: c.commit.created_at,
      workspaceId: c.commit.workspace_id,
      kind: 'commit',
      actorId: c.commit.author,
      subjectId: c.commit.commit_id,
      title: c.commit.message,
    })),
    ...sessions.flatMap<ProtoActivity>((s) => {
      const ws = WS[wsOfProject(s.project_id!)];
      const out: ProtoActivity[] = [
        {
          id: `act_start_${s.id}`,
          at: s.created_at,
          workspaceId: ws,
          kind: 'session_start',
          actorId: s.principal_id,
          subjectId: s.id,
          title: `Session started (${s.client_type})`,
        },
      ];
      if (s.state === 'ended')
        out.push({
          id: `act_end_${s.id}`,
          at: s.last_activity_at,
          workspaceId: ws,
          kind: 'session_end',
          actorId: s.principal_id,
          subjectId: s.id,
          title: `Session ended (${s.client_type})`,
        });
      return out;
    }),
    ...checkpoints.map<ProtoActivity>((c) => ({
      id: `act_${c.id}`,
      at: c.created_at,
      workspaceId: WS[wsOfProject(c.project_id!)],
      kind: 'checkpoint',
      actorId: c.principal_id,
      subjectId: c.id,
      title: `Checkpoint ${c.number}: ${c.task}`,
    })),
    ...backups.map<ProtoActivity>((b) => ({
      id: `act_${b.id}`,
      at: b.createdAt,
      workspaceId: WS.acme,
      kind: 'backup',
      actorId: OWNER_ID,
      subjectId: b.id,
      title: `Backup (${b.kind})`,
    })),
  ].sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : a.id < b.id ? -1 : 1));

  return {
    now: DEMO_NOW,
    principals,
    workspaces,
    projects,
    memories,
    revisions,
    commits,
    evidence,
    relations,
    sessions,
    checkpoints,
    sessionEvents,
    receipts,
    compiledText,
    consents,
    operations,
    storage: {
      workspaces: workspaces.length,
      memories: memories.length,
      commits: commits.length,
      schema_version: 1,
      database_bytes: 1_482_752,
      wal_bytes: 98_304,
      journal_mode: 'wal',
      synchronous: 'full',
      foreign_keys: true,
      integrity: 'ok',
      normalization: 'nfc',
    },
    health: { status: 'ok', api_version: 'v1', schema_version: 1, version: 'demo' },
    agents,
    branches,
    conflicts,
    backups,
    checks,
    activity,
    spaces: [
      {
        id: 'spc_demo_small',
        model: 'demo-embedding-small (synthetic)',
        dimension: 384,
        state: 'active',
        expected: 120,
        indexed: 120,
      },
      {
        id: 'spc_demo_large',
        model: 'demo-embedding-large (synthetic)',
        dimension: 768,
        state: 'building',
        expected: 120,
        indexed: 60,
      },
    ],
    settings: {
      capture: { enabled: true, trust: 'external' },
      retention: { transcriptDays: 30 },
      confirmDestructive: true,
      density: 'comfortable',
    },
    redactedMemoryIds: REDACTED_G.map((g) => byG(g).id),
  };
}
