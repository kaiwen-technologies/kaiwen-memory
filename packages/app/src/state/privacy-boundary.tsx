import {
  createPrivacyGate,
  startPrivacyPolling,
  type PrivacyGate,
  type InMemoryDraftStore,
  type PrivacyGateState,
} from '@kaiwen-technologies/api-client';
import type { PlatformAdapter } from '@kaiwen-technologies/platform';
import { toast } from '@kaiwen-technologies/ui';
import * as React from 'react';
import { useBlockCommandPalette } from './command-provider';
import { rememberFocus, returnFocus, type FocusPlace } from './focus-return';
import { useInvalidation } from './invalidation-provider';
import { usePlatform } from './platform';
import { SUSPENDED_AFTER_MS, watchWindow } from './window-lifecycle';

/**
 * On the root element while content is covered: `now` until React has removed the content, then `settled`. The rules
 * are in packages/ui/src/styles/index.css. The attribute takes effect with the next picture, also for dialogs, menus
 * and notifications, which live outside the content.
 */
export const COVER_ATTRIBUTE = 'data-privacy-covered';

/** `hidden`: the window cannot be seen, whatever the gate says. */
export type PrivacyCoverState = Exclude<PrivacyGateState, 'open'> | 'hidden';

/**
 * One time the window was hidden, for the demo menu: a person can check a real sleep or lock without recording the
 * screen. It says what the page knows. What was on the screen only the person can see.
 */
export interface PrivacyEpisode {
  readonly hiddenAt: number;
  /** The page did not run for this long, as in a sleep. */
  readonly pausedMs: number;
  /** It stopped running before it was told to hide. */
  readonly late: boolean;
  /** Undefined while the content is still covered. */
  readonly contentAt?: number;
}
const EPISODES_KEPT = 4;

interface Session {
  readonly workspaceId: string;
  readonly platform: PlatformAdapter;
  readonly gate: PrivacyGate;
  readonly episodes: readonly PrivacyEpisode[];
  subscribe(listener: () => void): () => void;
  /** Undefined while content may be shown. */
  cover(): PrivacyCoverState | undefined;
  /** React has replaced the content by the cover, or is about to remove the cover. */
  settled(value: boolean): void;
  stop(): void;
}

function startSession(
  workspaceId: string,
  platform: PlatformAdapter,
  options: {
    readonly invalidation: Parameters<typeof createPrivacyGate>[0]['invalidation'];
    readonly check: Parameters<typeof startPrivacyPolling>[0]['check'];
    readonly drafts: InMemoryDraftStore;
  },
): Session {
  const gate = createPrivacyGate({ invalidation: options.invalidation, workspaceId });
  const listeners = new Set<() => void>();
  let hidden = false;
  let settled = false;
  let stopped = false;
  let covered = true;
  let hadFocus = false;
  let stopFocus: (() => void) | undefined;
  const episodes: PrivacyEpisode[] = [];
  /** Changes the last episode, or begins one when the content came back since. */
  const note = (change: Partial<PrivacyEpisode>) => {
    const last = episodes.at(-1);
    if (last && last.contentAt === undefined)
      episodes[episodes.length - 1] = { ...last, ...change };
    else
      episodes.push({
        hiddenAt: Date.now(),
        pausedMs: 0,
        late: false,
        ...change,
      });
    if (episodes.length > EPISODES_KEPT) episodes.shift();
  };
  // kept with the unsaved input, so a redaction or an ended access drops it too: it can contain the name of a record
  const focus = {
    vaultId: '',
    lineageId: '',
    principalId: '',
    workspaceId,
    recordId: '\u0000focus',
    baseRevision: 0,
  };
  const cover = (): PrivacyCoverState | undefined => {
    if (hidden) return 'hidden';
    const state = gate.getState();
    return state === 'open' ? undefined : state;
  };
  const mark = () => {
    if (stopped) return; // the cover is removed after its session
    const root = document.documentElement;
    if (cover() === undefined) root.removeAttribute(COVER_ATTRIBUTE);
    else root.setAttribute(COVER_ATTRIBUTE, settled ? 'settled' : 'now');
  };
  const changed = () => {
    const now = cover() !== undefined;
    if (now && !covered) {
      stopFocus?.();
      const place = rememberFocus(); // before the cover takes the focus away
      hadFocus = place !== undefined;
      if (place && !gate.discardDue()) options.drafts.save(focus, place);
    } else if (!now && covered) {
      if (episodes.at(-1)?.contentAt === undefined && episodes.length > 0)
        note({ contentAt: Date.now() });
      if (hadFocus) stopFocus = returnFocus(options.drafts.get<FocusPlace>(focus)?.value);
      options.drafts.delete(workspaceId, focus.recordId);
      hadFocus = false;
    }
    covered = now;
    mark();
    // notifications can name a record and live outside the content; also those that arrived while it was covered
    toast.close();
    for (const l of [...listeners]) l();
  };
  const offGate = gate.subscribe(changed);
  const poller = startPrivacyPolling({ gate, check: options.check });
  const offWindow = watchWindow({
    hidden() {
      note({});
      hidden = true;
      changed();
    },
    shown() {
      poller.recheck(); // closes the gate first: the content waits for an answer to a question asked from here on
      hidden = false;
      changed();
    },
    focused: () => poller.checkNow(),
    suspended(since) {
      // Told in time, the page hid while its timer still ran; told on waking, only after the whole pause. The content
      // may already be back when the timer runs again.
      const afterPause = (at: number) => at - since > SUSPENDED_AFTER_MS;
      const last = episodes.at(-1);
      const pausedMs = Math.max(0, Date.now() - since);
      if (last && (last.contentAt === undefined || afterPause(last.contentAt)))
        episodes[episodes.length - 1] = {
          ...last,
          pausedMs: last.pausedMs + pausedMs,
          late: last.late || afterPause(last.hiddenAt),
        };
      else note({ pausedMs, late: true });
      poller.recheck();
    },
  });
  mark();
  return {
    workspaceId,
    platform,
    gate,
    episodes,
    cover,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    settled(value) {
      settled = value;
      mark();
    },
    stop() {
      stopped = true;
      stopFocus?.();
      options.drafts.delete(workspaceId, focus.recordId);
      offWindow();
      offGate();
      poller.stop();
      listeners.clear();
      document.documentElement.removeAttribute(COVER_ATTRIBUTE);
    },
  };
}

const PrivacyContext = React.createContext<Session | null>(null);

export interface PrivacyBoundaryProps {
  workspaceId: string;
  /** Shown instead of the content. It must not contain anything from the workspace. */
  cover: (state: PrivacyCoverState) => React.ReactNode;
  children: React.ReactNode;
}

/**
 * Shows the content of a workspace only while the window can be seen and a recent check of the privacy change signal
 * allows it (ADR-0057). Otherwise the content is not mounted, so its text is not in the page. Reads of the content
 * cannot start before the first check.
 */
export function PrivacyBoundary({ workspaceId, cover, children }: PrivacyBoundaryProps) {
  const platform = usePlatform();
  const { controller, drafts } = useInvalidation();
  const [session, setSession] = React.useState<Session | null>(null);

  // another adapter can be another daemon or another principal: start from nothing
  React.useLayoutEffect(() => {
    const started = startSession(workspaceId, platform, {
      invalidation: controller,
      drafts,
      check: (signal) =>
        platform.call({
          operationId: 'privacy_state',
          path: { workspace_id: workspaceId },
          signal,
        }),
    });
    // the session has timers and listeners, so it can only be made here; until then the cover is shown
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSession(started);
    return () => {
      started.stop();
      setSession(null);
    };
  }, [workspaceId, controller, drafts, platform]);

  const subscribe = React.useCallback(
    (l: () => void) => session?.subscribe(l) ?? (() => undefined),
    [session],
  );
  // a session of the previous workspace or adapter says nothing about this one
  const read = (): PrivacyCoverState | undefined =>
    session?.workspaceId === workspaceId && session.platform === platform
      ? session.cover()
      : 'checking';
  const state = React.useSyncExternalStore(subscribe, read, read);

  return (
    <PrivacyContext.Provider value={session}>
      {state === undefined ? children : <Cover session={session}>{cover(state)}</Cover>}
    </PrivacyContext.Provider>
  );
}

function Cover({ session, children }: { session: Session | null; children: React.ReactNode }) {
  // the command palette lives outside the content and holds what was typed into it; it stays closed under the cover
  useBlockCommandPalette();
  // runs in the same step in which React removed the content
  React.useLayoutEffect(() => {
    session?.settled(true);
    return () => session?.settled(false);
  }, [session]);
  return <div data-privacy-cover="">{children}</div>;
}

/** The last times the window was hidden, oldest first; read them when they are shown. */
export function usePrivacyEpisodes(): readonly PrivacyEpisode[] {
  return React.useContext(PrivacyContext)?.episodes ?? [];
}

/** Whether this build has the boundary (the desktop build), to offer its demo controls. */
export function useHasPrivacyBoundary(): boolean {
  return React.useContext(PrivacyContext) !== null;
}

/**
 * True when content is being removed because of the boundary and unsaved input may be kept in memory: not when a
 * discard is due, because the input can quote what was redacted. Read it while unmounting.
 */
export function useMayKeepInput(): () => boolean {
  const session = React.useContext(PrivacyContext);
  return React.useCallback(
    () => session !== null && session.cover() !== undefined && !session.gate.discardDue(),
    [session],
  );
}
