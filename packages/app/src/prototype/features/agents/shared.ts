import type {
  Principal,
  Session,
  Workspace,
} from "@kaiwen-technologies/api-client";
import type { ProtoActivity, ProtoAgent } from "../../data";

export type AgentsAnswer = { items: ProtoAgent[] };
export type WorkspacesAnswer = { items: Workspace[] };
export type SessionsAnswer = { items: Session[] };
export type PrincipalsAnswer = { items: Principal[] };
export type ActivityAnswer = {
  items: ProtoActivity[];
  next_cursor: string | null;
};

/**
 * The client id the documented CLI uses for an agent of the demo registry (docs/INTEGRATION-SPEC.md, "Implemented
 * client integration"). Antigravity has no documented command: it is planned.
 */
export const CLIENT_ID: Record<string, string | undefined> = {
  agt_claude: "claude-code",
  agt_codex: "codex",
};

/** The documented CLI steps for a client: instructions only, never executed by this application. */
export function connectionSteps(client: string): string {
  return [
    `kaiwen-memory connect ${client} --project-dir <PROJECT_DIR> --dry-run`,
    `kaiwen-memory connect ${client} --project-dir <PROJECT_DIR>`,
    "kaiwen-memory integration doctor",
    `kaiwen-memory disconnect ${client} --project-dir <PROJECT_DIR>`,
    "",
  ].join("\n");
}
