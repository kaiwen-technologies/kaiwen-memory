# WP-06K step K3: the desktop shell, evidence

> **Status:** built and checked on one Windows computer (2026-12-25). Synthetic data only: no daemon, vault or token is connected. This is not a release, not the human review (K2), and it closes none of the gates RC-1 to RC-4 or G3.

## What exists

`apps/desktop/src-tauri` is a Rust workspace of its own with a lockfile of its own. It opens one window that shows the prototype interface of `apps/web`. It has **no command** that the page could call, and its only permission list is empty.

| Part | Where |
|---|---|
| Window, blocked navigation, new windows, downloads and device permissions | `src/main.rs`, `src/boundary.rs` |
| Content policy, browser settings | `tauri.conf.json` |
| Permissions: none granted; a command added later is refused until one is | `capabilities/main.json`, `permissions/none.toml` |
| Build of the interface | `apps/web/vite.desktop.config.ts` |
| Boundary tests in the required `frontend` check | `apps/web/test/desktop-shell.test.ts` |
| Builds on three systems, not a required check | `.github/workflows/desktop.yml` |

```sh
pnpm install --frozen-lockfile
pnpm run desktop:interface
cd apps/desktop/src-tauri && cargo run --release --locked
```

## Decisions

| Decision | Reason |
|---|---|
| K3 before the human review K2 | Founder decision, 2026-12-25. ADR-0055 asks for the review before a **real daemon connection**, and K3 has none. K2 stays mandatory for K4 and everything after it |
| No second frontend entry in `apps/desktop` | The build of `apps/web` is enough while the data is synthetic, and `pnpm-lock.yaml` does not change. K4 needs its own entry |
| Feature `custom-protocol` of `tauri` | A build switch without packages: the program always shows the embedded files, never a development server |
| **The webview has no network** (Windows) | See the first finding below |
| `freezePrototype` stays off | The chart library sets `valueOf` on its own objects. With a frozen `Object.prototype` the overview does not open |
| `StrictCspProvider` | Base UI adds a `<style>` element for selects and scroll areas. Its own switch turns that off; the rule is in our stylesheet |
| Chart colours through the `style` property | The registry component writes a `<style>` element, which the policy blocks |

## Findings of the tests in the real window

1. **A cancelled navigation still sends its request.** On WebView2 159 `location.href = "http://127.0.0.1:…/?secret"` reached the server although the shell cancels it. Other versions were not compared. The content policy has no rule for this, nor for `preconnect` and WebRTC. The browser process is therefore started with `--host-resolver-rules="MAP * ~NOTFOUND"` and `--webrtc-ip-handling-policy=disable_non_proxied_udp`. After that nothing arrived: no request, no connection, no UDP packet. **These two switches work on Windows only.** On macOS and Linux this way out is untested and must be closed before K4.
2. **An empty command list protects nothing.** Without a permission manifest of its own, Tauri lets the page call every command that the program registers. `permissions/none.toml` creates that manifest; an unknown command is now refused with "not allowed by ACL". Found by the review below, before any command existed.
3. The frozen prototype and the style element of Base UI, see above.

## Tests in the real window

Windows 11 Home, i5-12450H, 15.7 GB, WebView2 159.0.4402.78, release build. The window was driven through the debugging port of WebView2, which is switched on from outside by an environment variable; the program has no code for it. Another program of the same user can do the same. That is outside what this boundary can stop.

| Test | Result |
|---|---|
| 19 commands called by injected script, own names and Tauri's (window, event, path, menu, shell, http, fs …) | all refused |
| 17 network attempts (`fetch`, WebSocket, images, frames, forms, …) against a listening server | nothing arrived |
| Inline script, inline handler, `javascript:` link, `<style>`, blob worker, `eval` | all blocked |
| New windows, 6 kinds of navigation, download | the window stays where it is; nothing arrived |
| WebRTC and `preconnect` | nothing arrived |
| Location, notifications, clipboard reading, microphone | refused |
| 29 addresses (22 screens and details), light/English and dark/Turkish, 1280 and 480 wide: 116 views | no error, no sideways scrolling, no policy violation |
| Keyboard: skip link, focus ring, command palette, select, Escape, question before leaving an unsaved note | works |
| F5 and F12 | do nothing |
| Display scales 100 to 300 % | no sideways scrolling; **emulated**, the real screen has 125 % |
| Real resizing, 1600×1000 and 900×700, maximised | works; the smallest size a person can drag to is 480×480 |

One console warning exists in the prototype itself (React Router's blocker and script-driven history).

## Measured

Same computer, power plan "High performance", interface files included in the program.

| | Value | How |
|---|---|---|
| Program file | 10.4 MB | release build, symbols removed |
| Start, new profile | 1.24 s (1.20 to 1.28) | from process start to the first painted content; median of 8 |
| Start, existing profile | 1.02 s (0.97 to 1.10) | same |
| Memory when idle | 119 MB, of which the program itself 4.5 MB | private working set of all 7 processes, 30 s after the start |
| Processor when idle | 0.5 % of one core | over 30 s |
| Open connections when idle | none | list of TCP connections |

The files were already in the memory of the system. **A start after a reboot is not measured.** The plain sum of the working sets is 434 MB, but it counts shared pages several times.

## Review

One separate AI agent that did not write the code reviewed the change. No P0; one P1 (finding 2 above) and two P2 (tests that could pass although the boundary was broken) were fixed with tests. This is advisory and **not** the human review K2.

## Dependencies

Two direct crates: `tauri` 2.13.1 (`default-features = false`; `wry`, `custom-protocol`; Windows `common-controls-v6`; Linux `x11`) and `tauri-build` 2.8.1. No plugin, no npm package; the root `Cargo.lock` and `pnpm-lock.yaml` are unchanged.

| | Result (2026-12-25) |
|---|---|
| Packages used, the shell itself included | Windows 215, macOS 218, Linux 256 |
| Lockfile | 371 packages, all from crates.io, checksums equal to the index, none withdrawn, all at least 7 days old. 17 were pinned to an older version for that |
| Licences | permissive, 19 with Unicode-3.0, 5 with MPL-2.0 (`cssparser`, `cssparser-macros`, `dtoa-short`, `option-ext`, `selectors`). No GPL or LGPL among the crates used |
| `cargo audit` 0.23.0, 1,691 RustSec entries | nothing reported |
| OSV, all 371 packages | nothing reported; the control queries (`tauri` 2.11.0, `glib` 0.18.5) are found |
| Code that runs during the build on Windows | 31 build scripts, 19 macro crates |

**No entry in a database is not a proof of safety.** Before anything is distributed: a file with all notices (16 crates ship no licence text) and the place of the MPL-2.0 sources.

## Not checked

- Sleep, screen lock, start after a reboot, other physical screens, a screen reader: they need a person.
- The browser's own context menu is on (copy, paste, reload, print). Decide before real data.
- `light-dark()` in charts needs WebKit of Safari 17.5 or WebKitGTK 2.44. No chart uses colours per theme yet.
- macOS and Linux: only CI, once the branch is pushed. No real device.
- Hiding content when the window is hidden, and the privacy signal: see the [next report](M6-WP06K-WINDOW-PRIVACY.md).
