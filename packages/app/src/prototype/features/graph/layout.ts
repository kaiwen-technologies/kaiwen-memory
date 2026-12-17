import type { Memory, Relation } from '@kaiwen-technologies/api-client';
import { isRedactedMemory } from '../../data';

/** Hard caps of the prototype: the graph never draws more than this. */
export const NODE_CAP = 24;
export const EDGE_CAP = 48;
export const VIEW_W = 640;
export const VIEW_H = 520;
const CX = VIEW_W / 2;
const CY = VIEW_H / 2;
const RING_RADIUS = [0, 130, 232] as const;

export interface GraphNode {
  id: string;
  memory: Memory;
  redacted: boolean;
  ring: 0 | 1 | 2;
  x: number;
  y: number;
}

export interface GraphEdge {
  id: string;
  src: string;
  dst: string;
  kind: string;
}

export interface GraphModel {
  nodes: GraphNode[];
  edges: GraphEdge[];
  /** True when memories or relations were left out because of the caps. */
  truncated: boolean;
}

export interface GraphOptions {
  centerId: string | null;
  depth: 1 | 2;
  showArchived: boolean;
  showRedacted: boolean;
}

const round = (n: number): number => Math.round(n * 10) / 10;
const byId = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** Memories that may appear at all, after the visibility switches. */
export function visibleMemories(memories: Memory[], o: GraphOptions): Memory[] {
  return memories.filter(
    (m) => (o.showArchived || m.status !== 'archived') && (o.showRedacted || !isRedactedMemory(m)),
  );
}

/** The memory with most relations among the visible ones (ties by identifier): the default centre. */
export function defaultCenter(memories: Memory[], relations: Relation[]): string | null {
  const ids = new Set(memories.map((m) => m.id));
  const degree = new Map<string, number>();
  for (const r of relations) {
    if (r.removed_at || !ids.has(r.src) || !ids.has(r.dst)) continue;
    degree.set(r.src, (degree.get(r.src) ?? 0) + 1);
    degree.set(r.dst, (degree.get(r.dst) ?? 0) + 1);
  }
  let best: string | null = null;
  for (const id of [...ids].sort(byId)) {
    if (best === null || (degree.get(id) ?? 0) > (degree.get(best) ?? 0)) best = id;
  }
  return best;
}

/**
 * Deterministic concentric layout: the centre in the middle, each further ring placed by identifier order at equal
 * angles starting at the top. Pure: the same input always gives the same coordinates.
 */
export function buildGraph(memories: Memory[], relations: Relation[], o: GraphOptions): GraphModel {
  const pool = visibleMemories(memories, o);
  const byMemory = new Map(pool.map((m) => [m.id, m] as const));
  const center =
    o.centerId && byMemory.has(o.centerId) ? o.centerId : defaultCenter(pool, relations);
  if (!center) return { nodes: [], edges: [], truncated: false };

  const live = relations
    .filter((r) => !r.removed_at && byMemory.has(r.src) && byMemory.has(r.dst) && r.src !== r.dst)
    .sort((a, b) => byId(a.id, b.id));
  const neighbours = (id: string): string[] =>
    [
      ...new Set(
        live.filter((r) => r.src === id || r.dst === id).map((r) => (r.src === id ? r.dst : r.src)),
      ),
    ].sort(byId);

  const ring = new Map<string, 0 | 1 | 2>([[center, 0]]);
  let truncated = false;
  for (const depth of [1, 2] as const) {
    if (depth > o.depth) break;
    const frontier = [...ring.entries()].filter(([, r]) => r === depth - 1).map(([id]) => id);
    for (const id of frontier.sort(byId)) {
      for (const n of neighbours(id)) {
        if (ring.has(n)) continue;
        if (ring.size >= NODE_CAP) {
          truncated = true;
          continue;
        }
        ring.set(n, depth);
      }
    }
  }

  const nodes: GraphNode[] = [];
  for (const r of [0, 1, 2] as const) {
    const ids = [...ring.entries()]
      .filter(([, v]) => v === r)
      .map(([id]) => id)
      .sort(byId);
    ids.forEach((id, i) => {
      const angle =
        -Math.PI / 2 +
        (2 * Math.PI * i) / Math.max(ids.length, 1) +
        (r === 2 ? Math.PI / ids.length : 0);
      const radius = RING_RADIUS[r];
      const memory = byMemory.get(id)!;
      nodes.push({
        id,
        memory,
        redacted: isRedactedMemory(memory),
        ring: r,
        x: round(CX + radius * Math.cos(angle)),
        y: round(CY + radius * Math.sin(angle)),
      });
    });
  }

  const inGraph = live.filter((r) => ring.has(r.src) && ring.has(r.dst));
  if (inGraph.length > EDGE_CAP) truncated = true;
  const edges = inGraph
    .slice(0, EDGE_CAP)
    .map<GraphEdge>((r) => ({ id: r.id, src: r.src, dst: r.dst, kind: r.kind }));
  return { nodes, edges, truncated };
}

/** Line style per relation type: never colour alone. */
export const EDGE_STYLE: Record<string, { dash: string; width: number }> = {
  related_to: { dash: '1 5', width: 2 },
  depends_on: { dash: '', width: 2.5 },
  derived_from: { dash: '9 4', width: 2 },
  supports: { dash: '12 3 2 3', width: 2 },
  contradicts: { dash: '4 2', width: 3 },
  supersedes: { dash: '18 4', width: 2 },
};
export const EDGE_KINDS = Object.keys(EDGE_STYLE);
