import type { OperationResult } from '@kaiwen-technologies/platform';
import { discardScope, type DiscardReason, type InvalidationController } from './invalidation';

/*
 * The privacy-freshness policy of ADR-0057: content of a workspace is shown only while a recent check of the
 * daemon's privacy change signal says that nothing held here had to go.
 *
 * Two parts, because a webview slows down the timers of a hidden window. The POLLER asks the daemon (in the
 * Desktop application this part belongs in the native process). The GATE receives the answers, discards, and
 * closes by itself when they stop. Nothing here is connected to a real daemon yet.
 */

/** Pause between the end of one check and the start of the next. */
export const PRIVACY_CHECK_INTERVAL_MS = 5_000;
/** A check that takes longer counts as no check. */
export const PRIVACY_CHECK_TIMEOUT_MS = 2_000;
/** Content is hidden when the last successful check STARTED longer ago than this. */
export const PRIVACY_MAX_AGE_MS = 10_000;

/** How late the end of the maximum age can be noticed after sleep, when timers did not run. */
const EXPIRY_TICK_MS = 1_000;

/** `now` must keep running while the computer sleeps (wall-clock time does, `performance.now()` may not). */
export interface FreshnessClock {
  now(): number;
  setTimeout(callback: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

const systemClock: FreshnessClock = {
  now: () => Date.now(),
  setTimeout: (callback, ms) => setTimeout(callback, ms),
  clearTimeout: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

/** One finished check. `startedAt` is the clock's time when the question was sent, not when it was answered. */
export interface PrivacyCheck {
  readonly number: number;
  readonly startedAt: number;
  /** The answer of the operation `privacy_state`; undefined when there was none. */
  readonly result: OperationResult | undefined;
}

/**
 * - `checking`: no answer yet, or the window was just shown again
 * - `open`: content may be shown
 * - `unavailable`: no recent successful check
 * - `refused`: the daemon refused; what was held is discarded
 */
export type PrivacyGateState = 'checking' | 'open' | 'unavailable' | 'refused';

export interface PrivacyGate {
  /** Stable primitive for useSyncExternalStore. */
  getState(): PrivacyGateState;
  subscribe(listener: () => void): () => void;
  /**
   * True while something held here still has to be discarded: a draft that is saved now could quote what was redacted.
   */
  discardDue(): boolean;
  /** Report a finished check. Resolves when a discard it caused is done. */
  accept(check: PrivacyCheck): Promise<void>;
  /**
   * Hide content now (after sleep, window shown again). Checks up to number `started` no longer count: only one
   * that starts from here on can open the gate.
   */
  close(started: number): void;
  /** Hide content for good and release the timer. */
  dispose(): void;
}

interface Tokens {
  readonly vault: string;
  readonly privacy: string;
}

function tokensOf(result: OperationResult): Tokens | undefined {
  if (!result.ok || typeof result.data !== 'object' || result.data === null) return undefined;
  const { vault_token: vault, privacy_token: privacy } = result.data as Record<string, unknown>;
  return typeof vault === 'string' && vault !== '' && typeof privacy === 'string' && privacy !== ''
    ? { vault, privacy }
    : undefined;
}

/**
 * Refusals of THIS operation that say that held content must go. `FORBIDDEN` and `NOT_FOUND` mean it only here:
 * from any other operation they are ordinary refusals.
 */
const REFUSALS: Readonly<Record<string, DiscardReason>> = {
  FORBIDDEN: 'redaction',
  NOT_FOUND: 'redaction',
  REDACTION_PENDING: 'redaction',
  UNAUTHENTICATED: 'credential_changed',
};

export function createPrivacyGate(options: {
  readonly invalidation: Pick<InvalidationController, 'discard'>;
  readonly workspaceId: string;
  readonly clock?: FreshnessClock;
}): PrivacyGate {
  const clock = options.clock ?? systemClock;
  const listeners = new Set<() => void>();
  let state: PrivacyGateState = 'checking';
  let vault: string | undefined;
  let privacy: string | undefined;
  /**
   * A discard that is due: kept until it succeeded, so that a failed one is repeated before anything is shown. A
   * new gate owes one: the cache may hold content of an earlier window that no check was compared with.
   */
  let owed: DiscardReason | undefined = 'workspace_changed';
  let last = Number.NEGATIVE_INFINITY;
  /** Checks up to this number may not open the gate, not even one whose discard is still running. */
  let closed = Number.NEGATIVE_INFINITY;
  let shownSince = 0;
  let timer: unknown;
  let disposed = false;

  const set = (next: PrivacyGateState) => {
    if (next !== 'open' && timer !== undefined) {
      clock.clearTimeout(timer);
      timer = undefined;
    }
    if (state === next) return;
    state = next;
    for (const l of [...listeners]) l();
  };
  /** A clock that went backwards proves nothing, so it counts as expired. */
  const remaining = (startedAt: number) => {
    const age = clock.now() - startedAt;
    return age < 0 ? 0 : PRIVACY_MAX_AGE_MS - age;
  };
  /** Looks again at least every second: a timer for the whole time would be late by the time slept. */
  const watch = () => {
    const left = remaining(shownSince);
    timer = left > 0 ? clock.setTimeout(watch, Math.min(left, EXPIRY_TICK_MS)) : undefined;
    if (left <= 0) set('unavailable');
  };
  /** A discard of everything is never replaced by one of the workspace. */
  const owe = (reason: DiscardReason) => {
    if (owed === undefined || discardScope(owed, options.workspaceId) !== undefined) owed = reason;
  };

  return {
    // also correct when the timer is late: a sleeping computer or a throttled window
    getState: () => (state === 'open' && remaining(shownSince) <= 0 ? 'unavailable' : state),
    discardDue: () => owed !== undefined,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    async accept({ number, startedAt, result }) {
      if (disposed || number <= last) return; // late or repeated
      last = number;
      // the timer is late: say so first, or a listener that already saw `unavailable` misses the next `open`
      if (state === 'open' && remaining(shownSince) <= 0) set('unavailable');
      const tokens = result && tokensOf(result);
      const refusal = result === undefined || result.ok ? undefined : REFUSALS[result.error.code];
      if (refusal !== undefined) {
        owe(refusal);
        privacy = undefined; // the vault is remembered: it can be replaced before access returns
        set('refused');
      } else if (tokens === undefined) {
        // no answer or an unknown one is no check: the age of the last one decides, and without one say so
        if (state === 'checking') set('unavailable');
        return;
      } else {
        if (vault !== undefined && vault !== tokens.vault) owe('vault_replaced');
        else if (privacy !== undefined && privacy !== tokens.privacy) owe('redaction');
        ({ vault, privacy } = tokens);
        if (owed !== undefined) set('checking'); // off the screen before the discard, which is asynchronous
      }
      if (owed !== undefined) {
        const reason = owed;
        await options.invalidation.discard(reason, options.workspaceId);
        // another answer may have arrived meanwhile and owes its own discard
        if (last !== number || disposed) return;
        owed = undefined;
      }
      if (tokens === undefined || number <= closed || remaining(startedAt) <= 0) return;
      if (timer !== undefined) clock.clearTimeout(timer);
      shownSince = startedAt;
      watch();
      set('open');
    },
    close(started) {
      if (disposed) return;
      closed = started;
      last = Math.max(last, started);
      if (state !== 'refused') set('checking');
    },
    dispose() {
      disposed = true;
      set('checking');
      listeners.clear();
    },
  };
}

export interface PrivacyPoller {
  /** Hide content and ask at once: after sleep, or when the window is shown again. */
  recheck(): void;
  /** Ask at once and leave the content where it is: the window got the focus back but was never hidden. */
  checkNow(): void;
  stop(): void;
}

/**
 * Asks at once, and again `PRIVACY_CHECK_INTERVAL_MS` after each answer. One question at a time. `check` calls the
 * operation `privacy_state` of the workspace; a rejection counts as no answer.
 */
export function startPrivacyPolling(options: {
  readonly gate: PrivacyGate;
  readonly check: (signal: AbortSignal) => Promise<OperationResult>;
  readonly clock?: FreshnessClock;
  /** Told when a discard failed; content stays hidden and the next check repeats it. */
  readonly onError?: (error: unknown) => void;
}): PrivacyPoller {
  const clock = options.clock ?? systemClock;
  let number = 0;
  let stopped = false;
  let next: unknown;
  let current: AbortController | undefined;

  const run = () => {
    next = undefined;
    const mine = (number += 1);
    const startedAt = clock.now();
    const controller = new AbortController();
    current = controller;
    let settled = false;
    const finish = (result: OperationResult | undefined) => {
      if (settled) return;
      settled = true;
      clock.clearTimeout(timeout);
      if (stopped || mine !== number) return;
      next = clock.setTimeout(run, PRIVACY_CHECK_INTERVAL_MS);
      options.gate.accept({ number: mine, startedAt, result }).catch((e: unknown) => {
        options.onError?.(e);
      });
    };
    const timeout = clock.setTimeout(() => {
      finish(undefined);
      controller.abort();
    }, PRIVACY_CHECK_TIMEOUT_MS);
    void (async () => options.check(controller.signal))().then(finish, () => finish(undefined));
  };
  const cancel = () => {
    if (next !== undefined) clock.clearTimeout(next);
    next = undefined;
    current?.abort();
  };

  run();
  return {
    recheck() {
      if (stopped) return;
      options.gate.close(number);
      cancel();
      run();
    },
    checkNow() {
      if (stopped || next === undefined) return; // a question is already on its way
      cancel();
      run();
    },
    stop() {
      stopped = true;
      cancel();
      options.gate.dispose();
    },
  };
}
