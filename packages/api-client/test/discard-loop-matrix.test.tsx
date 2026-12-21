import { QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react';
import { MockPlatformAdapter } from '@kaiwen-technologies/platform';
import { describe, expect, it, vi } from 'vitest';
import {
  ApiCallError,
  attachErrorDiscard,
  createInvalidationController,
  createQueryClient,
  epochStoreFor,
  queryKeys,
  useOperationQuery,
} from '../src';

/**
 * Loop-safety and privacy matrix of the discard/epoch coordination (WP-06H). The first version of the narrowed
 * error-triggered discard (when it kept only the trigger) looped without bound when two mounted observers failed with DIFFERENT discard codes (one
 * discard removed the other's failed read, re-keyed both, both failed again). Every adapter here stops failing
 * after CAP calls, so a loop shows up as a count at the cap instead of a hang.
 *
 * Scheduling is driven by the test (deferred answers, `settle`), not by wall-clock thresholds.
 */
const CAP = 40;
const BOUND = 4; // fetches per observer a correct implementation may need in these scenarios

type Client = ReturnType<typeof createQueryClient>;
const code = (c: string) => ({ ok: false, status: 401, error: { code: c, message: `msg-${c}` } });

/** Resolves a macrotask later, until `probe()` stays unchanged for several turns (or a turn limit is hit). */
async function settle(probe: () => string) {
  let same = 0;
  let last = probe();
  for (let i = 0; i < 400 && same < 8; i++) {
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    const now = probe();
    same = now === last ? same + 1 : 0;
    last = now;
  }
}

interface Script {
  /** Discard code each call answers with (the last one repeats); 'OK' answers with success. */
  codes: string[];
  /** When set, answers are held until `release()` and then delivered in the order released. */
  deferred?: boolean;
}
function scripted(script: Script) {
  let n = 0;
  const waiting: Array<() => void> = [];
  const adapter = new MockPlatformAdapter({
    handlers: {
      get_memory: () => {
        n += 1;
        const c = n > CAP ? 'OK' : (script.codes[Math.min(n, script.codes.length) - 1] ?? 'OK');
        const answer = c === 'OK' ? { ok: true, status: 200, data: { title: 't' } } : code(c);
        if (!script.deferred) return answer as never;
        return new Promise((res) => waiting.push(() => res(answer as never))) as never;
      },
    },
  });
  return {
    adapter,
    pending: () => waiting.length,
    release: () => waiting.shift()?.(),
    releaseAll: () => {
      while (waiting.length) waiting.shift()?.();
    },
  };
}

function Reader({
  adapter,
  id,
  ws = 'wsA',
}: {
  adapter: MockPlatformAdapter;
  id: string;
  ws?: string;
}) {
  const q = useOperationQuery<{ title: string }>({
    adapter,
    queryKey: queryKeys.workspace(ws).memory(id),
    call: { operationId: 'get_memory' },
  });
  return <p>{`${id}:${q.isPending ? 'pending' : q.isError ? `error:${q.error.code}` : 'ok'}`}</p>;
}

function setup() {
  const client = createQueryClient();
  const controller = createInvalidationController(client);
  const discard = vi.spyOn(controller, 'discard');
  attachErrorDiscard(client, controller);
  const probe = (...s: Array<{ adapter: MockPlatformAdapter }>) =>
    `${s.map((x) => x.adapter.calls.length)}|${discard.mock.calls.length}|${epochStoreFor(client).snapshot('wsA')}`;
  return { client, controller, discard, probe };
}
const wrap = (client: Client, ui: React.ReactNode) => (
  <QueryClientProvider client={client}>{ui}</QueryClientProvider>
);
const flat = (_k: string, v: unknown) =>
  v instanceof Error
    ? Object.fromEntries(Object.getOwnPropertyNames(v).map((k) => [k, (v as never)[k]]))
    : v;
const serialized = (client: Client) =>
  JSON.stringify(
    client
      .getQueryCache()
      .getAll()
      .map((q) => ({ key: q.queryKey, state: q.state })),
    flat,
  );

const MIXED: Array<[string, string]> = [
  ['UNAUTHENTICATED', 'AUTHORIZATION_CHANGED'],
  ['AUTHORIZATION_CHANGED', 'UNAUTHENTICATED'],
  ['MEMORY_REDACTED', 'UNAUTHENTICATED'],
  ['MEMORY_REDACTED', 'AUTHORIZATION_CHANGED'],
  ['SESSION_PURGED', 'MEMORY_REDACTED'],
];

describe('two mounted observers', () => {
  it('1: one failing observer: one discard, one echo refetch, then quiet', async () => {
    const { client, probe } = setup();
    const x = scripted({ codes: ['UNAUTHENTICATED'] });
    render(wrap(client, <Reader adapter={x.adapter} id="X" />));
    await settle(() => probe(x));
    expect(x.adapter.calls.length).toBe(2); // the failed read is removed, its observer refetches once
    expect(probe(x)).toBe('2|1|1.0');
  });

  it.each([['UNAUTHENTICATED'], ['AUTHORIZATION_CHANGED'], ['MEMORY_REDACTED']])(
    '2: same discard reason (%s), immediate answers: bounded',
    async (c) => {
      const { client, probe } = setup();
      const x = scripted({ codes: [c] });
      const y = scripted({ codes: [c] });
      render(
        wrap(
          client,
          <>
            <Reader adapter={x.adapter} id="X" />
            <Reader adapter={y.adapter} id="Y" />
          </>,
        ),
      );
      await settle(() => probe(x, y));
      expect(x.adapter.calls.length).toBeLessThanOrEqual(BOUND);
      expect(y.adapter.calls.length).toBeLessThanOrEqual(BOUND);
    },
  );

  it.each(MIXED)('3: different reasons %s + %s, immediate answers: bounded', async (cx, cy) => {
    const { client, discard, probe } = setup();
    const x = scripted({ codes: [cx] });
    const y = scripted({ codes: [cy] });
    render(
      wrap(
        client,
        <>
          <Reader adapter={x.adapter} id="X" />
          <Reader adapter={y.adapter} id="Y" />
        </>,
      ),
    );
    await settle(() => probe(x, y));
    expect(x.adapter.calls.length).toBeLessThanOrEqual(BOUND);
    expect(y.adapter.calls.length).toBeLessThanOrEqual(BOUND);
    expect(discard.mock.calls.length).toBeLessThanOrEqual(BOUND);
    expect(Number(epochStoreFor(client).snapshot('wsA').split('.')[0])).toBeLessThanOrEqual(BOUND);
  });

  it.each(MIXED)(
    '6: different reasons %s + %s, deferred answers released in both orders: bounded',
    async (cx, cy) => {
      for (const order of ['xy', 'yx'] as const) {
        const { client, discard, probe } = setup();
        const x = scripted({ codes: [cx], deferred: true });
        const y = scripted({ codes: [cy], deferred: true });
        const view = render(
          wrap(
            client,
            <>
              <Reader adapter={x.adapter} id="X" />
              <Reader adapter={y.adapter} id="Y" />
            </>,
          ),
        );
        await settle(() => probe(x, y));
        // answer whatever is pending, repeatedly, first one observer then the other; a loop would keep producing
        // new pending requests until the cap
        for (let round = 0; round < 12 && (x.pending() || y.pending()); round++) {
          const first = order === 'xy' ? x : y;
          const second = order === 'xy' ? y : x;
          await act(async () => first.release());
          await settle(() => probe(x, y));
          await act(async () => second.release());
          await settle(() => probe(x, y));
        }
        expect(x.pending() + y.pending()).toBe(0); // quiescent: no request keeps being re-issued
        expect(x.adapter.calls.length).toBeLessThanOrEqual(BOUND);
        expect(y.adapter.calls.length).toBeLessThanOrEqual(BOUND);
        expect(discard.mock.calls.length).toBeLessThanOrEqual(BOUND);
        view.unmount();
      }
    },
  );

  it('4: three observers with mixed reasons: bounded', async () => {
    const { client, discard, probe } = setup();
    const a = scripted({ codes: ['UNAUTHENTICATED'] });
    const b = scripted({ codes: ['AUTHORIZATION_CHANGED'] });
    const c = scripted({ codes: ['MEMORY_REDACTED'] });
    render(
      wrap(
        client,
        <>
          <Reader adapter={a.adapter} id="A" />
          <Reader adapter={b.adapter} id="B" />
          <Reader adapter={c.adapter} id="C" />
        </>,
      ),
    );
    await settle(() => probe(a, b, c));
    for (const s of [a, b, c]) expect(s.adapter.calls.length).toBeLessThanOrEqual(BOUND);
    expect(discard.mock.calls.length).toBeLessThanOrEqual(BOUND);
  });

  it('4b: workspace-scoped failure plus global failure in another workspace: bounded', async () => {
    const { client, probe } = setup();
    const a = scripted({ codes: ['MEMORY_REDACTED'] });
    const b = scripted({ codes: ['UNAUTHENTICATED'] });
    render(
      wrap(
        client,
        <>
          <Reader adapter={a.adapter} id="A" ws="wsA" />
          <Reader adapter={b.adapter} id="B" ws="wsB" />
        </>,
      ),
    );
    await settle(() => probe(a, b));
    expect(a.adapter.calls.length).toBeLessThanOrEqual(BOUND);
    expect(b.adapter.calls.length).toBeLessThanOrEqual(BOUND);
  });
});

describe('privacy while the observers settle', () => {
  it.each(MIXED)(
    '7/8: an unrelated failed read with a sensitive key and error metadata does not survive (%s + %s)',
    async (cx, cy) => {
      const { client, probe } = setup();
      await client
        .fetchQuery({
          queryKey: [...queryKeys.workspace('wsA').all(), 'search', { q: 'SYNTHETIC-SECRET-WORD' }],
          queryFn: () => {
            throw Object.assign(
              new ApiCallError({
                code: 'NOT_FOUND',
                message: 'SYNTHETIC-ERROR-SECRET',
                status: 404,
              }),
              { detail: 'SYNTHETIC-ERROR-SECRET' },
            );
          },
          retry: false,
        })
        .catch(() => undefined);
      const x = scripted({ codes: [cx] });
      const y = scripted({ codes: [cy] });
      render(
        wrap(
          client,
          <>
            <Reader adapter={x.adapter} id="X" />
            <Reader adapter={y.adapter} id="Y" />
          </>,
        ),
      );
      await settle(() => probe(x, y));
      expect(serialized(client)).not.toContain('SYNTHETIC-SECRET-WORD');
      expect(serialized(client)).not.toContain('SYNTHETIC-ERROR-SECRET');
    },
  );

  it('9/10: successful data and a failed refresh holding previous data do not survive a mixed discard', async () => {
    const { client, probe } = setup();
    client.setQueryData(queryKeys.workspace('wsA').memory('ok'), { v: 'SYNTHETIC-OLD-DATA' });
    const refresh = queryKeys.workspace('wsA').memory('refresh');
    client.setQueryData(refresh, { v: 'SYNTHETIC-OLD-DATA' });
    await client
      .fetchQuery({
        queryKey: refresh,
        queryFn: () => {
          throw new Error('x');
        },
        retry: false,
        staleTime: 0,
      })
      .catch(() => undefined);
    const x = scripted({ codes: ['UNAUTHENTICATED'] });
    const y = scripted({ codes: ['AUTHORIZATION_CHANGED'] });
    render(
      wrap(
        client,
        <>
          <Reader adapter={x.adapter} id="X" />
          <Reader adapter={y.adapter} id="Y" />
        </>,
      ),
    );
    await settle(() => probe(x, y));
    expect(serialized(client)).not.toContain('SYNTHETIC-OLD-DATA');
  });

  it('11/18: a response that arrives after the discard repopulates nothing and no old error is shown', async () => {
    const { client, probe } = setup();
    const x = scripted({ codes: ['UNAUTHENTICATED', 'OK'], deferred: true });
    const y = scripted({ codes: ['AUTHORIZATION_CHANGED', 'OK'], deferred: true });
    render(
      wrap(
        client,
        <>
          <Reader adapter={x.adapter} id="X" />
          <Reader adapter={y.adapter} id="Y" />
        </>,
      ),
    );
    await settle(() => probe(x, y));
    await act(async () => x.release()); // X fails: discard, re-key
    await settle(() => probe(x, y));
    await act(async () => {
      x.releaseAll();
      y.releaseAll(); // Y's answer belongs to the discarded epoch
    });
    await settle(() => probe(x, y));
    await act(async () => {
      x.releaseAll();
      y.releaseAll();
    });
    await settle(() => probe(x, y));
    expect(x.pending() + y.pending()).toBe(0);
    expect(await screen.findByText('X:ok')).toBeInTheDocument();
    expect(await screen.findByText('Y:ok')).toBeInTheDocument();
    expect(screen.queryByText(/error/)).toBeNull(); // the old context's error never shows
    expect(serialized(client)).not.toContain('msg-');
    expect(x.adapter.calls.length).toBeLessThanOrEqual(BOUND);
    expect(y.adapter.calls.length).toBeLessThanOrEqual(BOUND);
  });
});

describe('forward progress', () => {
  it('15: unmounting one observer mid-settle and mounting a new one does not restart a loop', async () => {
    const { client, probe } = setup();
    const x = scripted({ codes: ['UNAUTHENTICATED'] });
    const y = scripted({ codes: ['AUTHORIZATION_CHANGED'] });
    const view = render(
      wrap(
        client,
        <>
          <Reader adapter={x.adapter} id="X" />
          <Reader adapter={y.adapter} id="Y" />
        </>,
      ),
    );
    view.rerender(wrap(client, <Reader adapter={x.adapter} id="X" />));
    const z = scripted({ codes: ['MEMORY_REDACTED'] });
    view.rerender(
      wrap(
        client,
        <>
          <Reader adapter={x.adapter} id="X" />
          <Reader adapter={z.adapter} id="Z" />
        </>,
      ),
    );
    await settle(() => probe(x, y, z));
    for (const s of [x, y, z]) expect(s.adapter.calls.length).toBeLessThanOrEqual(BOUND);
  });

  it('16: after a valid authorization-context change (application discard) normal fetching resumes', async () => {
    const { client, controller, probe } = setup();
    const x = scripted({ codes: ['UNAUTHENTICATED', 'OK'] });
    const y = scripted({ codes: ['AUTHORIZATION_CHANGED', 'OK'] });
    render(
      wrap(
        client,
        <>
          <Reader adapter={x.adapter} id="X" />
          <Reader adapter={y.adapter} id="Y" />
        </>,
      ),
    );
    await settle(() => probe(x, y));
    await act(async () => {
      await controller.discard('credential_changed'); // the user signs in again
    });
    await settle(() => probe(x, y));
    expect(await screen.findByText('X:ok')).toBeInTheDocument();
    expect(await screen.findByText('Y:ok')).toBeInTheDocument();
  });

  it('17: an explicit refetch of a failed read is a new event: it discards again, once, then settles', async () => {
    const { client, discard, probe } = setup();
    const x = scripted({ codes: ['UNAUTHENTICATED'] });
    const y = scripted({ codes: ['AUTHORIZATION_CHANGED'] });
    render(
      wrap(
        client,
        <>
          <Reader adapter={x.adapter} id="X" />
          <Reader adapter={y.adapter} id="Y" />
        </>,
      ),
    );
    await settle(() => probe(x, y));
    const before = discard.mock.calls.length;
    await act(async () => {
      await client.refetchQueries({ queryKey: queryKeys.workspace('wsA').all(), type: 'active' });
    });
    await settle(() => probe(x, y));
    expect(discard.mock.calls.length).toBeGreaterThan(before); // the retry is honoured
    expect(discard.mock.calls.length).toBeLessThanOrEqual(before + BOUND);
    expect(x.adapter.calls.length).toBeLessThanOrEqual(2 * BOUND);
  });

  it('14: repeated application discards with failing observers stay bounded per discard', async () => {
    const { client, controller, probe } = setup();
    const x = scripted({ codes: ['UNAUTHENTICATED'] });
    const y = scripted({ codes: ['AUTHORIZATION_CHANGED'] });
    render(
      wrap(
        client,
        <>
          <Reader adapter={x.adapter} id="X" />
          <Reader adapter={y.adapter} id="Y" />
        </>,
      ),
    );
    await settle(() => probe(x, y));
    for (let i = 0; i < 3; i++) {
      await act(async () => {
        await controller.discard('authorization_changed');
      });
      await settle(() => probe(x, y));
    }
    expect(x.adapter.calls.length).toBeLessThanOrEqual(1 + 3 * BOUND);
    expect(y.adapter.calls.length).toBeLessThanOrEqual(1 + 3 * BOUND);
  });
});

describe('many observers and unmounted echoes', () => {
  it('19: 300 mounted observers always failing the same way: bounded (no eviction restart)', async () => {
    const { client, discard, probe } = setup();
    const adapters = Array.from({ length: 300 }, () => scripted({ codes: ['UNAUTHENTICATED'] }));
    render(
      wrap(
        client,
        <>
          {adapters.map((s, i) => (
            <Reader key={i} adapter={s.adapter} id={`R${i}`} />
          ))}
        </>,
      ),
    );
    await settle(() => probe(...adapters));
    expect(discard.mock.calls.length).toBeLessThanOrEqual(BOUND);
    for (const s of adapters) expect(s.adapter.calls.length).toBeLessThanOrEqual(BOUND);
  });

  it('20: an observer that unmounts before its echo leaves no stale entry: its remount is a new event', async () => {
    const { client, discard, probe } = setup();
    const x = scripted({ codes: ['UNAUTHENTICATED', 'MEMORY_REDACTED'], deferred: true });
    const view = render(wrap(client, <Reader adapter={x.adapter} id="X" />));
    await settle(() => probe(x));
    await act(async () => x.release()); // fails: discard, X re-keyed, refetch pending
    await settle(() => probe(x));
    const before = discard.mock.calls.length;
    view.unmount(); // the echo never arrives
    const view2 = render(wrap(client, <Reader adapter={x.adapter} id="X" />));
    await settle(() => probe(x));
    await act(async () => x.releaseAll()); // answers with MEMORY_REDACTED: a genuinely new failure
    await settle(() => probe(x));
    expect(discard.mock.calls.length).toBeGreaterThan(before);
    view2.unmount();
  });
});
