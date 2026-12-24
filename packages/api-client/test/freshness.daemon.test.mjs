// ADR-0057, verification plan item 4: how long redacted text stays in an open window, against a REAL daemon with a
// disposable synthetic vault. The owner redacts with the command line; the windows learn of it only through the
// privacy change signal. Runs only when KAIWEN_MEMORY_BIN names the built program (about one minute).
import { execFile, execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { createElement as h } from 'react';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createInvalidationController,
  createPrivacyGate,
  createQueryClient,
  PRIVACY_CHECK_INTERVAL_MS,
  PRIVACY_CHECK_TIMEOUT_MS,
  PRIVACY_MAX_AGE_MS,
  queryKeys,
  startPrivacyPolling,
  useOperationQuery,
  usePrivacyGate,
} from '../src';

const BIN = process.env.KAIWEN_MEMORY_BIN;
const WINDOWS = 6;
const ROUNDS = 5;
const PATHS = {
  privacy_state: (p) => `/v1/workspaces/${p.workspace_id}/privacy-state`,
  get_memory: (p) => `/v1/workspaces/${p.workspace_id}/memories/${p.memory_id}`,
};
const run = promisify(execFile);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function request(port, token, method, path, body, signal) {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? undefined : JSON.stringify(body);
    const req = http.request(
      {
        host: '127.0.0.1',
        port,
        method,
        path,
        headers: {
          authorization: `Bearer ${token}`,
          ...(data
            ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data) }
            : {}),
        },
      },
      (res) => {
        let text = '';
        res.on('data', (c) => (text += c));
        res.on('error', reject);
        res.on('end', () => resolve({ status: res.statusCode, data: JSON.parse(text) }));
      },
    );
    req.on('error', reject);
    signal?.addEventListener('abort', () => req.destroy(new Error('aborted')));
    req.end(data);
  });
}

describe.skipIf(!BIN)('redacted text in an open window, real daemon', () => {
  const root = BIN ? mkdtempSync(join(tmpdir(), 'kaiwen-freshness-')) : '';
  const env = {
    ...process.env,
    KAIWEN_MEMORY_DIR: join(root, 'vault'),
    KAIWEN_ANCHOR_DIR: join(root, 'anchor'),
  };
  delete env.KAIWEN_MEMORY_TOKEN;
  const cli = (...args) => run(BIN, args, { env, timeout: 30_000, windowsHide: true });
  let port;
  let owner;
  let started = false;

  beforeAll(async () => {
    mkdirSync(env.KAIWEN_MEMORY_DIR);
    mkdirSync(env.KAIWEN_ANCHOR_DIR);
    const init = JSON.parse((await cli('init', '--json')).stdout);
    owner = readFileSync(init.token_file, 'utf8').trim();
    const probe = http.createServer();
    port = await new Promise((r) => probe.listen(0, '127.0.0.1', () => r(probe.address().port)));
    await new Promise((r) => probe.close(r));
    started = true;
    execFileSync(BIN, ['start', '--port', String(port)], {
      env,
      stdio: 'ignore',
      timeout: 60_000,
      windowsHide: true,
    });
  }, 90_000);
  afterAll(async () => {
    if (started) await cli('stop').catch(() => {});
    if (root) rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 });
  }, 60_000);

  const asOwner = async (method, path, body) => {
    const r = await request(port, owner, method, path, body);
    if (r.status >= 300)
      throw new Error(`${method} ${path}: ${r.status} ${JSON.stringify(r.data)}`);
    return r.data;
  };

  /** One workspace, its own user principal, and a window that shows `memory`. */
  async function open(n) {
    const ws = (await asOwner('POST', '/v1/workspaces', { name: `w${n}` })).id;
    const made = await asOwner('POST', '/v1/principals', { name: `ui${n}`, kind: 'user' });
    await asOwner('PUT', `/v1/workspaces/${ws}/grants/${made.principal.id}`, { read: true });
    let hanging = false;
    const adapter = {
      async call({ operationId, path, signal }) {
        if (hanging) return new Promise(() => {}); // sent, never answered
        const r = await request(
          port,
          made.token,
          'GET',
          PATHS[operationId](path),
          undefined,
          signal,
        );
        return r.status < 300
          ? { ok: true, status: r.status, data: r.data }
          : { ok: false, status: r.status, error: r.data.error };
      },
    };
    const queryClient = createQueryClient();
    const gate = createPrivacyGate({
      invalidation: createInvalidationController(queryClient),
      workspaceId: ws,
    });
    const poller = startPrivacyPolling({
      gate,
      check: (signal) =>
        adapter.call({ operationId: 'privacy_state', path: { workspace_id: ws }, signal }),
    });
    function Content({ id }) {
      const q = useOperationQuery({
        adapter,
        queryKey: queryKeys.workspace(ws).memory(id),
        call: { operationId: 'get_memory', path: { workspace_id: ws, memory_id: id } },
      });
      return h('p', null, q.data?.title ?? 'loading');
    }
    const Window = ({ id }) =>
      usePrivacyGate(gate) === 'open' ? h(Content, { id }) : h('p', null, 'closed');
    const ui = (id) => h(QueryClientProvider, { client: queryClient }, h(Window, { id }));
    const view = render(ui('none'));
    const shows = (text) => view.container.textContent.includes(text);
    const until = async (what, limit = 15_000) => {
      const from = Date.now();
      while (!what()) {
        if (Date.now() - from > limit) throw new Error(`still: ${view.container.textContent}`);
        await sleep(5);
      }
    };
    /** Shows a new record, redacts it with the command line, and returns the milliseconds it stayed visible. */
    async function round(title, wait, stall = false) {
      const memory = (await asOwner('POST', `/v1/workspaces/${ws}/memories`, { title })).memory.id;
      view.rerender(ui(memory));
      await until(() => shows(title));
      await sleep(wait);
      const args = ['redact', '--workspace', ws, '--memories', memory];
      const plan = JSON.parse((await cli(...args, '--dry-run', '--json')).stdout);
      hanging = stall;
      const asked = Date.now(); // before the program starts, so the time is never understated
      const done = cli(...args, '--confirm', plan.token);
      let gone;
      await Promise.all([done, until(() => !shows(title)).then(() => (gone = Date.now() - asked))]);
      // a hanging daemon hides the text; it is discarded when the signal answers again
      if (!stall) {
        const held = queryClient.getQueryCache().getAll();
        expect(JSON.stringify(held.map((q) => q.state.data ?? null))).not.toContain(title);
      }
      return gone;
    }
    return { round, poller };
  }

  it('is removed within the maximum, with a working and with a hanging daemon', async () => {
    const windows = await Promise.all(Array.from({ length: WINDOWS }, (_, n) => open(n)));
    const working = (
      await Promise.all(
        windows.map(async (w, n) => {
          const times = [];
          // spread over the interval, so every phase between two checks is met
          for (let r = 0; r < ROUNDS; r += 1)
            times.push(
              await w.round(
                `secret ${n}-${r} text`,
                ((n * ROUNDS + r) * 167) % PRIVACY_CHECK_INTERVAL_MS,
              ),
            );
          return times;
        }),
      )
    ).flat();
    const stalled = await Promise.all(
      windows.map((w, n) => w.round(`secret ${n}-stalled text`, n * 900, true)),
    );
    for (const w of windows) w.poller.stop();
    const show = (v) => {
      const s = [...v].sort((a, b) => a - b);
      return `n=${s.length} median=${s[Math.floor(s.length / 2)]} max=${s.at(-1)} ms`;
    };
    process.stdout.write(`working daemon: ${show(working)}\nhanging daemon: ${show(stalled)}\n`);
    // the first check after the change starts within interval + timeout; one second to clear the screen
    expect(Math.max(...working)).toBeLessThan(
      PRIVACY_CHECK_INTERVAL_MS + PRIVACY_CHECK_TIMEOUT_MS + 1_000,
    );
    expect(Math.max(...stalled)).toBeLessThan(PRIVACY_MAX_AGE_MS + 1_000);
  }, 180_000);
});
