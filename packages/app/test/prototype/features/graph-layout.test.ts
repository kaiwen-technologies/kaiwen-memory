import type { Memory, Relation } from '@kaiwen-technologies/api-client';
import { describe, expect, it } from 'vitest';
import { EDGE_CAP, arrange, buildGraph } from '../../../src/prototype/features/graph/layout';

const memory = (id: string) => ({ id, title: id, content: id, status: 'active' }) as Memory;
const relation = (id: string, src: string, dst: string, kind: string) =>
  ({ id, src, dst, kind, removed_at: null }) as unknown as Relation;

describe('graph arrangement', () => {
  it('places every node once by direction and type, and counts every relation', () => {
    const model = buildGraph(
      ['c', 'in1', 'in2', 'out', 'far'].map(memory),
      [
        relation('r1', 'in1', 'c', 'supports'),
        relation('r2', 'in2', 'c', 'supports'),
        relation('r3', 'c', 'out', 'depends_on'),
        relation('r4', 'out', 'c', 'contradicts'),
        relation('r5', 'far', 'in1', 'derived_from'),
        relation('r6', 'in1', 'in2', 'related_to'),
      ],
      { centerId: 'c', depth: 2, showArchived: false, showRedacted: true },
    );
    const map = arrange(model, 'c');
    expect(map.incoming.map((g) => [g.kind, g.items.map((p) => p.node.id)])).toEqual([
      ['supports', ['in1', 'in2']],
    ]);
    expect(map.outgoing.map((g) => [g.kind, g.items.map((p) => p.node.id)])).toEqual([
      ['depends_on', ['out']],
    ]);
    // the second relation of the same pair stays on the node
    expect(map.outgoing[0]?.items[0]?.relations).toEqual([
      { kind: 'depends_on', outgoing: true },
      { kind: 'contradicts', outgoing: false },
    ]);
    expect(map.incoming[0]?.items[0]?.children.map((c) => c.node.id)).toEqual(['far']);
    // only in1 - in2 is not shown
    expect(map.others).toBe(1);
  });

  it('knows both directions of a memory that is placed on one side', () => {
    const model = buildGraph(
      ['c', 'n'].map(memory),
      [relation('r1', 'n', 'c', 'supports'), relation('r2', 'c', 'n', 'depends_on')],
      { centerId: 'c', depth: 1, showArchived: false, showRedacted: true },
    );
    const map = arrange(model, 'c');
    expect(map.outgoing).toEqual([]);
    expect(map.has).toEqual({ incoming: true, outgoing: true });
    expect(map.incoming[0]?.items[0]?.relations).toHaveLength(2);
    expect(map.others).toBe(0);
  });

  it('keeps the links to the centre when the relation limit cuts, so every drawn memory is placed', () => {
    const ids = Array.from({ length: 12 }, (_, i) => `n${String(i).padStart(2, '0')}`);
    const among = ids.flatMap((a, i) =>
      ids.slice(i + 1).map((b) => relation(`a-${a}-${b}`, a, b, 'related_to')),
    );
    const model = buildGraph(
      ['c', ...ids].map(memory),
      [...among, ...ids.map((id) => relation(`z-${id}`, id, 'c', 'supports'))],
      { centerId: 'c', depth: 1, showArchived: false, showRedacted: true },
    );
    expect(model.truncated).toBe(true);
    expect(model.edges).toHaveLength(EDGE_CAP);
    const map = arrange(model, 'c');
    expect(map.incoming[0]?.items).toHaveLength(ids.length);
    expect(map.others).toBe(EDGE_CAP - ids.length);
  });
});
