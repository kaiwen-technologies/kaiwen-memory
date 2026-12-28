/*
 * The keyboard focus after the privacy boundary removed the content and brought it back. The elements are new then, so
 * the old one is found again by what it was. It only gets the focus when nothing about it changed: a neighbour that
 * moved up could be another record or a button that deletes.
 */

export interface FocusPlace {
  readonly address: string;
  readonly look: string;
  /** Position among the elements that look the same, and how many there were. */
  readonly index: number;
  readonly count: number;
  readonly selection?: readonly [start: number, end: number, length: number];
}

const address = () => location.pathname + location.search;

function lookOf(el: Element): string {
  const labels =
    el instanceof HTMLInputElement ||
    el instanceof HTMLTextAreaElement ||
    el instanceof HTMLSelectElement
      ? [...(el.labels ?? [])].map((l) => l.textContent)
      : [el.textContent];
  const attributes = ['type', 'role', 'name', 'href', 'aria-label', 'placeholder', 'data-slot'];
  return JSON.stringify([el.tagName, ...labels, ...attributes.map((a) => el.getAttribute(a))]);
}

const alike = (tag: string, look: string) =>
  [...document.getElementsByTagName(tag)].filter((el) => lookOf(el) === look);

/** Undefined when nothing has the focus. */
export function rememberFocus(): FocusPlace | undefined {
  const el = document.activeElement;
  if (!(el instanceof HTMLElement) || el === document.body) return undefined;
  const look = lookOf(el);
  const same = alike(el.tagName, look);
  const text = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement ? el : null;
  const start = text?.selectionStart ?? null;
  const end = text?.selectionEnd ?? null;
  return {
    address: address(),
    look,
    index: same.indexOf(el),
    count: same.length,
    ...(text && start !== null && end !== null
      ? { selection: [start, end, text.value.length] as const }
      : {}),
  };
}

function find(place: FocusPlace): HTMLElement | undefined {
  if (place.address !== address()) return undefined;
  const same = alike((JSON.parse(place.look) as [string])[0], place.look);
  const el = same.length === place.count ? same[place.index] : undefined;
  return el instanceof HTMLElement && !el.matches(':disabled, [inert] *') ? el : undefined;
}

const LOOK_AGAIN_MS = 50;
const GIVE_UP_MS = 3_000;

/**
 * Waits for the content to load. Without a place (it was redacted, access ended) or when the element is not there any
 * more, the start of the content gets the focus. Whatever the person or the screen does with the focus meanwhile wins.
 * Returns the function that stops it.
 */
export function returnFocus(place: FocusPlace | undefined): () => void {
  let left = place ? GIVE_UP_MS / LOOK_AGAIN_MS : 0;
  const stop = () => {
    clearInterval(timer);
    for (const type of ['keydown', 'pointerdown']) window.removeEventListener(type, stop, true);
  };
  const look = () => {
    if (document.activeElement !== null && document.activeElement !== document.body) return stop();
    const el = place && find(place);
    if (!el && left-- > 0) return;
    stop();
    if (!el) {
      const main = document.getElementById('main');
      if (main) {
        main.tabIndex = -1;
        main.focus({ preventScroll: true });
      }
      return;
    }
    el.focus();
    const text = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement ? el : null;
    if (text && place.selection && text.value.length === place.selection[2])
      text.setSelectionRange(place.selection[0], place.selection[1]);
  };
  const timer = setInterval(look, LOOK_AGAIN_MS);
  for (const type of ['keydown', 'pointerdown']) window.addEventListener(type, stop, true);
  return stop;
}
