import { QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen } from '@testing-library/react';
import {
  MockPlatformAdapter,
  type OperationCall,
  type OperationResult,
} from '@kaiwen-technologies/platform';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createInvalidationController,
  createPrivacyGate,
  createQueryClient,
  InMemoryDraftStore,
  PRIVACY_CHECK_INTERVAL_MS as INTERVAL,
  PRIVACY_CHECK_TIMEOUT_MS as TIMEOUT,
  PRIVACY_MAX_AGE_MS as MAX_AGE,
  queryKeys,
  startPrivacyPolling,
  useOperationQuery,
  usePrivacyGate,
  type DiscardReason,
  type PrivacyGate,
} from '../src';

const WS = 'wsA';
/** The discard before a gate opens for the first time. */
const FIRST = ['workspace_changed', WS];
const ok = (privacy = 'p1', vault = 'v1'): OperationResult => ({
  ok: true,
  status: 200,
  data: { vault_token: vault, privacy_token: privacy },
});
const refused = (code: string, status = 403): OperationResult => ({
  ok: false,
  status,
  error: { code, message: 'synthetic' },
});
const never = () => new Promise<OperationResult>(() => {});

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

/** The gate alone, with recorded discards. */
function gateOnly(discard?: (reason: DiscardReason) => Promise<void>) {
  const discards: [DiscardReason, string | undefined][] = [];
  const gate = createPrivacyGate({
    workspaceId: WS,
    invalidation: {
      discard: async (reason, workspaceId) => {
        discards.push([reason, workspaceId]);
        await discard?.(reason);
      },
    },
  });
  let number = 0;
  const report = (result: OperationResult | undefined, startedAt = Date.now()) =>
    gate.accept({ number: (number += 1), startedAt, result });
  return { gate, discards, report };
}

/** A window that shows one record, a daemon whose record can be redacted, and the poller between them. */
function window_(queryClient = createQueryClient()) {
  const daemon = {
    title: 'secret title',
    answer: (): Promise<OperationResult> => Promise.resolve(ok()),
  };
  const adapter = new MockPlatformAdapter({
    handlers: {
      get_memory: () => ({ ok: true, status: 200, data: { title: daemon.title } }),
      privacy_state: () => daemon.answer(),
    },
  });
  const drafts = new InMemoryDraftStore();
  const invalidation = createInvalidationController(queryClient, drafts);
  const gate = createPrivacyGate({ invalidation, workspaceId: WS });
  const poller = startPrivacyPolling({
    gate,
    check: (signal) =>
      adapter.call({ operationId: 'privacy_state', path: { workspace_id: WS }, signal }),
  });
  function Content() {
    const q = useOperationQuery<{ title: string }>({
      adapter,
      queryKey: queryKeys.workspace(WS).memory('m1'),
      call: { operationId: 'get_memory', path: { memory_id: 'm1' } },
    });
    return <p>{q.data?.title ?? 'loading'}</p>;
  }
  function Window({ gate: g }: { gate: PrivacyGate }) {
    const state = usePrivacyGate(g);
    return state === 'open' ? <Content /> : <p>{`closed: ${state}`}</p>;
  }
  render(
    <QueryClientProvider client={queryClient}>
      <Window gate={gate} />
    </QueryClientProvider>,
  );
  const text = () => document.body.textContent;
  const reads = () => adapter.calls.map((c) => c.operationId);
  return { daemon, adapter, poller, gate, text, reads, queryClient };
}

describe('the window', () => {
  it('asks for the signal before it reads any content', async () => {
    const w = window_();
    expect(w.text()).toBe('closed: checking');
    expect(w.reads()).toEqual(['privacy_state']);
    await pass(1);
    expect(w.text()).toBe('secret title');
    expect(w.reads()).toEqual(['privacy_state', 'get_memory']);
    w.poller.stop();
  });

  it('removes redacted text at the next check, and reads again', async () => {
    const w = window_();
    await pass(1);
    w.daemon.title = '[redacted]';
    w.daemon.answer = () => Promise.resolve(ok('p2'));
    await pass(INTERVAL - 10);
    expect(w.text()).toBe('secret title');
    await pass(20);
    expect(w.text()).toBe('[redacted]');
    expect(JSON.stringify(w.queryClient.getQueryCache().getAll())).not.toContain('secret');
    w.poller.stop();
  });

  it('keeps content while nothing changed, without reading it again', async () => {
    const w = window_();
    await pass(6 * INTERVAL);
    expect(w.text()).toBe('secret title');
    expect(w.reads().filter((r) => r === 'get_memory')).toHaveLength(1);
    w.poller.stop();
  });

  it('hides content when the daemon hangs, counted from the START of the last good check', async () => {
    const w = window_();
    await pass(1);
    // a good check that needs almost the whole timeout; the redaction happens after it looked
    let startedAt = 0;
    w.daemon.answer = () => {
      startedAt = Date.now();
      w.daemon.answer = never;
      return new Promise((r) => setTimeout(() => r(ok()), TIMEOUT - 1));
    };
    await pass(INTERVAL + TIMEOUT);
    expect(w.text()).toBe('secret title');
    await pass(startedAt + MAX_AGE - 1 - Date.now());
    expect(w.text()).toBe('secret title');
    await pass(1);
    expect(w.text()).toBe('closed: unavailable');
    // back again and nothing had changed
    w.daemon.answer = () => Promise.resolve(ok());
    await pass(INTERVAL + TIMEOUT);
    expect(w.text()).toBe('secret title');
    w.poller.stop();
  });

  it('discards what an earlier window left in the cache before it shows anything', async () => {
    const first = window_();
    await pass(1);
    first.poller.stop();
    cleanup();
    const second = window_(first.queryClient);
    second.daemon.title = '[redacted]';
    const seen: (string | null)[] = [];
    const observer = new MutationObserver(() => seen.push(second.text()));
    observer.observe(document.body, { subtree: true, childList: true, characterData: true });
    await pass(1);
    expect(second.text()).toBe('[redacted]');
    expect(seen).not.toContain('secret title');
    observer.disconnect();
    second.poller.stop();
  });

  it('never shows a first read that is overtaken by a redaction', async () => {
    const w = window_();
    let answer: (r: OperationResult) => void = () => {};
    const call = w.adapter.call.bind(w.adapter);
    const slow = vi
      .spyOn(w.adapter, 'call')
      .mockImplementation(((c: OperationCall) =>
        c.operationId === 'get_memory'
          ? new Promise<OperationResult>((r) => (answer = r))
          : call(c)) as unknown as typeof w.adapter.call);
    await pass(1);
    expect(w.text()).toBe('loading');
    slow.mockRestore();
    w.daemon.title = '[redacted]';
    w.daemon.answer = () => Promise.resolve(ok('p2'));
    await pass(INTERVAL + 1);
    await act(async () => {
      answer({ ok: true, status: 200, data: { title: 'secret title' } });
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(w.text()).toBe('[redacted]');
    w.poller.stop();
  });

  it('hides content by itself within a second after sleep', async () => {
    const w = window_();
    await pass(1);
    w.daemon.answer = never;
    vi.setSystemTime(Date.now() + 3_600_000); // the timers did not run, and nobody calls recheck()
    await pass(1_000);
    expect(w.text()).toBe('closed: unavailable');
    w.poller.stop();
  });

  it('keeps everything when another operation is refused with the same codes', async () => {
    const w = window_();
    await pass(1);
    for (const code of ['FORBIDDEN', 'NOT_FOUND']) {
      vi.spyOn(w.adapter, 'call').mockResolvedValueOnce(refused(code));
      await w.adapter.call({ operationId: 'get_memory' });
    }
    await pass(1);
    expect(w.text()).toBe('secret title');
    w.poller.stop();
  });

  it('stays hidden after sleep until a new check succeeds', async () => {
    const w = window_();
    await pass(1);
    let answer: (r: OperationResult) => void = () => {};
    w.daemon.answer = () => new Promise((r) => (answer = r));
    vi.setSystemTime(Date.now() + 3_600_000); // the timers did not run
    expect(w.gate.getState()).toBe('unavailable');
    act(() => {
      w.poller.recheck();
    });
    expect(w.text()).toBe('closed: checking');
    await act(async () => {
      answer(ok('p2'));
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(w.text()).toBe('secret title');
    w.poller.stop();
    await pass(1);
    expect(w.text()).toBe('closed: checking');
  });

  it.each([
    ['FORBIDDEN', 403],
    ['NOT_FOUND', 404],
    ['UNAUTHENTICATED', 401],
    ['REDACTION_PENDING', 409],
  ])('%s from the check removes everything held', async (code, status) => {
    const w = window_();
    await pass(1);
    w.daemon.answer = () => Promise.resolve(refused(code, status));
    await pass(INTERVAL + 1);
    expect(w.text()).toBe('closed: refused');
    expect(JSON.stringify(w.queryClient.getQueryCache().getAll())).not.toContain('secret');
    w.poller.stop();
  });
});

describe('the gate', () => {
  it('discards everything for another vault and the workspace for another privacy value', async () => {
    const { gate, discards, report } = gateOnly();
    await report(ok());
    await report(ok());
    expect(discards).toEqual([FIRST]);
    await report(ok('p2'));
    await report(ok('p3', 'v2'));
    expect(discards).toEqual([FIRST, ['redaction', WS], ['vault_replaced', WS]]);
    expect(gate.getState()).toBe('open');
  });

  it('notices a replaced vault after a refusal in between', async () => {
    const { discards, report } = gateOnly();
    await report(ok());
    await report(refused('FORBIDDEN'));
    await report(ok('p2', 'v2'));
    expect(discards).toEqual([FIRST, ['redaction', WS], ['vault_replaced', WS]]);
  });

  it('never replaces a failed discard of everything by one of the workspace', async () => {
    let fail = true;
    const { discards, report } = gateOnly((reason) =>
      fail && reason === 'credential_changed' ? Promise.reject(new Error('x')) : Promise.resolve(),
    );
    await report(ok());
    await expect(report(refused('UNAUTHENTICATED', 401))).rejects.toThrow('x');
    fail = false;
    await report(refused('REDACTION_PENDING', 409));
    expect(discards.map((d) => d[0])).toEqual([
      'workspace_changed',
      'credential_changed',
      'credential_changed',
    ]);
  });

  it('opens again after it was closed and the clock was set back', async () => {
    const { gate, report } = gateOnly();
    await report(ok());
    gate.close(1);
    vi.setSystemTime(Date.now() - 3_600_000);
    await report(ok());
    expect(gate.getState()).toBe('open');
  });

  it('is not opened by a check whose discard was still running when it was closed', async () => {
    let done: () => void = () => {};
    const { gate, report } = gateOnly(() => new Promise((r) => (done = r)));
    const running = report(ok());
    gate.close(1);
    done();
    await running;
    expect(gate.getState()).toBe('checking');
  });

  it('is closed while a discard runs', async () => {
    let done: () => void = () => {};
    const { gate, report } = gateOnly((reason) =>
      reason === 'redaction' ? new Promise((r) => (done = r)) : Promise.resolve(),
    );
    await report(ok());
    const running = report(ok('p2'));
    expect(gate.getState()).toBe('checking');
    done();
    await running;
    expect(gate.getState()).toBe('open');
  });

  it('repeats a failed discard before it shows anything', async () => {
    let fail = false;
    const { gate, discards, report } = gateOnly(() =>
      fail ? Promise.reject(new Error('synthetic')) : Promise.resolve(),
    );
    await report(ok());
    fail = true;
    await expect(report(ok('p2'))).rejects.toThrow('synthetic');
    expect(gate.getState()).toBe('checking');
    fail = false;
    await report(ok('p2'));
    expect(discards).toHaveLength(3);
    expect(gate.getState()).toBe('open');
  });

  it('ignores late, repeated and too old answers, and an answer from before it was closed', async () => {
    const { gate, discards } = gateOnly();
    const t = Date.now();
    await gate.accept({ number: 2, startedAt: t, result: ok() });
    await gate.accept({ number: 1, startedAt: t, result: ok('p0') });
    await gate.accept({ number: 2, startedAt: t, result: ok('p0') });
    expect(discards).toEqual([FIRST]);
    await pass(100);
    gate.close(3); // check 3 is on its way
    await gate.accept({ number: 3, startedAt: t, result: ok() });
    expect(gate.getState()).toBe('checking');
    await pass(MAX_AGE);
    await gate.accept({ number: 4, startedAt: t + 100, result: ok() });
    expect(gate.getState()).toBe('checking');
    await gate.accept({ number: 5, startedAt: Date.now(), result: ok() });
    expect(gate.getState()).toBe('open');
  });

  it.each([
    ['an unknown error', refused('INTERNAL', 500)],
    ['an incomplete answer', { ok: true, status: 200, data: { vault_token: 'v1' } } as const],
    ['no answer', undefined],
  ])('%s is no check: it opens nothing and extends nothing', async (_, result) => {
    const { gate, discards, report } = gateOnly();
    expect(gate.getState()).toBe('checking');
    await report(result);
    expect(gate.getState(), 'the window can say why it waits').toBe('unavailable');
    await report(ok());
    await pass(MAX_AGE - 1);
    await report(result);
    expect(gate.getState()).toBe('open');
    await pass(1);
    expect(gate.getState()).toBe('unavailable');
    expect(discards).toEqual([FIRST]);
  });

  it('counts a clock that went backwards as expired', async () => {
    const { gate, report } = gateOnly();
    await report(ok());
    vi.setSystemTime(Date.now() - 60_000);
    expect(gate.getState()).toBe('unavailable');
  });

  it('tells a listener that already saw the late expiry when it opens again', async () => {
    const { gate, report } = gateOnly();
    await report(ok());
    const seen: string[] = [];
    gate.subscribe(() => seen.push(gate.getState()));
    vi.setSystemTime(Date.now() + MAX_AGE + 1);
    expect(gate.getState()).toBe('unavailable');
    await report(ok());
    expect(seen).toEqual(['unavailable', 'open']);
  });
});

describe('the poller', () => {
  it('asks one question at a time, aborts a slow one, and stops', async () => {
    const { gate } = gateOnly();
    const signals: AbortSignal[] = [];
    const poller = startPrivacyPolling({
      gate,
      check: (signal) => {
        signals.push(signal);
        return never();
      },
    });
    expect(signals).toHaveLength(1);
    await pass(TIMEOUT);
    expect(signals[0]?.aborted).toBe(true);
    await pass(INTERVAL - 1);
    expect(signals).toHaveLength(1);
    await pass(1);
    expect(signals).toHaveLength(2);
    poller.stop();
    expect(signals[1]?.aborted).toBe(true);
    await pass(10 * INTERVAL);
    expect(signals).toHaveLength(2);
    expect(screen.queryByText('secret title')).toBeNull();
  });

  it('asks at once on request, without closing and without a second question at a time', async () => {
    const { gate } = gateOnly();
    const answers: ((r: OperationResult) => void)[] = [];
    const poller = startPrivacyPolling({
      gate,
      check: () => new Promise((resolve) => answers.push(resolve)),
    });
    poller.checkNow();
    expect(answers).toHaveLength(1);
    answers[0]?.(ok());
    await pass(0);
    expect(gate.getState()).toBe('open');
    await pass(1_000);
    poller.checkNow();
    poller.checkNow();
    expect(answers).toHaveLength(2);
    expect(gate.getState()).toBe('open');
    answers[1]?.(ok());
    await pass(INTERVAL - 1);
    expect(answers).toHaveLength(2);
    await pass(1);
    expect(answers).toHaveLength(3);
    poller.stop();
    poller.checkNow();
    expect(answers).toHaveLength(3);
  });

  it('says that a discard is due before anyone hears that the gate closed', async () => {
    const { gate, report } = gateOnly();
    await report(ok('p1'));
    expect(gate.discardDue()).toBe(false);
    const seen: [string, boolean][] = [];
    gate.subscribe(() => seen.push([gate.getState(), gate.discardDue()]));
    await report(ok('p2'));
    expect(seen).toEqual([
      ['checking', true],
      ['open', false],
    ]);
  });

  it('survives a check that throws, and reports a failed discard', async () => {
    const errors: unknown[] = [];
    const { gate } = gateOnly((reason) =>
      reason === 'redaction' ? Promise.reject(new Error('discard')) : Promise.resolve(),
    );
    const answers: (() => Promise<OperationResult>)[] = [
      () => {
        throw new Error('sync');
      },
      () => Promise.reject(new Error('async')),
      () => Promise.resolve(ok()),
      () => Promise.resolve(ok('p2')),
    ];
    const poller = startPrivacyPolling({
      gate,
      check: () => (answers.shift() ?? never)(),
      onError: (e) => errors.push(e),
    });
    await pass(2 * INTERVAL + 10);
    expect(gate.getState()).toBe('open');
    await pass(INTERVAL);
    expect(gate.getState()).toBe('checking');
    expect(errors).toEqual([new Error('discard')]);
    poller.stop();
  });
});
