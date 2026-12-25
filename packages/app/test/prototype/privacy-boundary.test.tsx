import { toast } from '@kaiwen-technologies/ui';
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DemoStore } from '../../src/prototype/data';
import { COVER_ATTRIBUTE } from '../../src/state/privacy-boundary';
import { NATIVE_WINDOW_EVENT } from '../../src/state/window-lifecycle';
import { renderPrototype } from './helpers';

/** The newest memory of the demo workspace: the simulated redaction takes this one. */
const newest = () =>
  [...new DemoStore().data.memories]
    .filter((m) => m.workspace_id === 'ws_acme' && m.status === 'active')
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at) || b.id.localeCompare(a.id))[0]!;

const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const send = (detail: string) =>
  act(() => void window.dispatchEvent(new CustomEvent(NATIVE_WINDOW_EVENT, { detail })));
const page = () => document.body.textContent;
const covered = () => document.documentElement.getAttribute(COVER_ATTRIBUTE);
const state = () =>
  document.querySelector('[data-privacy-state]')?.getAttribute('data-privacy-state') ?? null;
/** The store of the running demo; the menu itself is tested in the real window. */
let store: DemoStore;

async function open(path = `/app/memories/${newest().id}`) {
  const view = renderPrototype({ path });
  for (let i = 0; i < 40 && !document.querySelector('main h1:not(.sr-only)'); i++) await pass(50);
  await pass(300);
  return view;
}

describe('privacy boundary of the desktop build', () => {
  const secret = newest().content;

  beforeEach(async () => {
    vi.stubEnv('VITE_KAIWEN_PRIVACY_BOUNDARY', '1');
    // loaded before the clock is replaced: a dynamic import does not run on fake timers
    await import('../../src/prototype/PrototypeApp');
    await import('../../src/prototype/features/memories/Page');
    await import('../../src/prototype/features/editor/Page');
    const original = DemoStore.prototype.privacyState;
    vi.spyOn(DemoStore.prototype, 'privacyState').mockImplementation(function (this: DemoStore) {
      // eslint-disable-next-line @typescript-eslint/no-this-alias
      store = this;
      return original.call(this);
    });
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'],
    });
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    expect(covered(), 'nothing stays covered after the application is gone').toBeNull();
  });

  it('asks before the first read of content, and then shows it', async () => {
    const asked: string[] = [];
    const original = DemoStore.prototype.getMemory;
    vi.spyOn(DemoStore.prototype, 'getMemory').mockImplementation(function (this: DemoStore, ...a) {
      asked.push(store === undefined ? 'before' : 'after');
      return original.apply(this, a);
    });
    store = undefined as never;
    await open();
    expect(asked).not.toContain('before');
    expect(asked.length).toBeGreaterThan(0);
    expect(page()).toContain(secret);
    expect(covered()).toBeNull();
  });

  it('a hidden window holds no content, at once, and gets it back only after a new answer', async () => {
    await open();
    window.dispatchEvent(new CustomEvent(NATIVE_WINDOW_EVENT, { detail: 'hidden' }));
    expect(covered(), 'covered in the same step, before React runs').not.toBeNull();
    await act(async () => {});
    expect(page()).not.toContain(secret);
    expect(page()).not.toContain('Acme Demo Studio');

    await pass(60_000); // the checks go on and succeed, and still nothing is shown
    expect(state()).toBe('hidden');
    expect(page()).not.toContain(secret);

    store.privacySignal = 'silent';
    await pass(6_000);
    send('shown');
    await pass(1_000);
    expect(state()).toBe('checking');
    expect(page()).not.toContain(secret);
    store.privacySignal = 'normal';
    await pass(8_000);
    expect(page()).toContain(secret);
  });

  it('covers what lives outside the content: a menu and a notification', async () => {
    await open();
    const rule = 'body *:not([data-privacy-cover], [data-privacy-cover] *)';
    act(() => void toast.add({ title: 'Saved: crash reports' }));
    act(() => void fireEvent.keyDown(document.body, { key: 'k', ctrlKey: true }));
    await pass(500);
    expect(document.querySelector('[role=dialog] input')).not.toBeNull();
    const notice = screen.getByText('Saved: crash reports');
    window.dispatchEvent(new CustomEvent(NATIVE_WINDOW_EVENT, { detail: 'hidden' }));
    expect(covered()).toBe('now');
    expect(notice.matches(rule), 'the stylesheet hides it').toBe(true);
    await act(async () => {});
    await pass(1_000); // fading out, hidden by the stylesheet meanwhile
    expect(document.querySelector('[role=dialog] input')).toBeNull();
    expect(page()).not.toContain('Saved: crash reports');

    act(() => void fireEvent.keyDown(document.body, { key: 'k', ctrlKey: true }));
    await pass(500);
    expect(document.querySelector('[role=dialog] input'), 'cannot be opened either').toBeNull();

    // a write that ends while the window is hidden
    act(() => void toast.add({ title: 'Late: crash reports' }));
    send('shown');
    await pass(1_000);
    expect(covered()).toBeNull();
    expect(page()).not.toContain('Late: crash reports');
  });

  it('what was redacted while the window was hidden does not come back', async () => {
    await open();
    send('hidden');
    store.simulateRedaction('ws_acme');
    send('shown');
    expect(page()).not.toContain(secret);
    for (let i = 0; i < 40; i++) {
      await pass(50);
      expect(page()).not.toContain(secret);
    }
    expect(state()).toBeNull();
    expect(page()).toContain('Acme Demo Studio');
  });

  it('a change removes the text within one interval while the window stays open', async () => {
    await open();
    store.simulateRedaction('ws_acme');
    await pass(5_100);
    expect(page()).not.toContain(secret);
  });

  it.each(['silent', 'late'] as const)('%s answers hide the content after 10 s', async (mode) => {
    await open();
    store.privacySignal = mode;
    await pass(3_000);
    expect(page()).toContain(secret);
    await pass(8_000);
    expect(state()).toBe('unavailable');
    expect(page()).not.toContain(secret);
    expect(screen.getByText('Content is hidden')).toBeTruthy();
    store.privacySignal = 'normal';
    await pass(9_000);
    expect(page()).toContain(secret);
  });

  it('slow answers count', async () => {
    await open();
    store.privacySignal = 'slow';
    for (let i = 0; i < 30; i++) {
      await pass(1_000);
      expect(page()).toContain(secret);
    }
  });

  it('refused access discards and leaves only the way to another workspace', async () => {
    const { queryClient } = await open();
    store.privacySignal = 'refused';
    await pass(6_000);
    expect(state()).toBe('refused');
    expect(page()).not.toContain(secret);
    expect(page()).not.toContain('Acme Demo Studio');
    expect(
      JSON.stringify(
        queryClient
          .getQueryCache()
          .getAll()
          .map((q) => q.state.data),
      ),
    ).not.toContain(secret);
  });

  it('after sleep the content waits for a new answer', async () => {
    await open();
    store.privacySignal = 'silent';
    vi.setSystemTime(Date.now() + 3_600_000);
    await pass(1_000);
    expect(covered()).not.toBeNull();
    expect(page()).not.toContain(secret);
    store.privacySignal = 'normal';
    await pass(9_000);
    expect(page()).toContain(secret);
  });

  it('getting the focus back asks at once and does not flicker', async () => {
    await open();
    await pass(1_000);
    const before = vi.mocked(DemoStore.prototype.privacyState).mock.calls.length;
    act(() => void window.dispatchEvent(new Event('focus')));
    expect(covered()).toBeNull();
    await pass(10);
    expect(vi.mocked(DemoStore.prototype.privacyState).mock.calls.length).toBe(before + 1);
    expect(page()).toContain(secret);
  });

  describe('unsaved input', () => {
    const typed = 'typed but not saved';
    const box = () => document.querySelector<HTMLTextAreaElement>('main textarea');
    const type = () => {
      act(() => void fireEvent.change(box()!, { target: { value: typed } }));
      expect(box()!.value).toBe(typed);
    };

    it('survives hiding', async () => {
      await open(`/app/memories/${newest().id}/edit`);
      type();
      send('hidden');
      expect(box()).toBeNull();
      await pass(30_000);
      send('shown');
      await pass(1_000);
      expect(box()?.value).toBe(typed);
    });

    it('is dropped with a redaction, because it can quote the text', async () => {
      await open('/app/memories/new');
      type();
      send('hidden');
      store.simulateRedaction('ws_acme');
      send('shown');
      await pass(1_000);
      expect(box()?.value).toBe('');
    });

    it('is dropped when the redaction is noticed while the window is open', async () => {
      await open('/app/memories/new');
      type();
      store.simulateRedaction('ws_acme');
      await pass(7_000);
      expect(box()?.value).toBe('');
    });
  });
});

describe('the web prototype', () => {
  afterEach(cleanup);
  it('has no boundary and no control for it', async () => {
    renderPrototype({ path: '/app' });
    await screen.findByRole('heading', { level: 1, name: 'Overview' }, { timeout: 10_000 });
    send('hidden');
    expect(covered()).toBeNull();
    expect(document.querySelector('[data-slot=privacy-signal]')).toBeNull();
    expect(page()).toContain('Acme Demo Studio');
  });
});
