# WP-06K: hiding content when nobody looks, evidence

> **Status:** built and checked on one Windows computer (2026-12-25), on synthetic events and data. No daemon, vault or token is connected. This is not the human review (K2) and closes none of the gates RC-1 to RC-4 or G3. It continues the [desktop shell](M6-WP06K-K3-SHELL.md).

## What exists

The desktop build shows content only while the window can be seen **and** a recent check of the privacy change signal ([ADR-0057](../adr/0057-privacy-change-signal.md)) allows it. Otherwise the content is removed from the page and a cover without any name or text is shown. The web prototype does not change.

| Part | Where |
|---|---|
| Decides when to hide and when the page may be seen again; talks to the page | `apps/desktop/src-tauri/src/lifecycle.rs` |
| Takes the page off the window, hears about sleep and the lock (Windows) | `apps/desktop/src-tauri/src/curtain.rs` |
| Collects all signs that the window is hidden, focused or was asleep | `packages/app/src/state/window-lifecycle.ts` |
| Checks, removes the content, covers | `packages/app/src/state/privacy-boundary.tsx`, rules in `packages/ui/src/styles/index.css` |
| Unsaved input of the memory editor and the settings survives hiding, not a redaction | `packages/app/src/prototype/shell/kept-input.ts` |
| Simulated signal and its menu | `packages/app/src/prototype/data/`, `shell/DemoControls.tsx` |

## What happens when

| Event | How it is noticed | What the window does |
|---|---|---|
| Minimised | window event of the shell | the shell takes the page off the window; the page covers and removes its content |
| Shown again | the same | the page draws its cover first, then the shell puts it back; the content waits for a check that started **afterwards** |
| Focus lost, window still visible | `blur` | nothing: another person can see the window as before, and checks go on every 5 s |
| Focus back | `focus` | asks at once, does not hide |
| Sleep (Windows) | message of the system **before** it sleeps | as minimised, and as shown again after waking |
| Screen lock, other user, end of a remote session (Windows) | message of the system | the same. A computer that wakes up locked stays covered until it is unlocked |
| Sleep without a message: macOS, Linux | a timer that is more than 2 s late, or a clock that was set back | covers until a new check succeeds; **the old picture is seen first** |
| Text redacted elsewhere | the signal changes | removes and discards within 5 s |
| No answer, late answer, daemon gone | 2 s limit, content at most 10 s old | hides the content; it returns with the next answer |
| Access refused | 403 | discards; only another workspace can be opened |

## Decisions

| Decision | Reason |
|---|---|
| **The shell reports minimising** | WebView2 does not: `document.visibilityState` stays `visible` and there is no `visibilitychange`. A page that relies on it never hides anything on Windows |
| Four constant scripts instead of a command or Tauri's events | the page gets no permission; the scripts carry no data, and the answers are whether the cover was drawn and whether the theme is dark. A forged event can only hide content or cause a check |
| **The shell hides the page itself** | after sleep the last picture is on the screen before any program runs, so the page is always too late |
| Hiding the child window, not the webview | a hidden webview stops drawing. This way the page draws its cover while nobody sees it (212 pictures in 1.5 s, measured) |
| The window takes the background of the page's theme | the page is asked for one word, light or dark, whenever it is covered or shown; it was white before |
| Ten functions of Windows declared by hand | no new dependency. `unsafe` stays forbidden in every other file; a test lists the functions |
| No answer, no picture | when the page does not report its cover, the window stays empty |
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

Automated: `packages/app/test/window-lifecycle.test.ts`, `packages/app/test/prototype/privacy-boundary.test.tsx`, `packages/api-client/test/freshness.test.tsx`, `apps/web/test/desktop-shell.test.ts` and Rust tests in `lifecycle.rs` and `curtain.rs` (the order of closing, covering, opening and telling, with a fake window).

### The old picture after sleep

The first version relied on the page's timer, and this report called the gap "up to about one second". That was an estimate. Measured by freezing all processes of the program for 4.6 s and letting them run again, seven times: **the old text was drawn once more every time and stood there for 16 to 53 ms** after the processes ran, plus the time before that, when the picture is on the screen and no program runs. A sleep of less than 4 s was not noticed at all. This is a fault, not a tolerance.

| After the change, answer of the check delayed by 1.5 s | Pictures with old text |
|---|---|
| Sleep message, frozen for 0.9 s and for 5 s, wake message | 0 of 144, 0 of 280; final build, 5 s: 0 of 143 |
| The same without the messages (what macOS and Linux have) | 1 of 150; final build: 2 of 290 |
| Messages for sleep, lock and user switch; minimising | none in the pictures of the window; hidden after 10 to 64 ms |

The messages were sent to the window by a test, and only the window was photographed. **A real sleep and a real lock are not tested yet.**

## Limits

- **macOS and Linux have no such protection**: there the old picture is seen after sleep, as described above. These systems may not open real data before that is solved ([ADR-0058](../adr/0058-real-data-needs-platform-protection.md), proposed).
- Windows gives a program about two seconds before it sleeps. When the power fails or the battery is empty there may be no message; then the message after waking hides the content and asks for a new check, and the timer does the same.
- The text stays in the memory of the page while the window is hidden, so that it can return at once after a check. It is discarded after a redaction, a refusal or a change of the vault.
- The preview in the task bar and the task switcher belongs to Windows. The page is off the window 16 ms before Windows begins to minimise it (order of the system's own events, both ways to minimise), so the picture it keeps should be empty. The preview itself was not photographed: that needs a picture of the screen.
- A window that is covered by another one, or on another virtual desktop, counts as visible. The checks go on.
- ADR-0057 wants the check in the Rust process, because browsers slow the timers of hidden pages. Here it runs in the page, on synthetic data; the native part belongs to K4.
- The keyboard focus returns to the element that had it, with the selection in a text, only when that element is there unchanged. Otherwise, and after a redaction, it goes to the start of the content. Open dialogs and menus do not return.
- Other input, such as a search text or a filter, is lost when the window is minimised.
- Two effects of a simulation: the demo loses its state at a restart, and `privacy_state` answers from the page itself.

## Needs a person

Sleep for 1 and 10 minutes, screen lock, the preview in the task switcher, macOS and Linux devices, a screen reader. For the first two: choose "Privacy signal (simulated)", "Redact it in 10 seconds", then lock the screen or let the computer sleep, and watch the first second after the return. Then open the same menu. It gives one result for each time the window was hidden; nothing is recorded outside the window:

| Result | Meaning |
|---|---|
| Hidden before the pause | sleep: the content was off the page before the computer stopped |
| Too late: hidden after the pause | **failed**: Windows did not say it before |
| Hidden: compare the time with your lock | lock or minimising: the page did not stop, so it cannot know what came first. The time must not be later than the lock |

The page knows nothing about the screen. Old text seen for a moment is a failed test, whatever the menu says. (Until 2026-12-26 the menu listed raw events and showed "noticed too late" also after a sleep that was announced in time.)

## Review

One separate AI agent that did not write the code read the first version. No P0 or P1. Three P2, fixed with tests:

1. Unsaved text was lost when the window was hidden after a save conflict. The input now keeps the version it started from.
2. A save whose answer came while the window was hidden could be made twice. The input now keeps the key of the request, so the service answers with the first result.
3. "Unsaved input survives" was true for the memory editor only. The settings do it too now, and other input is named under limits.

Also fixed: the cover says after 2 s that no answer came instead of showing "checking" for ever; a message of the shell that comes before the interface is ready is not lost; another data source starts a new session; two tests could pass for the wrong reason.

A second focused review looked at these fixes and at the native part. No P0 or P1. Two P2, fixed with tests: a new memory could still be made twice when the draft was edited after the return (the unanswered request is now finished first, with its own key), and no test covered the order of the native steps. Two P3, fixed: the message that the window is shown could get lost, and edits after saving a new memory were lost. A third one looked at saving, the order of the messages and the focus. No P0 or P1. One P2, fixed with a test: text typed while a save was under way was replaced by its result. One P3, fixed: a creation that timed out after it was done could be made twice when the text was edited before the next try; its request is now sent again first. One P3, open: after a change of the theme the empty window can have the old colour for a moment.

A fourth and last one (2026-12-26) looked only at the final state of saving, drafts and the results in the menu. No P0 or P1, no way found to lose typed text or to bring back redacted content. Before it, the author had found that a creation was forgotten when asking again failed too, and that the menu called an announced sleep late. One P2, fixed with a test: after an unclear answer the review showed the edited text while the earlier request was sent; it now says so. One P3, fixed with a test: a text put back to its start during a save did not survive hiding. One P3, left: a page that stops twice within two seconds, with the message to hide in between, can be called "before the pause"; the menu is a help for a test, not a protection. This is advisory and **not** the human review K2.
