import type { DiscardReason } from '@kaiwen-technologies/api-client';
import { useQueryClient } from '@tanstack/react-query';
import { useInvalidation } from '../../state/invalidation-provider';
import { PlatformProvider, usePlatform } from '../../state/platform';
import * as React from 'react';
import { createPrototypeAdapter } from '../data/adapter';
import { DEFAULT_SCENARIO, datasetFor, type ScenarioId } from '../data/scenarios';
import { DemoStore } from '../data/store';
import { WS } from '../data/fixtures';

export interface DemoValue {
  store: DemoStore;
  scenario: ScenarioId;
  /** Changes the scenario. Switching to or from `empty` reloads the starting data; other switches keep edits. */
  setScenario: (scenario: ScenarioId) => void;
  /** Restores the starting data and the `normal` scenario. */
  resetDemo: () => void;
  /** Incremented by every reset or scenario change; use it to key state that must not survive them. */
  generation: number;
  workspaceId: string;
  /** Switching workspace discards the cached data of the previous one. */
  setWorkspaceId: (id: string) => void;
  /** null = all projects. */
  projectId: string | null;
  setProjectId: (id: string | null) => void;
}

const DemoContext = React.createContext<DemoValue | null>(null);

export const DEFAULT_WORKSPACE_ID: string = WS.acme;

export interface DemoProviderProps {
  /** Inject a store in tests. */
  store?: DemoStore;
  initialScenario?: ScenarioId;
  /** Delay of the `loading` scenario (tests pass a small value). */
  delayMs?: number;
  children: React.ReactNode;
}

/**
 * Owns the synthetic store, the selected scenario and the workspace/project context, and mounts a NESTED
 * `PlatformProvider` whose adapter serves the store. Everything below (the whole prototype) reads data only through
 * that adapter; the rest of the application keeps its own platform. All state is in memory: nothing is stored.
 */
export function DemoProvider({
  store: injected,
  initialScenario,
  delayMs,
  children,
}: DemoProviderProps) {
  const outer = usePlatform();
  const { controller } = useInvalidation();
  const queryClient = useQueryClient();
  const [store] = React.useState(() => injected ?? new DemoStore());
  const [scenario, setScenarioState] = React.useState<ScenarioId>(
    () => initialScenario ?? DEFAULT_SCENARIO,
  );
  const [generation, setGeneration] = React.useState(0);
  const [workspaceId, setWorkspaceState] = React.useState(DEFAULT_WORKSPACE_ID);
  const [projectId, setProjectId] = React.useState<string | null>(null);
  // A reset or scenario change must discard the cached data AFTER the new adapter is in place: discarding right away
  // lets the observers refetch through the previous adapter and cache its answer (a failure from `disconnected`, or
  // unrestricted data from `normal`) under the fresh key. The reason is parked here and applied in an effect.
  const pendingDiscard = React.useRef<DiscardReason | null>(null);
  const workspaceRef = React.useRef(workspaceId);
  React.useEffect(() => {
    workspaceRef.current = workspaceId;
  });

  // a scenario given at start (tests, links) selects the matching dataset once
  React.useState(() => {
    if (datasetFor(scenario) !== store.currentDataset) store.reset(datasetFor(scenario));
    return null;
  });

  const adapter = React.useMemo(
    () =>
      createPrototypeAdapter(store, scenario, {
        ...(delayMs !== undefined ? { delayMs } : {}),
        systemTheme: outer.getSystemTheme(),
        systemLocale: outer.getSystemLocale(),
      }),
    // `generation` re-creates the adapter (fresh failure budgets) after a reset or a scenario change
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [store, scenario, generation, delayMs, outer],
  );

  const setScenario = React.useCallback(
    (next: ScenarioId) => {
      if (datasetFor(next) !== store.currentDataset) store.reset(datasetFor(next));
      setScenarioState(next);
      setGeneration((g) => g + 1);
      // the visible content may change completely (authorization, redaction): discard everything (see the effect)
      pendingDiscard.current = 'authorization_changed';
    },
    [store],
  );

  const resetDemo = React.useCallback(() => {
    store.reset('normal');
    setScenarioState(DEFAULT_SCENARIO);
    setWorkspaceState(DEFAULT_WORKSPACE_ID);
    setProjectId(null);
    setGeneration((g) => g + 1);
    pendingDiscard.current = 'vault_replaced';
  }, [store]);

  React.useEffect(() => {
    const reason = pendingDiscard.current;
    if (reason === null) return;
    pendingDiscard.current = null;
    void (async () => {
      await controller.discard(reason);
      // `discard` only removes queries that hold data or are loading: a read that FAILED (for example every read of
      // the `disconnected` scenario) holds nothing to discard and would stay failed under the new adapter, so the
      // failed reads are reset here and the mounted ones refetch.
      await queryClient.resetQueries({ predicate: (q) => q.state.status === 'error' });
    })();
  }, [generation, controller, queryClient]);

  const setWorkspaceId = React.useCallback(
    (id: string) => {
      const previous = workspaceRef.current;
      if (id === previous) return;
      setWorkspaceState(id);
      setProjectId(null);
      void controller.discard('workspace_changed', previous);
    },
    [controller],
  );

  const value = React.useMemo<DemoValue>(
    () => ({
      store,
      scenario,
      setScenario,
      resetDemo,
      generation,
      workspaceId,
      setWorkspaceId,
      projectId,
      setProjectId,
    }),
    [store, scenario, setScenario, resetDemo, generation, workspaceId, setWorkspaceId, projectId],
  );

  return (
    <DemoContext.Provider value={value}>
      <PlatformProvider adapter={adapter}>{children}</PlatformProvider>
    </DemoContext.Provider>
  );
}

export function useDemo(): DemoValue {
  const v = React.useContext(DemoContext);
  if (!v) throw new Error('useDemo must be used inside <DemoProvider>');
  return v;
}
