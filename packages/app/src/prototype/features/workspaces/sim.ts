import * as React from "react";
import { DEMO_NOW, type DemoStore } from "../../data";
import { useDemo } from "../../shell";

/**
 * SIMULATED workspace creation and editing. The daemon API has no operation to create or rename a workspace and the
 * prototype's handlers do not serve one, so these changes live only in this module's memory: they never reach the
 * synthetic store, never become the active workspace and are discarded by "Reset demo" (the `generation` changes).
 * Nothing touches a filesystem.
 */
export interface SimWorkspace {
  id: string;
  name: string;
  description: string;
  createdAt: string;
}
export interface SimEdit {
  name: string;
  description: string;
}
interface SimState {
  generation: number;
  created: readonly SimWorkspace[];
  edits: Readonly<Record<string, SimEdit>>;
}

export const SIM_PREFIX = "sim_ws_";
export const isSimulatedId = (id: string): boolean => id.startsWith(SIM_PREFIX);

const states = new WeakMap<DemoStore, SimState>();
const listeners = new Set<() => void>();

function read(store: DemoStore, generation: number): SimState {
  const s = states.get(store);
  if (s && s.generation === generation) return s;
  const fresh: SimState = { generation, created: [], edits: {} };
  states.set(store, fresh);
  return fresh;
}

function write(store: DemoStore, next: SimState): void {
  states.set(store, next);
  for (const l of listeners) l();
}

const subscribe = (l: () => void): (() => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export interface SimApi {
  created: readonly SimWorkspace[];
  edits: Readonly<Record<string, SimEdit>>;
  create: (input: SimEdit) => SimWorkspace;
  edit: (id: string, input: SimEdit) => void;
}

export function useSimWorkspaces(): SimApi {
  const { store, generation } = useDemo();
  const state = React.useSyncExternalStore(
    subscribe,
    () => read(store, generation),
    () => read(store, generation),
  );
  return React.useMemo<SimApi>(
    () => ({
      created: state.created,
      edits: state.edits,
      create: (input) => {
        const cur = read(store, generation);
        const item: SimWorkspace = {
          id: `${SIM_PREFIX}${cur.created.length + 1}`,
          name: input.name,
          description: input.description,
          createdAt: DEMO_NOW,
        };
        write(store, { ...cur, created: [...cur.created, item] });
        return item;
      },
      edit: (id, input) => {
        const cur = read(store, generation);
        write(store, { ...cur, edits: { ...cur.edits, [id]: input } });
      },
    }),
    [state, store, generation],
  );
}

export type NameError = "required" | "tooShort" | "tooLong" | "duplicate";
export const NAME_MIN = 2;
export const NAME_MAX = 60;
export const DESCRIPTION_MAX = 200;

/** Validation of the simulated form (names are compared case-insensitively against every other workspace). */
export function validateName(
  name: string,
  others: readonly string[],
): NameError | null {
  const v = name.trim();
  if (v === "") return "required";
  if (v.length < NAME_MIN) return "tooShort";
  if (v.length > NAME_MAX) return "tooLong";
  if (others.some((o) => o.trim().toLowerCase() === v.toLowerCase()))
    return "duplicate";
  return null;
}
