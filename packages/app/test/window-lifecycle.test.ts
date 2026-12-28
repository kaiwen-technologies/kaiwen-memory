import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NATIVE_WINDOW_EVENT, watchWindow } from '../src/state/window-lifecycle';

const native = (detail: unknown) =>
  window.dispatchEvent(new CustomEvent(NATIVE_WINDOW_EVENT, { detail }));
let visibility: DocumentVisibilityState;
const setVisibility = (state: DocumentVisibilityState) => {
  visibility = state;
  document.dispatchEvent(new Event('visibilitychange'));
};

describe('watchWindow', () => {
  let events: string[];
  let stop: () => void;
  let since: number;
  beforeEach(() => {
    vi.useFakeTimers();
    visibility = 'visible';
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
    events = [];
    const log = (name: string) => () => void events.push(name);
    stop = watchWindow({
      hidden: log('hidden'),
      shown: log('shown'),
      focused: log('focused'),
      suspended(at) {
        since = at;
        events.push('suspended');
      },
    });
  });
  afterEach(() => {
    stop();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('minimising is reported by the shell, because the page still counts as visible', () => {
    native('hidden');
    native('hidden');
    expect(events).toEqual(['hidden']);
    native('shown');
    expect(events).toEqual(['hidden', 'shown']);
  });

  it('is shown only when no source says hidden', () => {
    native('hidden');
    setVisibility('hidden');
    native('shown');
    expect(events).toEqual(['hidden']);
    setVisibility('visible');
    expect(events).toEqual(['hidden', 'shown']);
  });

  it('ignores a message it does not know', () => {
    for (const detail of [undefined, null, 'open', { hidden: false }, true]) native(detail);
    expect(events).toEqual([]);
  });

  it('focus is only a reason to ask, and shows nothing that the shell hides', () => {
    window.dispatchEvent(new Event('focus'));
    expect(events).toEqual(['focused']);
    native('hidden');
    window.dispatchEvent(new Event('focus'));
    expect(events).toEqual(['focused', 'hidden']);
    native('shown');
    expect(events).toEqual(['focused', 'hidden', 'shown']);
  });

  it('losing the focus hides nothing', () => {
    window.dispatchEvent(new Event('blur'));
    expect(events).toEqual([]);
  });

  it('hides before the page is frozen or leaves the screen', () => {
    document.dispatchEvent(new Event('freeze'));
    document.dispatchEvent(new Event('resume'));
    window.dispatchEvent(new Event('pagehide'));
    window.dispatchEvent(new Event('pageshow'));
    expect(events).toEqual(['hidden', 'shown', 'hidden', 'shown']);
  });

  it('notices sleep by timers that did not run, and a clock that was set back', () => {
    vi.advanceTimersByTime(10_000);
    expect(events).toEqual([]);
    vi.setSystemTime(Date.now() + 60_000); // the computer slept: time passed, timers did not
    vi.advanceTimersByTime(1_000);
    expect(events).toEqual(['suspended']);
    expect(Date.now() - since).toBeGreaterThan(60_000);
    vi.setSystemTime(Date.now() - 60_000);
    vi.advanceTimersByTime(1_000);
    expect(events).toEqual(['suspended', 'suspended']);
  });

  it('stops', () => {
    stop();
    native('hidden');
    setVisibility('hidden');
    window.dispatchEvent(new Event('focus'));
    vi.setSystemTime(Date.now() + 60_000);
    vi.advanceTimersByTime(5_000);
    expect(events).toEqual([]);
  });
});
