import type { Memory, Relation } from '@kaiwen-technologies/api-client';
import { isRedactedMemory } from '../../data';

/** Hard caps of the prototype: the graph never draws more than this. */
export const NODE_CAP = 24;
export const EDGE_CAP = 48;

export interface GraphNode {
  id: string;
  memory: Memory;
  redacted: boolean;
  ring: 0 | 1 | 2;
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
 * The bounded neighbourhood of the centre: each further ring in identifier order.
 * Pure: the same input always gives the same graph.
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

  const nodes = [...ring.entries()]
    .sort(([a, ra], [b, rb]) => ra - rb || byId(a, b))
    .map<GraphNode>(([id, r]) => {
      const memory = byMemory.get(id)!;
      return { id, memory, redacted: isRedactedMemory(memory), ring: r };
    });

  // the cap keeps the relations that hold the graph together: at the centre first, then between the rings
  const weight = (r: Relation): number => {
    const a = ring.get(r.src)!;
    const b = ring.get(r.dst)!;
    return a === b ? 2 : Math.min(a, b);
  };
  const inGraph = live.filter((r) => ring.has(r.src) && ring.has(r.dst));
  if (inGraph.length > EDGE_CAP) truncated = true;
  const kept = inGraph
    .sort((a, b) => weight(a) - weight(b))
    .slice(0, EDGE_CAP)
    .sort((a, b) => byId(a.id, b.id));
  // a memory whose link to the ring inside it was cut is not drawn at all
  const linked = new Set([center]);
  for (const depth of [1, 2]) {
    for (const [id, r] of ring) {
      if (r !== depth) continue;
      const link = kept.some((e) => {
        const other = e.src === id ? e.dst : e.dst === id ? e.src : null;
        return other !== null && ring.get(other) === depth - 1 && linked.has(other);
      });
      if (link) linked.add(id);
    }
  }
  const edges = kept
    .filter((r) => linked.has(r.src) && linked.has(r.dst))
    .map<GraphEdge>((r) => ({ id: r.id, src: r.src, dst: r.dst, kind: r.kind }));
  return { nodes: nodes.filter((n) => linked.has(n.id)), edges, truncated };
}

export interface PlacedNode {
  node: GraphNode;
  /** Its relations with the memory it hangs on (the centre, or a memory next to it); at least one. */
  relations: { kind: string; outgoing: boolean }[];
  /** Memories one relation further away. */
  children: PlacedNode[];
}

export interface RelationGroup {
  kind: string;
  items: PlacedNode[];
}

/**
 * Arranges a graph around its centre: what points at it, and what it points at, grouped by relation type. Every node
 * is placed once. `others` counts the relations that this arrangement does not show (among the memories around it).
 */
export function arrange(
  model: GraphModel,
  centerId: string,
): {
  incoming: RelationGroup[];
  outgoing: RelationGroup[];
  /** Directions in which the centre has any relation, also one that is noted on a memory of the other side. */
  has: { incoming: boolean; outgoing: boolean };
  others: number;
} {
  let shown = 0;
  const place = (node: GraphNode, parentId: string): PlacedNode | null => {
    const relations = model.edges
      .filter(
        (e) =>
          (e.src === node.id && e.dst === parentId) || (e.dst === node.id && e.src === parentId),
      )
      .map((e) => ({ kind: e.kind, outgoing: e.src === parentId }));
    if (relations.length === 0) return null;
    shown += relations.length;
    return { node, relations, children: [] };
  };
  const inner = model.nodes.filter((n) => n.ring === 1).flatMap((n) => place(n, centerId) ?? []);
  for (const n of model.nodes.filter((x) => x.ring === 2)) {
    for (const parent of inner) {
      const child = place(n, parent.node.id);
      if (!child) continue;
      parent.children.push(child);
      break;
    }
  }
  const groups = (outgoing: boolean): RelationGroup[] =>
    EDGE_KINDS.map((kind) => ({
      kind,
      items: inner.filter(
        (p) => p.relations[0]?.kind === kind && p.relations[0].outgoing === outgoing,
      ),
    })).filter((g) => g.items.length > 0);
  return {
    incoming: groups(false),
    outgoing: groups(true),
    has: {
      incoming: model.edges.some((e) => e.dst === centerId),
      outgoing: model.edges.some((e) => e.src === centerId),
    },
    others: model.edges.length - shown,
  };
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
