/*
 * What happens to the window, from every source that exists. None of them is enough alone:
 *
 * - Minimising: WebView2 tells the page nothing (measured, docs/reports/M6-WP06K-WINDOW-PRIVACY.md), so the desktop
 *   shell sends `NATIVE_WINDOW_EVENT`. Other webviews and browsers fire `visibilitychange`.
 * - Sleep and screen lock: on Windows the shell takes the page off the window before they begin and sends the same
 *   event. Elsewhere nobody tells the page in time; timers that did not run show it afterwards.
 *
 * All of these signals only hide content or ask for a check. A forged one can show nothing.
 */

/** Sent by apps/desktop/src-tauri/src/lifecycle.rs; `detail` is `hidden` or `shown`. */
export const NATIVE_WINDOW_EVENT = 'kaiwen:window';
/** `<html data-window>`, set with the event: it is still there for code that is loaded later. */
const nativeState = () => document.documentElement.dataset.window ?? 'shown';

const TICK_MS = 250;
/** A tick this late means that the computer slept or the page was suspended. A busy page may be a little late. */
export const SUSPENDED_AFTER_MS = 2_000;

export interface WindowLifecycleHandlers {
  /** Nobody can see the window: minimised, on a hidden tab, or suspended. */
  hidden(): void;
  /** It can be seen again. */
  shown(): void;
  /** It got the focus back and was visible all the time. */
  focused(): void;
  /** The page did not run for a while, or the clock was set back. `since`: when it last ran for certain. */
  suspended(since: number): void;
}

/** Returns the function that stops watching. */
export function watchWindow(on: WindowLifecycleHandlers): () => void {
  let nativeHidden = nativeState() !== 'shown';
  let visible = !nativeHidden && document.visibilityState !== 'hidden';
  const update = () => {
    const now = !nativeHidden && document.visibilityState !== 'hidden';
    if (now === visible) return;
    visible = now;
    if (now) on.shown();
    else on.hidden();
  };
  const onNative = (event: Event) => {
    const detail: unknown = (event as CustomEvent).detail;
    if (detail !== 'hidden' && detail !== 'shown') return;
    nativeHidden = detail === 'hidden';
    update();
  };
  const onFocus = () => {
    // no proof that the window may be shown: it gets the focus before the shell says so, for example after a lock
    if (visible) on.focused();
  };
  /** `freeze` and `pagehide` come before the page stops: the last picture must not hold content. */
  const onStop = () => on.hidden();
  const onResume = () => {
    if (visible) on.shown();
  };
  let last = Date.now();
  const tick = setInterval(() => {
    const now = Date.now();
    const since = last;
    const gap = now - since;
    last = now;
    if (gap > SUSPENDED_AFTER_MS || gap < 0) on.suspended(since);
  }, TICK_MS);

  window.addEventListener(NATIVE_WINDOW_EVENT, onNative);
  window.addEventListener('focus', onFocus);
  window.addEventListener('pagehide', onStop);
  window.addEventListener('pageshow', onResume);
  document.addEventListener('visibilitychange', update);
  document.addEventListener('freeze', onStop);
  document.addEventListener('resume', onResume);
  if (!visible) on.hidden();
  return () => {
    clearInterval(tick);
    window.removeEventListener(NATIVE_WINDOW_EVENT, onNative);
    window.removeEventListener('focus', onFocus);
    window.removeEventListener('pagehide', onStop);
    window.removeEventListener('pageshow', onResume);
    document.removeEventListener('visibilitychange', update);
    document.removeEventListener('freeze', onStop);
    document.removeEventListener('resume', onResume);
  };
}
