import type { Query, QueryClient } from '@tanstack/react-query';
import type { InMemoryDraftStore } from './drafts';
import { epochStoreFor } from './epoch';
import { queryKeys } from './keys';

/** Events after which cached server state is DISCARDED (removed), never refreshed in place. */
export type DiscardReason =
  | 'authorization_changed'
  | 'credential_changed'
  | 'workspace_changed'
  | 'redaction'
  | 'session_purge'
  | 'vault_replaced';

export interface VaultIdentityLike {
  readonly vaultId: string;
  readonly lineageId: string;
  readonly instanceId: string;
}

/** Reasons that affect everything the caller can see (not one workspace only). */
const GLOBAL: ReadonlySet<DiscardReason> = new Set([
  'authorization_changed',
  'credential_changed',
  'vault_replaced',
]);

/** The scope a discard bumps: its workspace for the workspace-scoped reasons, undefined (everything) otherwise. */
export function discardScope(
  reason: DiscardReason,
  workspaceId: string | undefined,
): string | undefined {
  return !GLOBAL.has(reason) && workspaceId !== undefined ? workspaceId : undefined;
}

/** Returns `vault_replaced` when vault, lineage or instance id differ, else undefined. */
export function detectVaultReplacement(
  previous: VaultIdentityLike | undefined,
  next: VaultIdentityLike | undefined,
): 'vault_replaced' | undefined {
  if (!previous || !next) return undefined;
  return previous.vaultId !== next.vaultId ||
    previous.lineageId !== next.lineageId ||
    previous.instanceId !== next.instanceId
    ? 'vault_replaced'
    : undefined;
}

/**
 * Mutations are discarded with the data they came from. A global discard clears the whole mutation cache. A
 * workspace-scoped one clears the mutations keyed to that workspace (`[ROOT, 'ws', id, ...]`, see
 * `useOperationMutation`) AND every mutation without a workspace key, because its scope is unknown: that part is
 * deliberately broad. Mutations keyed to other workspaces are kept.
 */
function discardMutations(queryClient: QueryClient, workspaceId: string | undefined): number {
  const cache = queryClient.getMutationCache();
  const count = cache.getAll().length;
  if (workspaceId === undefined) {
    cache.clear();
    return count;
  }
  let removed = 0;
  for (const m of cache.getAll()) {
    const key = m.options.mutationKey;
    const keyedWorkspace = key && key[0] === 'kaiwen' && key[1] === 'ws' ? key[2] : undefined;
    if (keyedWorkspace === undefined || keyedWorkspace === workspaceId) {
      cache.remove(m);
      removed += 1;
    }
  }
  return removed;
}

/**
 * The two discard classes.
 * - `transition` (the default; every application call, `observeIdentity`): an identity, credential, principal,
 *   permission, workspace, session, vault or redaction transition. Removes EVERY query in scope, whatever its
 *   state: a query without response data is not free of sensitive information, because its key (it carries
 *   parameters such as typed search words), its error message and its error metadata can retain information of
 *   the previous authorization context. The epoch is bumped whenever anything was removed, so mounted observers
 *   re-key onto a fresh query and never render a previous context's error.
 * - `error`: the discard that `attachErrorDiscard` runs after a read or write answered with a discard-triggering
 *   code. It keeps ONLY the data-less failed read(s) that triggered it (`keepKeys`, matched by the full query
 *   key): removing the failing read would re-key its mounted observer, which would refetch and fail again (a
 *   loop the discard itself started). Every other query in scope that holds data, is loading or failed (data-less
 *   failed ones included) is removed like in a transition, so unrelated keys and error metadata do not survive; the epoch is bumped for them.
 *
 * The class is not a parameter of `discard`: its call signature stays `(reason, workspaceId?)`, so existing
 * callers (and wrappers that forward only those two arguments) keep working as transition discards.
 * `attachErrorDiscard` announces its own call with `markErrorTriggered(reason, workspaceId, keepKeys)` just before it, and
 * `discard` consumes one matching announcement when it starts. The attacher releases the announcement again when
 * its call has finished, so an announcement never outlives its call.
 */
export type DiscardTrigger = 'transition' | 'error';

export interface InvalidationController {
  /**
   * Cancels in-flight reads and removes cached data. `workspaceId` scopes redaction, session purge and
   * workspace change to one workspace; the other reasons always discard everything. Matching drafts are deleted
   * on redaction/purge/vault replacement and kept (but re-validated by their binding) otherwise. A call from the
   * application is a transition discard and also removes failed reads (see `DiscardTrigger`).
   */
  discard(reason: DiscardReason, workspaceId?: string): Promise<void>;
  /**
   * Announces that the next `discard(reason, workspaceId)` is error-triggered (class A, see `DiscardTrigger`).
   * Used by `attachErrorDiscard` only. Returns a function that withdraws the announcement if `discard` has not
   * consumed it. Without this call (and for a controller that does not implement it) every discard is class B.
   * `keepKeys` are the full keys of the failed reads that triggered the discard: the only data-less failed reads
   * it keeps. The array is read when the discard looks for queries, so the attacher may add triggers to it
   * until then.
   */
  markErrorTriggered?(
    reason: DiscardReason,
    workspaceId?: string,
    keepKeys?: readonly (readonly unknown[])[],
  ): () => void;
  /** Feed the daemon-reported identity; discards everything when it changes. Returns the reason if it did. */
  observeIdentity(identity: VaultIdentityLike | undefined): Promise<DiscardReason | undefined>;
  /**
   * Called synchronously, just before a discard removes a query from the cache, with that query's key. Lets
   * `attachErrorDiscard` tell the removals a discard makes from unrelated ones. Returns the unsubscribe function.
   */
  onRemoved(listener: (queryKey: readonly unknown[]) => void): () => void;
}

export function createInvalidationController(
  queryClient: QueryClient,
  drafts?: InMemoryDraftStore,
): InvalidationController {
  let last: VaultIdentityLike | undefined;
  const errorMarks = new Map<string, Array<{ keepKeys: readonly (readonly unknown[])[] }>>(); // announcements per reason|workspace, oldest first
  const markId = (reason: DiscardReason, workspaceId: string | undefined) =>
    `${reason}|${workspaceId ?? '*'}`;
  const removalListeners = new Set<(queryKey: readonly unknown[]) => void>();
  const discard = async (reason: DiscardReason, workspaceId?: string): Promise<void> => {
    // consumes one announcement of `markErrorTriggered`; the default is a transition (class B)
    const id = markId(reason, workspaceId);
    const mark = errorMarks.get(id)?.shift();
    const scoped = !GLOBAL.has(reason) && workspaceId !== undefined;
    const queryKey = scoped ? queryKeys.workspace(workspaceId).all() : queryKeys.all();
    // Transition (class B): every query in scope, whatever its state, because keys, error messages and error
    // metadata of failed reads can retain previous-context information. Error-triggered (class A): queries that
    // hold data, are loading, or ended in an error are removed too, EXCEPT the data-less failed read(s) that
    // triggered this discard (`isKept`): removing those would make their mounted observers refetch and fail again
    // (a loop when the discard itself was triggered by that failure). A query that never fetched (pending and
    // idle: an observer was created but nothing was requested) holds no response and no error and is left alone.
    const isKept = (q: Query) => {
      if (!mark || q.state.data !== undefined || q.state.fetchStatus !== 'idle') return false;
      const hash = JSON.stringify(q.queryKey);
      return mark.keepKeys.some((k) => JSON.stringify(k) === hash);
    };
    const needsDiscard = (q: Query) =>
      !mark ||
      q.state.data !== undefined ||
      q.state.fetchStatus !== 'idle' ||
      (q.state.status === 'error' && !isKept(q));
    const find = () => queryClient.getQueryCache().findAll({ queryKey }).filter(needsDiscard);
    // Taken BEFORE the cancellation: a read that is loading now holds no data afterwards, but its observer must
    // still be re-keyed.
    const loading = find();
    let failure: { error: unknown } | undefined;
    try {
      await queryClient.cancelQueries({ queryKey });
    } catch (error) {
      failure = { error }; // the privacy work below still has to happen
    }
    // Taken AFTER it: data written into the cache while the cancellation was pending must not survive.
    const affected = new Map<string, Query>();
    for (const q of [...loading, ...find()]) affected.set(q.queryHash, q);
    for (const q of affected.values()) {
      for (const listener of [...removalListeners]) listener(q.queryKey);
      queryClient.removeQueries({ queryKey: q.queryKey, exact: true });
    }
    const mutationsRemoved = discardMutations(queryClient, scoped ? workspaceId : undefined);
    // mounted observers re-key onto a fresh query, so the discarded data leaves the screen (see epoch.ts)
    if (affected.size > 0 || mutationsRemoved > 0)
      epochStoreFor(queryClient).bump(scoped ? workspaceId : undefined);
    if (reason === 'redaction' || reason === 'session_purge' || reason === 'vault_replaced') {
      drafts?.clear(scoped ? workspaceId : undefined);
    } else if (reason === 'credential_changed' || reason === 'authorization_changed') {
      drafts?.clear();
    } else if (reason === 'workspace_changed') {
      // without a workspace id every workspace is affected: clear all drafts
      drafts?.clear(workspaceId);
    }
    if (failure) throw failure.error;
  };
  return {
    discard,
    markErrorTriggered(reason, workspaceId, keepKeys = []) {
      const id = markId(reason, workspaceId);
      const token = { keepKeys };
      errorMarks.set(id, [...(errorMarks.get(id) ?? []), token]);
      // withdraws this announcement only, and only if `discard` has not consumed it
      return () => {
        const rest = (errorMarks.get(id) ?? []).filter((t) => t !== token);
        if (rest.length > 0) errorMarks.set(id, rest);
        else errorMarks.delete(id);
      };
    },
    onRemoved(listener) {
      removalListeners.add(listener);
      return () => removalListeners.delete(listener);
    },
    async observeIdentity(identity) {
      const reason = detectVaultReplacement(last, identity);
      last = identity ?? last;
      if (reason) await discard(reason);
      return reason;
    },
  };
}
