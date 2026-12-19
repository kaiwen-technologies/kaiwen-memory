import type {
  Memory,
  Project,
  Session,
  Workspace,
} from "@kaiwen-technologies/api-client";
import type { ProtoAgent } from "../../data";

export type WorkspacesAnswer = { items: Workspace[] };
export type ProjectsAnswer = { items: Project[] };
export type MemoriesAnswer = { items: Memory[]; next_cursor: string | null };
export type SessionsAnswer = { items: Session[] };
export type AgentsAnswer = { items: ProtoAgent[] };

/** Bounded reads: the handler caps a page at 200. A longer list is said to be partial, never fetched whole. */
export const PAGE_LIMIT = 200;

export const projectLink = (projectId: string, workspaceId: string): string =>
  `/app/projects/${encodeURIComponent(projectId)}?workspace=${encodeURIComponent(workspaceId)}`;

/** A redacted record keeps its row but has no title or text. */
export const isMasked = (m: Memory): boolean =>
  m.title === "" && m.content === "";

export function excerpt(text: string, max = 140): string {
  return text.length <= max ? text : `${text.slice(0, max).trimEnd()}…`;
}
