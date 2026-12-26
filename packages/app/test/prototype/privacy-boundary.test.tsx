import { toast } from '@kaiwen-technologies/ui';
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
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
    await import('../../src/prototype/features/settings/Page');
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

  it('reads no content before the first answer', async () => {
    const read = vi.spyOn(DemoStore.prototype, 'getMemory');
    vi.mocked(DemoStore.prototype.privacyState).mockImplementationOnce(
      () => ({ ok: false, status: 500, error: { code: 'INTERNAL', message: 'x' } }) as never,
    );
    await open();
    expect(state()).toBe('unavailable');
    expect(read).not.toHaveBeenCalled();
    await pass(6_000);
    for (let i = 0; i < 40 && !page().includes(secret); i++) await pass(50);
    expect(read).toHaveBeenCalled();
    expect(page()).toContain(secret);
    expect(covered()).toBeNull();
  });

  it('starts covered when the window was minimised before the interface was ready', async () => {
    document.documentElement.dataset.window = 'hidden';
    try {
      await open();
      expect(state()).toBe('hidden');
      expect(page()).not.toContain(secret);
      send('shown');
      await pass(1_000);
      expect(page()).toContain(secret);
    } finally {
      delete document.documentElement.dataset.window;
    }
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
    await pass(1_500);
    expect(state(), 'says that no answer came').toBe('unavailable');
    expect(page()).not.toContain(secret);
    store.privacySignal = 'normal';
    await pass(8_000);
    expect(page()).toContain(secret);
  });

  it('covers what lives outside the content: a menu and a notification', async () => {
    await open();
    const css = readFileSync(join(process.cwd(), '../ui/src/styles/index.css'), 'utf8');
    const rule =
      /(html\[data-privacy-covered='now'\][^{]*)\{\s*visibility: hidden !important;/.exec(css)![1]!;
    act(() => void toast.add({ title: 'Saved: crash reports' }));
    act(() => void fireEvent.keyDown(document.body, { key: 'k', ctrlKey: true }));
    await pass(500);
    expect(document.querySelector('[role=dialog] input')).not.toBeNull();
    const notice = screen.getByText('Saved: crash reports');
    window.dispatchEvent(new CustomEvent(NATIVE_WINDOW_EVENT, { detail: 'hidden' }));
    expect(covered()).toBe('now');
    expect(notice.matches(rule), 'the stylesheet hides it').toBe(true);
    await act(async () => {});
    await act(async () => {});
    expect(covered()).toBe('settled');
    expect(notice.matches(rule), 'and still while it fades out').toBe(true);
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

  describe('the results a person reads after a real sleep or lock', () => {
    const results = async () => {
      const button = screen.getByRole('button', {
        name: 'Privacy signal (simulated)',
      });
      act(() => void fireEvent.click(button));
      await pass(300);
      return [...document.querySelectorAll('[data-slot=privacy-results] > li')].map(
        (li) => li.textContent,
      );
    };
    const sleep = () => vi.setSystemTime(Date.now() + 60_000);

    it('are empty at first, and claim nothing about a lock', async () => {
      await open();
      expect(await results()).toEqual([]);
      send('hidden');
      await pass(5_000);
      send('shown');
      await pass(1_000);
      const [only, ...others] = await results();
      expect(only).toMatch(/^Hidden: compare the time.*Content back/);
      expect(only).not.toContain('stopped');
      expect(others).toEqual([]);
    });

    it('are in time when the sleep was announced, although the timers stopped', async () => {
      await open();
      send('hidden');
      sleep();
      await pass(500);
      send('shown');
      await pass(1_000);
      expect(await results()).toEqual([
        expect.stringMatching(/^Hidden before the pause.*stopped for 60 s/),
      ]);
    });

    it('are in time when the content is back before the timers run', async () => {
      await open();
      await pass(250 - (Date.now() % 250) + 5);
      send('hidden');
      sleep();
      send('shown');
      await pass(20);
      expect(covered()).toBeNull();
      await pass(500);
      expect(await results()).toEqual([
        expect.stringMatching(/^Hidden before the pause.*stopped for 60 s/),
      ]);
    });

    it.each([true, false])('are late without an announcement, told on waking: %s', async (told) => {
      await open();
      sleep();
      if (told) {
        send('hidden');
        send('shown');
      }
      await pass(1_000);
      expect(await results()).toEqual([expect.stringMatching(/^Too late.*for 60 s/)]);
    });

    it('are late for a sleep right after the content came back', async () => {
      await open();
      send('hidden');
      send('shown');
      await pass(20);
      sleep();
      await pass(1_000);
      const [last] = await results();
      expect(last).toMatch(/^Too late/);
    });
  });

  describe('the keyboard focus', () => {
    const away = async () => {
      send('hidden');
      await pass(500);
      send('shown');
      await pass(3_500);
    };
    const link = () => screen.getAllByRole('link').find((l) => l.closest('nav, [data-sidebar]'))!;

    it('returns to the same element', async () => {
      await open();
      const before = link();
      const href = before.getAttribute('href');
      act(() => before.focus());
      await away();
      expect(document.activeElement).not.toBe(before);
      expect(document.activeElement?.getAttribute('href')).toBe(href);
    });

    it('returns to the place in the text that was typed', async () => {
      await open(`/app/memories/${newest().id}/edit`);
      const box = () => document.querySelector<HTMLTextAreaElement>('main form textarea')!;
      act(() => void fireEvent.change(box(), { target: { value: 'typed text' } }));
      act(() => {
        box().focus();
        box().setSelectionRange(3, 5);
      });
      await away();
      expect(document.activeElement).toBe(box());
      expect(box().value).toBe('typed text');
      expect([box().selectionStart, box().selectionEnd]).toEqual([3, 5]);
    });

    it('goes to the start of the content after a redaction', async () => {
      await open(`/app/memories/${newest().id}/edit`);
      act(() => document.querySelector<HTMLTextAreaElement>('main form textarea')!.focus());
      send('hidden');
      act(() => void store.simulateRedaction('ws_acme'));
      send('shown');
      await pass(3_500);
      expect(document.activeElement?.id).toBe('main');
    });

    it('never moves to a neighbour of an element that is gone', async () => {
      await open();
      const gone = document.createElement('button');
      gone.textContent = 'Delete';
      document.querySelector('main')!.append(gone, gone.cloneNode(true));
      act(() => gone.focus());
      await away();
      expect(document.activeElement?.id).toBe('main');
    });

    it('stays where the person put it meanwhile, and nowhere when there was none', async () => {
      await open();
      await away();
      expect(document.activeElement).toBe(document.body);
      act(() => link().focus());
      send('hidden');
      await pass(500);
      send('shown');
      act(() => void fireEvent.keyDown(document.body, { key: 'Tab' }));
      await pass(20);
      act(() => void fireEvent.keyDown(document.body, { key: 'Tab' }));
      await pass(3_500);
      expect(document.activeElement).toBe(document.body);
    });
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

    /** Review, then save; `during` runs before the answer can arrive. */
    let earlier: string | null | undefined;
    const save = async (during?: () => void) => {
      const fields = document.querySelectorAll('main form input, main form textarea');
      act(
        () => void fireEvent.change(fields[fields.length - 1]!, { target: { value: 'because' } }),
      );
      act(() => void fireEvent.submit(document.querySelector('main form')!));
      await pass(100);
      const button = [...document.querySelectorAll('[role=dialog] button')].find(
        (b) => b.textContent === 'Save (simulated)',
      );
      expect(button, 'the review is open').toBeDefined();
      earlier = document.querySelector('[data-testid=editor-earlier-request]')?.textContent;
      act(() => void fireEvent.click(button!));
      during?.();
      await pass(500);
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

    it('survives when the record changed meanwhile, and saving meets the conflict', async () => {
      await open(`/app/memories/${newest().id}/edit`);
      type();
      send('hidden');
      const { id, revision } = newest();
      expect(store.updateMemory('ws_acme', id, revision, { importance: 0.9 }).ok).toBe(true);
      send('shown');
      await pass(1_000);
      expect(box()?.value).toBe(typed);
      const update = vi.spyOn(DemoStore.prototype, 'updateMemory');
      await save();
      expect(update.mock.calls[0]?.[2]).toBe(revision);
      expect(update.mock.results[0]?.value).toMatchObject({ error: { code: 'CONFLICT' } });
      send('hidden');
      send('shown');
      await pass(1_000);
      expect(box()?.value, 'also after the conflict').toBe(typed);
    });

    it('a save whose answer came while the window was hidden is not made twice', async () => {
      await open('/app/memories/new');
      act(
        () =>
          void fireEvent.change(document.querySelector('main form input')!, {
            target: { value: 'One' },
          }),
      );
      type();
      const create = vi.spyOn(DemoStore.prototype, 'createMemory');
      const count = store.data.memories.length;
      await save(() => send('hidden'));
      expect(create).toHaveBeenCalledTimes(1);
      expect(store.data.memories.length).toBe(count + 1);
      send('shown');
      await pass(1_000);
      expect(create, 'asked again with the same key').toHaveBeenCalledTimes(2);
      expect(create.mock.calls[1]?.[2]).toBe(create.mock.calls[0]?.[2]);
      expect(store.data.memories.length).toBe(count + 1);
      expect(box()?.value).toBe(typed);

      // an edit now changes the record that exists
      act(() => void fireEvent.change(box()!, { target: { value: 'typed later' } }));
      send('hidden');
      send('shown');
      await pass(1_000);
      expect(box()?.value, 'also edits after the save survive').toBe('typed later');
      await save();
      expect(create).toHaveBeenCalledTimes(2);
      expect(store.data.memories.length).toBe(count + 1);
      expect(store.data.memories.some((m) => m.content === 'typed later')).toBe(true);
    });

    it('text typed while a save is under way is not replaced by its result', async () => {
      await open(`/app/memories/${newest().id}/edit`);
      type();
      const later = () =>
        act(() => void fireEvent.change(box()!, { target: { value: 'typed meanwhile' } }));
      await save(later);
      expect(store.data.memories.some((m) => m.content === typed)).toBe(true);
      expect(box()?.value).toBe('typed meanwhile');

      await save(() => {
        act(() => void fireEvent.change(box()!, { target: { value: 'and hidden' } }));
        send('hidden');
      });
      send('shown');
      await pass(1_000);
      expect(box()?.value, 'also when the save is finished after the return').toBe('and hidden');
      expect(store.data.memories.some((m) => m.content === 'typed meanwhile')).toBe(true);
    });

    it('going back to the first text during a save survives hiding too', async () => {
      const { id, content } = newest();
      await open(`/app/memories/${id}/edit`);
      type();
      await save(() => {
        act(() => void fireEvent.change(box()!, { target: { value: content } }));
        send('hidden');
      });
      send('shown');
      await pass(1_000);
      expect(store.data.memories.find((m) => m.id === id)?.content).toBe(typed);
      expect(box()?.value).toBe(content);
      expect(screen.getByTestId('editor-dirty').textContent).toBe('Unsaved changes');
    });

    it.each([false, true])(
      'a creation that timed out after it was done is not made twice, hidden meanwhile: %s',
      async (hide) => {
        await open('/app/memories/new');
        const title = document.querySelector('main form input')!;
        act(() => void fireEvent.change(title, { target: { value: 'One' } }));
        type();
        const count = store.data.memories.length;
        const original = DemoStore.prototype.createMemory;
        const create = vi.spyOn(DemoStore.prototype, 'createMemory');
        create.mockImplementationOnce(function (this: DemoStore, ...args) {
          original.apply(this, args);
          return { ok: false, status: 504, error: { code: 'TIMEOUT', message: 'x' } } as never;
        });
        await save();
        expect(store.data.memories.length).toBe(count + 1);
        if (hide) {
          send('hidden');
          send('shown');
          await pass(1_000);
          expect(create, 'nothing is sent without being asked').toHaveBeenCalledTimes(1);
        }
        act(() => void fireEvent.change(box()!, { target: { value: 'edited after it' } }));
        await save();
        expect(store.data.memories.length, 'the same request again').toBe(count + 1);
        expect(earlier, 'the review says what is sent').toContain('“One”');
        expect(box()?.value).toBe('edited after it');
        await save();
        expect(earlier).toBeUndefined();
        expect(store.data.memories.length).toBe(count + 1);
        expect(store.data.memories.some((m) => m.content === 'edited after it')).toBe(true);
      },
    );

    it.each([
      ['the connection is lost', 503, 'DAEMON_UNAVAILABLE'],
      ['the request is cancelled', 0, 'ABORTED'],
      ['access is refused for a moment', 403, 'FORBIDDEN'],
    ])('nor when %s while it is asked again', async (_, status, code) => {
      await open('/app/memories/new');
      const title = document.querySelector('main form input')!;
      act(() => void fireEvent.change(title, { target: { value: 'One' } }));
      type();
      const count = store.data.memories.length;
      const original = DemoStore.prototype.createMemory;
      const create = vi.spyOn(DemoStore.prototype, 'createMemory');
      create
        .mockImplementationOnce(function (this: DemoStore, ...args) {
          original.apply(this, args);
          return {
            ok: false,
            status: 504,
            error: { code: 'TIMEOUT', message: 'x' },
          } as never;
        })
        .mockImplementationOnce(
          () => ({ ok: false, status, error: { code, message: 'x' } }) as never,
        );
      await save();
      await save();
      act(
        () =>
          void fireEvent.change(box()!, {
            target: { value: 'edited after both' },
          }),
      );
      await save();
      expect(create).toHaveBeenCalledTimes(3);
      expect(store.data.memories.length).toBe(count + 1);
      expect(box()?.value).toBe('edited after both');
    });

    it('a creation that was refused is sent with the corrected text', async () => {
      await open('/app/memories/new');
      const title = document.querySelector('main form input')!;
      act(() => void fireEvent.change(title, { target: { value: 'One' } }));
      type();
      const create = vi.spyOn(DemoStore.prototype, 'createMemory');
      create.mockImplementationOnce(
        () =>
          ({
            ok: false,
            status: 400,
            error: { code: 'INVALID_ARGUMENT', message: 'x' },
          }) as never,
      );
      await save();
      act(() => void fireEvent.change(box()!, { target: { value: 'corrected' } }));
      await save();
      expect(create.mock.calls[1]?.[1]).toMatchObject({ content: 'corrected' });
      expect(create.mock.calls[1]?.[2]).not.toBe(create.mock.calls[0]?.[2]);
    });

    it('settings too', async () => {
      await open('/app/settings');
      const days = () => document.querySelector<HTMLInputElement>('#settings-retention');
      act(() => void fireEvent.change(days()!, { target: { value: '77' } }));
      send('hidden');
      expect(days()).toBeNull();
      send('shown');
      await pass(1_000);
      expect(days()?.value).toBe('77');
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
