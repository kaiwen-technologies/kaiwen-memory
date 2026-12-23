import type {
  Checkpoint,
  Commit,
  Consent,
  ContextReceipt,
  EvidenceList,
  Health,
  Memory,
  MemoryHistory,
  OperationStatus,
  Principal,
  Project,
  Relation,
  Session,
  StorageStatus,
  Workspace,
} from '@kaiwen-technologies/api-client';

/** One revision of a memory (item of the history answer). */
export type Revision = MemoryHistory['items'][number];
/** One evidence record (item of the evidence list answer). */
export type EvidenceRecord = EvidenceList['items'][number];

/*
 * PROTOTYPE-ONLY TYPES. Everything below is a concept that the daemon API (contracts/api-catalogue.json) does not
 * have, or that is internal/experimental there. These shapes are inventions of the prototype, served through
 * operation ids prefixed `proto.`; they are not a contract and must not be copied into the SDK or API client.
 */

export type IntegrationStatus = 'supported' | 'planned';

/** An AI tool that talks to the daemon. Prototype-only: the API has principals, not an agent registry. */
export interface ProtoAgent {
  id: string;
  name: string;
  principalId: string | null;
  integration: IntegrationStatus;
  /** Whether the adapter's lifecycle hooks are verified against a real client (they are not, anywhere). */
  runtimeVerified: false;
  /** Lifecycle events the client documents (display only). */
  documentedEvents: string[];
  /** Simulated connection state of the demo. */
  connected: boolean;
  lastSeenAt: string | null;
  grants: { workspaceId: string; read: boolean; write: boolean; capture: boolean }[];
}

/** Experimental in the daemon (ADR-0054 Proposed): branches are not part of the stable contract. */
export interface ProtoBranch {
  id: string;
  name: string;
  state: 'open' | 'merged' | 'abandoned';
  workspaceId: string;
  baseCommitId: string;
  headCommitId: string;
  createdBy: string;
  createdAt: string;
  ahead: number;
  behind: number;
  changedMemoryIds: string[];
}

export interface ProtoConflict {
  id: string;
  branchId: string;
  workspaceId: string;
  memoryId: string;
  baseRevision: number;
  mainRevision: number;
  branchRevision: number;
  field: 'content' | 'title';
  state: 'open' | 'resolved';
  resolution?: 'main' | 'branch';
  mainText: string;
  branchText: string;
}

export interface ProtoBackup {
  id: string;
  createdAt: string;
  kind: 'manual' | 'scheduled';
  bytes: number;
  memories: number;
  commits: number;
  schemaVersion: number;
  /** null = not verified yet. */
  verified: boolean | null;
}

export type CheckStatus = 'ok' | 'warning' | 'failed' | 'unknown';

/** A diagnostics check. `id` is a stable code; the screen owns the human text. */
export interface ProtoCheck {
  id: string;
  area: 'storage' | 'index' | 'integrations' | 'privacy' | 'runtime';
  status: CheckStatus;
  /** Numeric detail (bytes, counts, milliseconds) when the check has one. */
  value?: number;
}

export interface ProtoActivity {
  id: string;
  at: string;
  workspaceId: string;
  kind:
    'commit' | 'session_start' | 'session_end' | 'checkpoint' | 'context' | 'operation' | 'backup';
  actorId: string;
  subjectId: string;
  title: string;
}

export interface ProtoSessionEvent {
  id: string;
  sessionId: string;
  at: string;
  kind: 'prompt' | 'tool_result' | 'memory_read' | 'memory_write' | 'compaction' | 'checkpoint';
  summary: string;
}

export interface ProtoIndexSpace {
  id: string;
  model: string;
  dimension: number;
  state: 'building' | 'active' | 'retired';
  expected: number;
  indexed: number;
}

/** Application settings of the demo (appearance and language are stored by the shared preferences, not here). */
export interface ProtoSettings {
  capture: { enabled: boolean; trust: 'external' | 'trusted' };
  retention: { transcriptDays: number };
  confirmDestructive: boolean;
  density: 'comfortable' | 'compact';
}

/** The complete synthetic dataset. Every id referenced by one entity exists in the entity it refers to. */
export interface Fixtures {
  now: string;
  principals: Principal[];
  workspaces: Workspace[];
  projects: Project[];
  memories: Memory[];
  revisions: Record<string, Revision[]>;
  commits: Commit[];
  evidence: EvidenceRecord[];
  relations: Relation[];
  sessions: Session[];
  checkpoints: Checkpoint[];
  sessionEvents: ProtoSessionEvent[];
  receipts: ContextReceipt[];
  compiledText: Record<string, string>;
  consents: Consent[];
  operations: (OperationStatus & { workspaceId: string })[];
  storage: StorageStatus;
  health: Health;
  agents: ProtoAgent[];
  branches: ProtoBranch[];
  conflicts: ProtoConflict[];
  backups: ProtoBackup[];
  checks: ProtoCheck[];
  activity: ProtoActivity[];
  spaces: ProtoIndexSpace[];
  settings: ProtoSettings;
  /** Memories whose content was redacted by their owner (their content is gone; the record remains). */
  redactedMemoryIds: string[];
}
