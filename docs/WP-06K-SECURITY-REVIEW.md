# WP-06K step K2: brief for the independent security review

> **Status:** prepared (2026-12-24), **no review has taken place**. For one human reviewer who did not write this code. Reviews by AI models were advisory and do not count. The result is recorded in the last section; [K4](WP-06K-DESKTOP-PLAN.md#steps) and every later step stay blocked until then. K3, an empty shell on synthetic data, was allowed before the review (Founder decision, 2026-12-25).

## What is asked

May a desktop window show a real local vault, built as described here? So far only an empty shell on synthetic data exists ([report](reports/M6-WP06K-K3-SHELL.md)): no command, no daemon connection. So this is a review of a **design**, of that shell, and of the **daemon and client code it will rest on**. A second look belongs to K4 and K6.

About one day should do for the questions below. Whoever has less time takes them in order.

## The system in five lines

- A Rust daemon keeps the vault (SQLite, not encrypted) and answers HTTP on `127.0.0.1` only, with a bearer token per principal.
- It refuses every request with an `Origin` header or a foreign `Host`, and never sends CORS headers.
- **Agents** are restricted by grants and by a sharing policy. A **user** is restricted by grants only and sees the whole workspace.
- The planned window (Tauri v2) runs the interface in a webview. Only its Rust process holds a token and calls the daemon.
- The webview can call a closed list of typed commands. Owner actions need a native confirmation outside of it.

## Attackers to assume

| Attacker | Can | Must not |
|---|---|---|
| Text stored in the vault by an agent | contain anything, script and links included | run in the window, trigger a command, or open a page unasked |
| Script injected into the webview | call every listed command with any argument | get the token, reach another command, file or address, or finish an owner action |
| A web page in the user's browser | send requests to `127.0.0.1` | read or change anything |
| A restricted agent | call the API with its own token | learn of hidden records, or that something was redacted |

Out of scope: an administrator or malware running as the same operating-system user. It can read the vault and the token file directly.

## Commands proposed for the read-only step (K4)

`health`, `me`, `list_workspaces`, `privacy_state`, `list_projects`, `list_memories`, `get_memory`, `memory_history`, `search`, `list_commits`, `show_commit`, `diff_commit`, `diff_revisions`, `blame`, `impact`, `list_evidence`, `list_relations`, `list_sessions`, `get_session`, `list_events`, `get_event`, `list_checkpoints`, `get_checkpoint`, `get_receipt`, `replay_context`.

Left out on purpose: everything that writes, `compile_context` and `report_delivery` (both leave records), `handoff`, and every operation that needs administrator, verify or workspace-administrator rights.

## Questions, most important first

| # | Question | Read |
|---|---|---|
| 1 | Is the boundary between webview and Rust process sound? Which Tauri settings are missing from the list? | [ADR-0055](adr/0055-ui-transport-and-authentication-boundary.md) |
| 2 | Can injected script finish an owner action, for example by hiding or timing the native dialog, or by changing the request after the plan was shown? | ADR-0055; confirmation token of a redaction, `crates/memory-storage/src/redact.rs` |
| 3 | Is a `user` principal with read, later write, the right choice? It is not restricted by the sharing policy. | [plan, decisions](WP-06K-DESKTOP-PLAN.md#decisions-taken-with-this-plan) |
| 4 | Is the token safe enough in a file with restricted rights until a keychain is used? How should it be created, replaced and revoked? | ADR-0055, "Credential custody" |
| 5 | Can redacted text stay visible or come back longer than claimed? Is hiding after 10 s acceptable? | [ADR-0057](adr/0057-privacy-change-signal.md), `packages/api-client/src/freshness.ts`, `invalidation.ts` |
| 6 | Does the new operation tell anybody more than it should? | `privacy_state` in `crates/memory-core/src/service_m3.rs` |
| 7 | Do the leak tests prove what they claim? Which response is missing? | `crates/memory-daemon/tests/disclosure_http.rs`, [K0 evidence](WP-06K-DESKTOP-PLAN.md#k0-evidence-so-far) |
| 8 | Does the transport hold against a browser and DNS rebinding? | `crates/memory-daemon/src/transport.rs` |

## What we already know

- The gates RC-1 to RC-4 are not met. Open points are listed in the [plan](WP-06K-DESKTOP-PLAN.md#k0-evidence-so-far).
- A redaction finds quotes by identifier and title. The owner has to name paraphrases and partial titles.
- Response times can still tell a restricted agent something about hidden records.
- Hidden text stays in the memory of the client until the daemon answers again. Copies, exports and screenshots are not covered.
- The removal times were measured on one Windows computer without a real webview.
- The HTTP parser is written by hand and not fuzzed. The vault is not encrypted.

More: [threat model](SECURITY-AND-PRIVACY.md), [known limitations](../SECURITY.md#known-limitations).

## How to work

1. Use a fresh clone and a disposable vault. `KAIWEN_MEMORY_DIR` and `KAIWEN_ANCHOR_DIR` must point to empty folders. **Synthetic data only.**
2. Build and test: `cargo test -p memory-daemon --locked`, then `pnpm install --frozen-lockfile` and `pnpm --filter @kaiwen-technologies/api-client run test`.
3. Report findings privately as described in [SECURITY](../SECURITY.md#reporting-a-vulnerability), never in a public issue or pull request.
4. Give each finding: severity (blocks K4, or later), place, what an attacker does, what happens, and a suggestion.

## Result (filled in after the review)

| Field | Value |
|---|---|
| Reviewer, and relation to the project | |
| Date and reviewed commit | |
| Questions not covered | |
| Findings, by severity, without exploit details | |
| Fixed, or accepted in writing by the maintainer | |
| Conclusion: K4 may start | |
