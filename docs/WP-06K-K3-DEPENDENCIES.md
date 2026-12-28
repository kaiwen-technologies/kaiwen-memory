# WP-06K step K3: dependency research for the desktop shell

> **Status:** research (2026-12-24), kept as written. The maintainer approved the two crates and K3 before the [human review (K2)](WP-06K-SECURITY-REVIEW.md) on 2026-12-25. What was built, the real lockfile and the measurements that replace the estimates below: [report](reports/M6-WP06K-K3-SHELL.md). Three points turned out differently: no second frontend entry, `freezePrototype` off, and Base UI also writes a `<style>` element. Plan: [WP-06K](WP-06K-DESKTOP-PLAN.md).

## Answer

- **Two direct Rust crates, no npm package:** `tauri` 2.13.1 with a reduced feature set, and `tauri-build` 2.8.1. No plugin.
- They bring **212 packages on Windows, 211 on macOS, 247 on Linux** (the workspace has 240 today). No known advisory applies to the resolved versions. All licences allow use in an Apache-2.0 project.
- The existing interface runs unchanged except for **one component**: the chart writes a `<style>` element that a strict CSP blocks.
- **Tauri does not report sleep and wake on desktop systems.** The privacy signal (K1) must not rely on it. Measured later: **WebView2 does not tell the page about minimising either** ([report](reports/M6-WP06K-WINDOW-PRIVACY.md)).

## Method and its limits

| Fact | How it was obtained |
|---|---|
| Versions, dates, minimum Rust | crates.io and npm registries |
| Transitive packages | a throwaway script that resolves the crates.io index per system (x86-64 Windows and Linux, ARM macOS), outside the repository. Apart from `utf_types`, every package name also occurs in Tauri's own lockfile at the 2.13.1 tag. The real lockfile can differ by a few packages |
| Licences | deps.dev, for all 295 packages of the default feature set |
| Advisories | OSV for the same 295 packages, and a direct scan of 1,674 RustSec entries. Control: the OSV query does find the known advisories of `tauri` 2.11.0 and `glib` 0.18.5 |
| CSP | the prototype build served locally under a strict policy, in a Chromium browser, not in a webview |
| Tauri and WebView2 behaviour | official documentation and Tauri's source at the release tags |

Size, memory, start time and everything in a real window are **not measured**.

## Direct dependencies

| Package | Version (release) | Licence | Class | Reason |
|---|---|---|---|---|
| `tauri` | 2.13.1 (2026-12-12) | Apache-2.0 OR MIT | **required** | the window. Needs Rust 1.92; the workspace has 1.99 |
| `tauri-build` | 2.8.1 (2026-12-12) | Apache-2.0 OR MIT | **required** | build step; creates the permission files |
| `@tauri-apps/api` | 2.13.0 (2026-11-28) | Apache-2.0 OR MIT | from K4 | typed `invoke`; has no dependencies. K3 has no command to call |
| `@tauri-apps/cli` or `tauri-cli` | 2.13.1 (2026-12-12) | Apache-2.0 OR MIT | optional | makes installers. Development works with `cargo` and the feature `custom-protocol` |
| `cargo-deny` | 0.22.3 (2026-12-03) | MIT OR Apache-2.0 | optional | licence and advisory check in CI; a tool, not part of the program |

Tauri 3 exists only as alpha (3.0.0-alpha.7) and is not considered.

### Features of `tauri`

Proposed: `default-features = false`, `features = ["wry", "common-controls-v6", "x11"]`.

| Feature | Choice | Reason |
|---|---|---|
| `wry`, `common-controls-v6`, `x11` | keep | the webview; Windows dialogs; Linux without Wayland |
| `dynamic-acl` | **leave out** | permissions could be added while the program runs |
| `compression`, `dbus` | leave out | smaller tree; no need in K3 |
| `devtools`, `unstable`, `macos-private-api`, `isolation`, `protocol-asset`, `tray-icon` | leave out | off by default; `devtools` would open the inspector in release builds |

### Official plugins

| Plugin (version) | Class | Extra packages Win / macOS / Linux | Reason |
|---|---|---|---|
| `dialog` (2.9.0) | later, K6 | 7 / 8 / 6 | native confirmation. Brings `fs` along; `rfd` (0.18.0, MIT) alone is the smaller choice. Decide in K6 |
| `single-instance` (2.5.5) | optional, K4 | 7 / 6 / 36 | two windows would only poll twice |
| `opener` (2.7.3) | optional, K5 | 6 / 6 / 40 | open a web link after a question. Until then links stay closed |
| `window-state` (2.5.1) | optional | 5 / 5 / 4 | convenience |
| `updater` (2.14.1) | not now | 55 / 57 / 45 | belongs to D-10 and D-11 |
| `shell`, `http`, `fs` | **unnecessary, refused** | 16, 64, 5 on Windows | each would give the webview a way around the closed command list |
| `store`, `log`, `process`, `os`, `notification` | unnecessary | 9, 6 on Windows for `store`, `log`; others not counted | notifications and logs could also copy private text |

## Licences

Package counts for the 295 packages of all three systems together.

| Licence | Packages | Duty when we distribute |
|---|---|---|
| MIT, Apache-2.0, BSD, Zlib, 0BSD, Unlicense and combinations | 271 | ship the notices |
| Unicode-3.0 (partly combined) | 19 | ship the notice |
| MPL-2.0: `cssparser`, `cssparser-macros`, `dtoa-short`, `selectors`, `option-ext` | 5 | ship the notice and say where the source of these files is. Our own code is not affected as long as we do not change theirs |

No GPL, LGPL or unknown licence among the crates. On Linux the program links to the system's WebKitGTK and GTK (LGPL), which are not shipped by us; an AppImage would ship them and needs its own check. Every distributed build needs a generated notices file. This is an engineering reading, not legal advice.

## Known vulnerabilities

| Advisory | Affects | Fixed in | 2.13.1 |
|---|---|---|---|
| [GHSA-w28w-mhc8-qvjv](https://github.com/tauri-apps/tauri/security/advisories/GHSA-w28w-mhc8-qvjv), high: one webview could read large answers meant for another | 2.0.0 to 2.11.5 | 2.11.6 | not affected |
| [GHSA-7gmj-67g7-phm9](https://github.com/tauri-apps/tauri/security/advisories/GHSA-7gmj-67g7-phm9), medium: a remote page could pass as local on Windows | 2.0 to 2.11.0 | 2.11.1 | not affected |
| [GHSA-c9pr-q8gx-3mgp](https://github.com/tauri-apps/plugins-workspace/security/advisories/GHSA-c9pr-q8gx-3mgp), high: `shell` plugin | up to 2.2.0 | 2.2.1 | plugin not used |

Both Tauri advisories hit exactly our boundary, so a floor of 2.11.6 and an advisory check in CI are part of the proposal. One window only, and no remote page ever, lowers the effect of the next one.

**Fresh releases:** a new lockfile would take the newest versions, some of them hours old. The frontend already waits seven days; the Rust side should do the same by pinning older versions when the lockfile is made.

## Systems

| | Windows | macOS | Linux |
|---|---|---|---|
| Webview | WebView2 (Chromium) | WKWebView, updated with macOS | WebKitGTK 4.1, from the distribution |
| Tauri's minimum | Windows 7 | 10.15 | not stated |
| Proposal | Windows 10 1803 and 11 | 14, because the setting against timer suspension needs it | Ubuntu 22.04 or newer |
| To build | MSVC tools | Xcode tools | `libwebkit2gtk-4.1-dev`, `librsvg2-dev`, `libxdo-dev`, `libayatana-appindicator3-dev`, `libssl-dev`, per Tauri's list; which of them our small feature set needs is open |

**WebView2.** Preinstalled on Windows 11 and on current Windows 10. It updates itself, and a running program uses the new version only after a restart. Installer choices: download when missing (+0 MB, needs internet), +1.8 MB, offline +127 MB, fixed version +180 MB. Proposal: download when missing, plus a minimum version. A fixed version would make us responsible for browser security updates. K3 makes no installer.

## Window security settings

- **CSP** (`app.security.csp`), as tested: `default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; object-src 'none'`. In the shell `connect-src` becomes `ipc: http://ipc.localhost`, Tauri's internal channel. No daemon address, no `unsafe-inline`, no `unsafe-eval`.
- **Commands.** Tauri allows every command of the program to every window **by default**. `AppManifest::commands` in `build.rs` turns that around; then each command needs a permission. K3 has zero commands.
- **Capabilities.** Every file in `capabilities/` is active by default. We name the files in the configuration: one for the window `main`, local pages only, no `remote`, and an empty permission list.
- `withGlobalTauri: false`, `freezePrototype: true` (try it with the interface), asset protocol off, `devtools` off, browser shortcuts off on Windows, new windows and navigation away denied, own data directory.
- **Isolation pattern:** not proposed. It guards against hostile frontend packages, costs encryption for each message and has limits on Windows. The reviewer in K2 may decide otherwise.

## Sleep, background and focus

| Fact | Effect on K1 |
|---|---|
| Tauri's `Resumed` event is not supported on Windows, macOS and Linux | no wake signal from Tauri |
| Windows sends its own wake message; the other systems have their own | possible later, with code per system. Not needed if the rules below hold |
| Chromium slows timers of hidden pages to once a second, after five minutes to once a minute | checks come too late, so the content age passes 10 s and the gate closes. Safe, but the view reloads when it returns |
| WebKit can **suspend** a hidden page completely; `backgroundThrottling` changes this only on macOS 14 and later | the timer that removes old text does not run. Old text can be on screen for a moment when the window returns |
| `performance.now()` stands still during sleep except on Windows; Rust's `Instant` makes no promise | K1 uses the wall clock, which is right. The native part must do so too |

**Proposal for K4:** hide the content when the window is hidden, not only when a timer fires, and show it again after a successful check. On focus and on return, check at once (`recheck()` exists; nothing calls it yet). Closing the window ends the program; no tray and no background process. The daemon keeps running.

## Reuse of the interface

React 19, TypeScript, Tailwind and the shadcn Base UI components stay as they are; `apps/desktop` is a second thin entry next to `apps/web`, with the same `App` and its own platform adapter.

| Tested | Result |
|---|---|
| 21 screens under the strict policy | all open |
| 35 menus and dialogs on 7 screens, opened by script | no violation |
| Chart on the overview | blocked: `packages/ui/src/components/ui/chart.tsx` writes a `<style>` element, so the bars turn black. It has to set its colours through the `style` property, which the policy allows. No exception in the policy |

Also to handle: the default production build shows a placeholder, the prototype needs the existing switch `VITE_KAIWEN_PROTOTYPE=1`; the window must open `/app`, not `/index.html`; WebKit was not tried.

## Size and use of resources

| | Value |
|---|---|
| Interface, prototype included | 2.8 MB, 0.7 MB with gzip (measured) |
| Program | estimate 5 to 15 MB, webview not included. Tauri's documentation gives no number |
| Memory | estimate 100 to 300 MB, mostly the webview's own processes |
| Checks | one small request every 5 s, from K4 on |

The estimates are guesses until K3 measures them on Windows.

## Plan for K3

1. **Own Cargo workspace** in `apps/desktop/src-tauri` with its own lockfile, excluded from the root. The daemon's dependencies do not move.
2. Lockfile with releases at least seven days old; licence and advisory check; the list of packages in the pull request.
3. Chart fix in `packages/ui`, with a test that no component writes a `<style>` element.
4. Shell: one window, the settings above, mock data, zero commands.
5. Tests: exact list of commands and permissions; configuration test for CSP, `remote`, `withGlobalTauri`, `devtools`; a source test that no daemon address, token path or HTTP client appears.
6. Run on Windows by hand, with the first half of the table below. CI builds for three systems as a new check, not yet required.
7. Measure size, memory and start time.

Rollback: delete `apps/desktop`.

## K1 tests in a real window

| # | Test | Passes when | Step |
|---|---|---|---|
| 1 | Injected script calls unlisted commands, `fetch` to the daemon, `window.open`, navigation | everything is refused | K3 |
| 2 | A stored text with script and markup is shown | nothing runs | K3 |
| 3 | Simulated privacy signal: change, refusal, silence | text is gone within 8 s, 11 s when silent | K3 on mock data, K4 with the daemon |
| 4 | Minimised for 1, 6 and 30 minutes, then shown | no old text in any frame of a screen recording | K3 |
| 5 | Sleep for 1 and 10 minutes, wake with and without the daemon | as 4; text returns only after a check | K3, K4 |
| 6 | Screen lock, other virtual desktop, window covered | as 4 | K3 |
| 7 | Clock moved forward and back | the age limit is never extended by more than one interval | K3 |
| 8 | Redaction by the CLI while the window shows the record, 30 times | at most 8 s | K4 |
| 9 | Daemon stopped, restarted, vault replaced, grant removed, token revoked | content removed; right message; no old text after reconnecting | K4 |
| 10 | Task switcher preview, page history, reload, data directory on disk | no redacted text; what the system keeps is documented | K4 |

Each on Windows first; macOS and Linux before K7 closes.

## Gates that stay open

Human security review (K2); K1 in a real window; sleep, background and reconnection; RC-1 to RC-4; G3; the conditions for real daemon access in [ADR-0055](adr/0055-ui-transport-and-authentication-boundary.md). This document closes none of them.

## Sources

[Tauri releases](https://github.com/tauri-apps/tauri/releases) · [CSP](https://v2.tauri.app/security/csp/) · [capabilities](https://v2.tauri.app/security/capabilities/) · [configuration](https://v2.tauri.app/reference/config/) · [prerequisites](https://v2.tauri.app/start/prerequisites/) · [Windows installer](https://v2.tauri.app/distribute/windows-installer/) · [isolation](https://v2.tauri.app/concept/inter-process-communication/isolation/) · [WebView2 distribution](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/distribution) · [event loop source, `Resumed`](https://github.com/tauri-apps/tao/blob/tao-v0.38.0/src/event.rs) · [Chrome timer throttling](https://developer.chrome.com/blog/timer-throttling-in-chrome-88) · [WebKit power use](https://webkit.org/blog/8970/how-web-content-can-affect-power-usage/) · [`performance.now()`](https://developer.mozilla.org/en-US/docs/Web/API/Performance/now) · [Rust `Instant`](https://doc.rust-lang.org/std/time/struct.Instant.html) · [RustSec](https://rustsec.org) · [OSV](https://osv.dev)
