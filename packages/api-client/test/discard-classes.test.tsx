import { QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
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

type Client = ReturnType<typeof createQueryClient>;
const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));

/** A read that fails (code NOT_FOUND by default: no discard code, so nothing but the test discards). */
function fail(
  client: Client,
  queryKey: readonly unknown[],
  error: Error = new ApiCallError({
    code: 'NOT_FOUND',
    message: 'x',
    status: 404,
  }),
) {
  return client
    .fetchQuery({
      queryKey,
      queryFn: () => {
        throw error;
      },
      retry: false,
      staleTime: 0,
    })
    .catch(() => undefined);
}
const keys = (client: Client) => client.getQueryCache().getAll();
// Error objects serialize to almost nothing: include every own property (message, stack aside) explicitly.
const flat = (_k: string, v: unknown) =>
  v instanceof Error
    ? Object.fromEntries(Object.getOwnPropertyNames(v).map((k) => [k, (v as never)[k]]))
    : v;
const serialized = (client: Client) =>
  JSON.stringify(
    [
      keys(client).map((q) => ({ key: q.queryKey, state: q.state })),
      client
        .getMutationCache()
        .getAll()
        .map((m) => ({ key: m.options.mutationKey, state: m.state })),
    ],
    flat,
  );

describe('an application (transition) discard removes failed reads', () => {
  it('1: a failed read without response data is removed', async () => {
    const client = createQueryClient();
    await fail(client, queryKeys.workspace('wsA').memory('f'));
    expect(keys(client)).toHaveLength(1);
    expect(keys(client)[0]!.state.status).toBe('error');
    await createInvalidationController(client).discard('credential_changed');
    expect(keys(client)).toHaveLength(0);
  });

  it('2: a successful cached read is removed', async () => {
    const client = createQueryClient();
    client.setQueryData(queryKeys.workspace('wsA').memory('ok'), { v: 1 });
    await createInvalidationController(client).discard('authorization_changed');
    expect(keys(client)).toHaveLength(0);
  });

  it('3: a failed refresh that still holds previous data is removed', async () => {
    const client = createQueryClient();
    const key = queryKeys.workspace('wsA').memory('r');
    client.setQueryData(key, { v: 'previous' });
    await fail(client, key);
    const q = keys(client)[0]!;
    expect(q.state.status).toBe('error');
    expect(q.state.data).toEqual({ v: 'previous' });
    await createInvalidationController(client).discard('redaction', 'wsA');
    expect(keys(client)).toHaveLength(0);
  });

  it('4: a failed read whose query KEY carries a sensitive parameter leaves no such key', async () => {
    const client = createQueryClient();
    // a raw key: the key factory fingerprints search parameters, but the cache accepts any key under the root
    await fail(client, [
      ...queryKeys.workspace('wsA').all(),
      'search',
      { q: 'SYNTHETIC-SECRET-WORD' },
    ]);
    expect(serialized(client)).toContain('SYNTHETIC-SECRET-WORD');
    await createInvalidationController(client).discard('workspace_changed', 'wsA');
    expect(serialized(client)).not.toContain('SYNTHETIC-SECRET-WORD');
  });

  it('5: error message and metadata of a failed read do not survive in either cache', async () => {
    const client = createQueryClient();
    const error = Object.assign(
      new ApiCallError({
        code: 'NOT_FOUND',
        message: 'SYNTHETIC-ERROR-SECRET',
        status: 404,
        field: 'SYNTHETIC-FIELD-SECRET',
      }),
      { detail: { owner: 'SYNTHETIC-ERROR-SECRET' } },
    );
    await fail(client, queryKeys.workspace('wsA').memory('e'), error);
    client
      .getMutationCache()
      .build(client, {
        mutationKey: ['kaiwen', 'ws', 'wsA', 'write'],
        mutationFn: () => Promise.reject(error),
      })
      .execute(undefined)
      .catch(() => undefined);
    await tick();
    expect(serialized(client)).toContain('SYNTHETIC-ERROR-SECRET');
    await createInvalidationController(client).discard('authorization_changed');
    expect(serialized(client)).not.toContain('SYNTHETIC-ERROR-SECRET');
    expect(serialized(client)).not.toContain('SYNTHETIC-FIELD-SECRET');
    expect(keys(client)).toHaveLength(0);
    expect(client.getMutationCache().getAll()).toHaveLength(0);
  });
});

/** Fails the first answer (a code that triggers no discard), succeeds afterwards. */
const flaky = () => {
  let n = 0;
  return new MockPlatformAdapter({
    handlers: {
      get_memory: () =>
        n++ === 0
          ? {
              ok: false,
              status: 404,
              error: { code: 'NOT_FOUND', message: 'PREVIOUS-CONTEXT-ERROR' },
            }
          : { ok: true, status: 200, data: { title: 'fresh value' } },
    },
  });
};

function Reader({ adapter, ws = 'wsA' }: { adapter: MockPlatformAdapter; ws?: string }) {
  const q = useOperationQuery<{ title: string }>({
    adapter,
    queryKey: queryKeys.workspace(ws).memory('m1'),
    call: { operationId: 'get_memory' },
  });
  return (
    <p>
      {q.isPending
        ? `${ws}:pending`
        : q.isError
          ? `${ws}:error:${q.error.message}`
          : `${ws}:${q.data.title}`}
    </p>
  );
}

describe('principal / credential transitions with a mounted failed read', () => {
  const transitions: Array<[string, (c: Client) => Promise<unknown>]> = [
    ['credential_changed', (c) => createInvalidationController(c).discard('credential_changed')],
    [
      'authorization_changed',
      (c) => createInvalidationController(c).discard('authorization_changed'),
    ],
    [
      'vault_replaced (observeIdentity)',
      async (c) => {
        const ctl = createInvalidationController(c);
        await ctl.observeIdentity({
          vaultId: 'v',
          lineageId: 'l',
          instanceId: 'i',
        });
        return ctl.observeIdentity({
          vaultId: 'v2',
          lineageId: 'l',
          instanceId: 'i',
        });
      },
    ],
  ];
  it.each(transitions)(
    '6: %s re-keys the observer; the old error is not rendered',
    async (_n, run) => {
      const client = createQueryClient();
      const adapter = flaky();
      render(
        <QueryClientProvider client={client}>
          <Reader adapter={adapter} />
        </QueryClientProvider>,
      );
      expect(await screen.findByText('wsA:error:PREVIOUS-CONTEXT-ERROR')).toBeInTheDocument();
      const before = epochStoreFor(client).snapshot('wsA');
      await act(async () => {
        await run(client);
      });
      expect(epochStoreFor(client).snapshot('wsA')).not.toBe(before);
      await waitFor(() =>
        expect(screen.queryByText('wsA:error:PREVIOUS-CONTEXT-ERROR')).not.toBeInTheDocument(),
      );
      expect(await screen.findByText('wsA:fresh value')).toBeInTheDocument();
      expect(adapter.calls).toHaveLength(2);
      expect(serialized(client)).not.toContain('PREVIOUS-CONTEXT-ERROR');
    },
  );
});

describe('scoped transitions', () => {
  it.each(['workspace_changed', 'session_purge', 'redaction'] as const)(
    '7: %s with a workspace id removes the failed reads of THAT workspace only',
    async (reason) => {
      const client = createQueryClient();
      await fail(client, queryKeys.workspace('wsA').memory('a'));
      await fail(client, queryKeys.workspace('wsB').memory('b'));
      const store = epochStoreFor(client);
      const otherBefore = store.snapshot('wsB');
      const aBefore = store.snapshot('wsA');
      await createInvalidationController(client).discard(reason, 'wsA');
      expect(keys(client).map((q) => q.queryKey)).toEqual([queryKeys.workspace('wsB').memory('b')]);
      expect(store.snapshot('wsB')).toBe(otherBefore);
      expect(store.snapshot('wsA')).not.toBe(aBefore);
    },
  );

  it('7: only failed reads existed: the epoch is still bumped (observers re-key)', async () => {
    const client = createQueryClient();
    await fail(client, queryKeys.workspace('wsA').memory('a'));
    const before = epochStoreFor(client).snapshot('wsA');
    await createInvalidationController(client).discard('session_purge', 'wsA');
    expect(epochStoreFor(client).snapshot('wsA')).not.toBe(before);
  });
});

describe('late in-flight responses', () => {
  it('8: a read resolving AFTER the transition does not repopulate the discarded state', async () => {
    const client = createQueryClient();
    let release: (v: unknown) => void = () => {};
    const key = queryKeys.workspace('wsA').memory('late');
    // ignores the abort signal on purpose: the answer arrives late whatever the cancellation did
    const pending = client
      .fetchQuery({
        queryKey: key,
        queryFn: () => new Promise((r) => (release = r as (v: unknown) => void)),
        retry: false,
      })
      .catch(() => undefined);
    await tick(5);
    await createInvalidationController(client).discard('credential_changed');
    release({ title: 'SYNTHETIC-LATE-SECRET' });
    await pending;
    await tick();
    expect(client.getQueryData(key)).toBeUndefined();
    expect(serialized(client)).not.toContain('SYNTHETIC-LATE-SECRET');
  });

  it('8: a mounted observer shows nothing from the late answer', async () => {
    const client = createQueryClient();
    let release: (v: unknown) => void = () => {};
    let n = 0;
    const adapter = new MockPlatformAdapter({
      handlers: {
        get_memory: () =>
          n++ === 0
            ? new Promise((r) => (release = r as (v: unknown) => void))
            : { ok: true, status: 200, data: { title: 'fresh value' } },
      },
    });
    render(
      <QueryClientProvider client={client}>
        <Reader adapter={adapter} />
      </QueryClientProvider>,
    );
    await tick(10);
    await act(async () => {
      await createInvalidationController(client).discard('authorization_changed');
    });
    await act(async () => {
      release({
        ok: true,
        status: 200,
        data: { title: 'SYNTHETIC-LATE-SECRET' },
      });
      await tick();
    });
    expect(screen.queryByText(/SYNTHETIC-LATE-SECRET/)).not.toBeInTheDocument();
    expect(await screen.findByText('wsA:fresh value')).toBeInTheDocument();
    expect(serialized(client)).not.toContain('SYNTHETIC-LATE-SECRET');
  });
});

describe('an error-triggered discard: one refetch, no loop', () => {
  it.each(['AUTHORIZATION_CHANGED', 'UNAUTHENTICATED'])(
    '9: a mounted read failing with %s is replaced by ONE refetch and does not loop',
    async (code) => {
      const client = createQueryClient();
      const controller = createInvalidationController(client);
      const discard = vi.spyOn(controller, 'discard');
      attachErrorDiscard(client, controller);
      const adapter = new MockPlatformAdapter({
        handlers: {
          get_memory: () => ({
            ok: false,
            status: 401,
            error: { code, message: 'denied' },
          }),
        },
      });
      render(
        <QueryClientProvider client={client}>
          <Reader adapter={adapter} />
        </QueryClientProvider>,
      );
      expect(await screen.findByText('wsA:error:denied')).toBeInTheDocument();
      await tick(150); // quiescence
      const calls = adapter.calls.length;
      const discards = discard.mock.calls.length;
      await tick(150);
      expect(adapter.calls.length).toBe(calls); // nothing more happens by itself
      expect(discard.mock.calls.length).toBe(discards);
      expect(discards).toBe(1);
      expect(calls).toBe(2); // the failed read was removed; its re-keyed observer refetched once (the echo)
      // only the new context's failed read exists (epoch 1), the old one is gone
      expect(keys(client)).toHaveLength(1);
      expect(keys(client)[0]!.state.status).toBe('error');
      expect(JSON.stringify(keys(client)[0]!.queryKey)).toContain('"epoch":"1.0"');
      const keptHash = keys(client)[0]!.queryHash;
      expect(screen.getByText('wsA:error:denied')).toBeInTheDocument();
      // an application discard removes that failed read as well
      await act(async () => {
        await controller.discard(
          code === 'UNAUTHENTICATED' ? 'credential_changed' : 'authorization_changed',
        );
      });
      // the old failed record is gone (the re-keyed observer's own refetch is a new record)
      expect(keys(client).some((q) => q.queryHash === keptHash)).toBe(false);
    },
  );
});

describe('idempotence and cancellation failure', () => {
  it('10: a repeated transition discard is harmless', async () => {
    const client = createQueryClient();
    await fail(client, queryKeys.workspace('wsA').memory('a'));
    const c = createInvalidationController(client);
    await c.discard('credential_changed');
    const after = epochStoreFor(client).snapshot();
    await expect(c.discard('credential_changed')).resolves.toBeUndefined();
    expect(keys(client)).toHaveLength(0);
    expect(epochStoreFor(client).snapshot()).toBe(after); // nothing left: no further bump
  });

  it('10: when cancelQueries rejects, removal and the epoch bump still happen and the error is rethrown', async () => {
    const client = createQueryClient();
    await fail(client, queryKeys.workspace('wsA').search({ q: 'SYNTHETIC-SECRET-WORD' }));
    client.setQueryData(queryKeys.workspace('wsA').memory('d'), { v: 1 });
    vi.spyOn(client, 'cancelQueries').mockRejectedValue(new Error('cancel failed'));
    const before = epochStoreFor(client).snapshot('wsA');
    await expect(createInvalidationController(client).discard('redaction', 'wsA')).rejects.toThrow(
      'cancel failed',
    );
    expect(keys(client)).toHaveLength(0);
    expect(epochStoreFor(client).snapshot('wsA')).not.toBe(before);
  });
});

function ReaderOf({ adapter, id }: { adapter: MockPlatformAdapter; id: string }) {
  const q = useOperationQuery<{ title: string }>({
    adapter,
    queryKey: queryKeys.workspace('wsA').memory(id),
    call: { operationId: 'get_memory' },
  });
  return (
    <p>{q.isPending ? `${id}:pending` : q.isError ? `${id}:error:${q.error.code}` : `${id}:ok`}</p>
  );
}

describe('an error-triggered discard removes everything in scope, the trigger included', () => {
  const trigger = (client: Client, id = 'trigger') =>
    client
      .fetchQuery({
        queryKey: queryKeys.workspace('wsA').memory(id),
        queryFn: () => {
          throw new ApiCallError({ code: 'UNAUTHENTICATED', message: 'denied', status: 401 });
        },
        retry: false,
      })
      .catch(() => undefined);

  it('11: an unrelated data-less failed read (sensitive key and error metadata) is removed, and so is the trigger', async () => {
    const client = createQueryClient();
    attachErrorDiscard(client, createInvalidationController(client));
    const error = Object.assign(
      new ApiCallError({ code: 'NOT_FOUND', message: 'SYNTHETIC-ERROR-SECRET', status: 404 }),
      { detail: 'SYNTHETIC-ERROR-SECRET' },
    );
    await fail(
      client,
      [...queryKeys.workspace('wsA').all(), 'search', { q: 'SYNTHETIC-SECRET-WORD' }],
      error,
    );
    expect(serialized(client)).toContain('SYNTHETIC-SECRET-WORD');
    await trigger(client);
    await waitFor(() => expect(keys(client)).toHaveLength(0));
    expect(serialized(client)).not.toContain('SYNTHETIC-SECRET-WORD');
    expect(serialized(client)).not.toContain('SYNTHETIC-ERROR-SECRET');
  });

  it('13: successful and data-holding reads are removed together with the trigger', async () => {
    const client = createQueryClient();
    attachErrorDiscard(client, createInvalidationController(client));
    client.setQueryData(queryKeys.workspace('wsA').memory('ok'), { v: 1 });
    client.setQueryData(queryKeys.workspace('wsB').memory('ok'), { v: 2 });
    const refresh = queryKeys.workspace('wsA').memory('refresh');
    client.setQueryData(refresh, { v: 'previous' });
    await fail(client, refresh);
    await trigger(client);
    await waitFor(() =>
      expect(keys(client).filter((q) => JSON.stringify(q.queryKey).includes('wsA'))).toHaveLength(
        0,
      ),
    );
  });

  it('12: two mounted failing observers: bounded fetches and discards, no loop', async () => {
    const client = createQueryClient();
    const controller = createInvalidationController(client);
    const discard = vi.spyOn(controller, 'discard');
    attachErrorDiscard(client, controller);
    const denied = {
      ok: false,
      status: 401,
      error: { code: 'UNAUTHENTICATED', message: 'denied' },
    };
    const x = new MockPlatformAdapter({ handlers: { get_memory: () => denied as never } });
    const y = new MockPlatformAdapter({
      handlers: { get_memory: () => new Promise((r) => setTimeout(() => r(denied as never), 40)) },
    });
    render(
      <QueryClientProvider client={client}>
        <ReaderOf adapter={x} id="X" />
        <ReaderOf adapter={y} id="Y" />
      </QueryClientProvider>,
    );
    await screen.findByText('X:error:UNAUTHENTICATED');
    await tick(400); // quiescence
    const counts = [x.calls.length, y.calls.length, discard.mock.calls.length];
    await tick(400);
    expect([x.calls.length, y.calls.length, discard.mock.calls.length]).toEqual(counts);
    // X's failure discards once (both failed reads removed, epoch bumped); both observers re-key and refetch
    // once; both second failures are the automatic echo of that bump and are suppressed
    expect(counts).toEqual([2, 2, 1]);
  });
});
