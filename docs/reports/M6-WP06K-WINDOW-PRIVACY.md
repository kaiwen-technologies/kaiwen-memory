# WP-06K: hiding content when nobody looks, evidence

> **Status:** built and checked on one Windows computer (2026-12-25), on synthetic events and data. No daemon, vault or token is connected. This is not the human review (K2) and closes none of the gates RC-1 to RC-4 or G3. It continues the [desktop shell](M6-WP06K-K3-SHELL.md).

## What exists

The desktop build shows content only while the window can be seen **and** a recent check of the privacy change signal ([ADR-0057](../adr/0057-privacy-change-signal.md)) allows it. Otherwise the content is removed from the page and a cover without any name or text is shown. The web prototype does not change.

| Part | Where |
|---|---|
| Tells the page that the window was minimised or came back | `apps/desktop/src-tauri/src/lifecycle.rs` |
| Collects all signs that the window is hidden, focused or was asleep | `packages/app/src/state/window-lifecycle.ts` |
| Checks, removes the content, covers | `packages/app/src/state/privacy-boundary.tsx`, rules in `packages/ui/src/styles/index.css` |
| Unsaved input of the memory editor and the settings survives hiding, not a redaction | `packages/app/src/prototype/shell/kept-input.ts` |
| Simulated signal and its menu | `packages/app/src/prototype/data/`, `shell/DemoControls.tsx` |

## What happens when

| Event | How it is noticed | What the window does |
|---|---|---|
| Minimised | message of the shell; `visibilitychange` where it exists | covers in the same step, removes the content |
| Shown again | the same, or the focus | stays covered until a check that started **afterwards** succeeds |
| Focus lost, window still visible | `blur` | nothing: another person can see the window as before, and checks go on every 5 s |
| Focus back | `focus` | asks at once, does not hide |
| Sleep, or the page was suspended | a one-second timer that is more than 4 s late, or a clock that was set back | covers until a new check succeeds |
| Screen lock | not reported by any system to Tauri 2 | checks go on; if the computer sleeps, as above |
| Text redacted elsewhere | the signal changes | removes and discards within 5 s |
| No answer, late answer, daemon gone | 2 s limit, content at most 10 s old | hides the content; it returns with the next answer |
| Access refused | 403 | discards; only another workspace can be opened |

## Decisions

| Decision | Reason |
|---|---|
| **The shell reports minimising** | WebView2 does not: `document.visibilityState` stays `visible` and there is no `visibilitychange`. A page that relies on it never hides anything on Windows |
| Two constant scripts instead of a command or Tauri's events | the page gets no permission; the scripts carry no data. A forged event can only hide content or cause a check |
| A cover by stylesheet first, then removal | dialogs, menus and notifications live outside the content; the attribute works for the next picture, whatever React still has to do |
| Notifications and the command palette are closed too | they live outside the content; a notification can name a record, the palette holds what was typed. A confirmation that arrives while the window is hidden is lost |
| Losing the focus hides nothing | two windows side by side are normal work, and the age limit still holds |
| Only the desktop build has it | the approved web prototype would reload its screens at every change of the browser tab |

## Tests in the real window

Windows 11 Home, WebView2 159.0.4402.78, release build, a plain backdrop behind the window, pictures of the screen at 30 to 45 per second.

| Test | Result |
|---|---|
| Before this change: minimised and restored | the old text is visible during the whole opening animation |
| Minimised for 1, 3 and 6 s, restored | the first pictures show the cover; the text returns after the check |
| Minimised for 5 min 13 s, restored | covered the whole time by the page's own record; the text returned after a new check. **No pictures of this return**, and a run of more than six minutes is not done: a person used the computer meanwhile |
| Page loaded again while minimised | covered from the start; the text returns after restoring |
| Text redacted while minimised (10.5 s) | in none of the pictures drawn after that |
| No answer, refused, waiting: light/English and dark/Turkish, 1280 and 480 wide | right message, no text of the workspace, no sideways scrolling |
| The boundary tests of the shell report (commands, network, scripts, navigation) | repeated, all refused |
| 116 views of 29 addresses | no error, no sideways scrolling, no policy violation |

Automated: `packages/app/test/window-lifecycle.test.ts`, `packages/app/test/prototype/privacy-boundary.test.tsx`, `packages/api-client/test/freshness.test.tsx`, `apps/web/test/desktop-shell.test.ts` and a Rust test in `lifecycle.rs`.

## Limits

- **After sleep the old text can be on the screen for up to about one second**, until the timer runs. The same holds after a screen lock without sleep: the text was never removed. K4 can ask Windows for its session and power messages in the native part.
- The text stays in the memory of the page while the window is hidden, so that it can return at once after a check. It is discarded after a redaction, a refusal or a change of the vault.
- The preview in the task bar and the task switcher belongs to Windows. What it keeps of a minimised window is not tested.
- A window that is covered by another one, or on another virtual desktop, counts as visible. The checks go on.
- ADR-0057 wants the check in the Rust process, because browsers slow the timers of hidden pages. Here it runs in the page, on synthetic data; the native part belongs to K4.
- Other input, such as a search text or a filter, is lost when the window is minimised.
- Two effects of a simulation: the demo loses its state at a restart, and `privacy_state` answers from the page itself.

## Needs a person

Sleep for 1 and 10 minutes, screen lock, the preview in the task switcher, macOS and Linux devices, a screen reader. For the first two: choose "Privacy signal (simulated)", "Redact it in 10 seconds", then lock the screen or let the computer sleep, and watch the first second after the return.

## Review

One separate AI agent that did not write the code read the first version. No P0 or P1. Three P2, fixed with tests:

1. Unsaved text was lost when the window was hidden after a save conflict. The input now keeps the version it started from.
2. A save whose answer came while the window was hidden could be made twice. The input now keeps the key of the request, so the service answers with the first result.
3. "Unsaved input survives" was true for the memory editor only. The settings do it too now, and other input is named under limits.

Also fixed: the cover says after 2 s that no answer came instead of showing "checking" for ever; a message of the shell that comes before the interface is ready is not lost; another data source starts a new session; two tests could pass for the wrong reason. The fixes were tested, not reviewed again. This is advisory and **not** the human review K2.
