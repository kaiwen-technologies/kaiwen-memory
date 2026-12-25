# ADR-0058: Real data only where the system lets the shell hide it and cut the network

> **Status:** **Proposed** (2026-12-25). The Windows part exists on synthetic data. Nothing here is built for macOS or Linux, and no build can open real data. Needs a maintainer decision before step K4 of the [WP-06K plan](../WP-06K-DESKTOP-PLAN.md) and is an input to the human review (K2). Requirements: RC-1, RC-4.

## Problem

Two protections of the desktop shell depend on the operating system:

1. **Hiding before sleep and lock.** After waking, the last picture is on the screen before any program runs. Only a program that is told *before* can prevent that ([measured](../reports/M6-WP06K-WINDOW-PRIVACY.md)).
2. **No network for the page.** The content policy does not stop every request of a webview ([finding 1](../reports/M6-WP06K-K3-SHELL.md)). On Windows a browser switch does; the other webviews ignore it.

Tauri offers neither on macOS and Linux: `Resumed` and `Suspended` do not arrive on desktop systems. A shell that starts there today looks the same and protects less.

## Decision

**The connection to a daemon asks the platform for proof, and there is no other way to open one.**

- `curtain::install` will return `Option<HidesInTime>`, the network setup `Option<NoNetwork>`. (Today a failed registration stops the program.) Both types have a private field, so only the code that has registered with the system, or tested the block, can make one.
- The function that opens a daemon connection (K4) takes both **by value**. A platform without them does not compile a path to real data; one where registration fails at run time gets `None` and stays on synthetic data, with a plain message.
- There is no setting, variable or command-line switch to skip this. An override would be the first thing a guide recommends.
- `NoNetwork` is made by a check at every start: the page tries to reach a listener of the shell on loopback. A request that arrives means no proof. A setting that is present but does nothing then fails closed.
- Until then the shell says "synthetic data" on every system, as today.

This is written down, not built: the connection does not exist before K4, and a proof that nothing asks for would be dead code.

## What the systems offer

Read in documentation and in the source of the pinned crates. **None of the macOS and Linux rows was tried on a device.**

| | Windows (built) | macOS | Linux |
|---|---|---|---|
| Told before sleep | `PBT_APMSUSPEND`, about 2 s | `NSWorkspace.willSleepNotification`; an observer may delay sleep up to 30 s, reports of missing messages on battery with the lid closed | logind `PrepareForSleep` with a *delay* inhibitor, 5 s by default. Needs systemd or elogind |
| Screen lock | `WM_WTSSESSION_CHANGE` | **no supported way**: `com.apple.screenIsLocked` is widely used, undocumented, and Apple advises against it. `sessionDidResignActive` covers another user, `screensDidSleep` the display | logind `Lock` and `LockedHint`, or the ScreenSaver interface of the desktop; not every desktop sends them |
| Take the page off the window | child window hidden | `WKWebView.isHidden`, or a plain view above it | `gtk_widget_hide`, or a plain widget above it. A hidden page may stop drawing, so the widget above is the safer choice |
| Pictures kept by the system | the window is empty before it is minimised (measured in the report) | Mission Control and Dock keep pictures; `NSWindow.sharingType = none` does not remove them for certain | depends on the compositor |
| No network for the page | resolver rules, WebRTC policy | a content rule list that blocks every address, plus a proxy that leads nowhere (macOS 14, Tauri feature `macos-proxy`). A sandbox without the client permission is said to break local pages too | a proxy that leads nowhere and WebRTC off, or a package without network (Flatpak). The last one also cuts the shell from the daemon |

## Dependencies

**Not added; needs a decision.** `unsafe` declarations as on Windows are possible on macOS but worse: Objective-C calls and blocks by hand are easy to get wrong.

| Option | New packages | For | Against |
|---|---|---|---|
| macOS: `objc2`, `objc2-app-kit`, `objc2-foundation` as direct dependencies | none, already in the lockfile through Tauri | typed, maintained | two more features compiled; versions must follow Tauri |
| Linux: `gio` as direct dependency for D-Bus | none, already in the lockfile through GTK | no second D-Bus library, runs in GTK's loop | bound to GTK 3 like Tauri |
| Linux: `zbus` | many | does not need GTK | a second async runtime; not needed |
| A power or lock plugin | one or more each | less code | small projects, a command surface for the page |
| No protection, real data anyway | none | nothing to build | rejected: the text of a locked computer is on the screen |

Recommendation: the first two, when a macOS and a Linux device are there to test on. Until then these systems stay on synthetic data.

## Unusual cases on Windows

| Case | What happens | Open |
|---|---|---|
| Sleep or hibernation without a message before it | the message *after* waking hides the content and asks for a new check | the last picture can be seen until then |
| Hibernation | same messages as sleep. **The memory of the program, with the text, is written to the disk** | only disk encryption helps; belongs in the documentation of K4 |
| Power cut | the program is gone; it starts covered and asks first. It writes no content to the disk | what WebView2 keeps on disk once real data is shown must be checked in K4 |
| Another user, end of a remote session | hidden as with the lock | not tried with a real second user |
| Unlock or return without a message before | hidden, then a new check | |
| Process suspended by a debugger or a tool | the page notices when it runs again: at most two old pictures measured | nobody can tell a stopped process before; a person who can do this can also read its memory |
| Modern Standby (S0) | the messages are registered for it | sources disagree about delivery; this computer has S3 only. Needs a device, and until then a proof must not be given on S0 |

## Consequences

- macOS and Linux can be built and shown, never connected, until they earn both proofs.
- If macOS gets no supported lock message, the maintainer must decide between the undocumented one and hiding whenever the window loses the focus. The proof type makes this decision visible instead of accidental.

## Verification plan

A test that a missing proof opens no connection and that the types cannot be made elsewhere (compile-fail). On each system, on a device: sleep, lock, another user, minimise, pictures of the window only; 17 network attempts of the shell report. Repeat after each change of Tauri or the webview.
