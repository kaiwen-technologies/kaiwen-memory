import type {
  Principal,
  Project,
  Workspace,
} from "@kaiwen-technologies/api-client";
import type { SimApi } from "./sim";

export type WorkspacesAnswer = { items: Workspace[] };
export type ProjectsAnswer = { items: Project[] };
export type PrincipalsAnswer = { items: Principal[] };

export interface WorkspaceRow {
  id: string;
  name: string;
  description: string;
  createdAt: string;
  createdBy: string | null;
  simulated: boolean;
  /** True when a simulated edit changed the name or description of a demo workspace. */
  edited: boolean;
}

/** Demo workspaces (with any simulated edit applied) followed by the simulated, session-only ones. */
export function mergeRows(
  items: readonly Workspace[],
  sim: SimApi,
): WorkspaceRow[] {
  const real = items.map<WorkspaceRow>((w) => {
    const e = sim.edits[w.id];
    return {
      id: w.id,
      name: e?.name ?? w.name,
      description: e?.description ?? "",
      createdAt: w.created_at,
      createdBy: w.created_by,
      simulated: false,
      edited: e !== undefined,
    };
  });
  const created = sim.created.map<WorkspaceRow>((w) => {
    const e = sim.edits[w.id];
    return {
      id: w.id,
      name: e?.name ?? w.name,
      description: e?.description ?? w.description,
      createdAt: w.createdAt,
      createdBy: null,
      simulated: true,
      edited: e !== undefined,
    };
  });
  return [...real, ...created];
}
