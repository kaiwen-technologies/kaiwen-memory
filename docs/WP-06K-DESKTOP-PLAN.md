# WP-06K: Desktop connection plan

> **Status:** plan (2026-12-24); K3 is built on synthetic data (2026-12-25, [report](reports/M6-WP06K-K3-SHELL.md)). The plan authorizes no further dependency, real data, package or release. Each step from K4 on needs its own authorization. Boundary: [ADR-0055](adr/0055-ui-transport-and-authentication-boundary.md). Gates: [RC-1 to RC-4](UI-AND-UX.md#real-connectivity-acceptance-gates-rc-1-to-rc-4).

## Goal

The approved prototype shows a real local vault in a desktop window. The window never holds a token, and nothing destructive happens without a native confirmation. The browser version is a later, separate decision.

## Decisions taken with this plan

| Decision | Choice | Why |
|---|---|---|
| D-05, D-16 | Desktop first; the Local Web part of ADR-0055 stays Proposed | No new listener, session store or pairing; the agent API does not change |
| D-08 | Restore, lineage, connect and token reset stay guided CLI steps in the first version | They need the daemon stopped; a native path adds risk and no daily value |
| Principal | A dedicated `user` principal with read and write, without verify or admin | Smallest rights for daily use. A `user` is **not** restricted by the sharing policy: the window shows the whole workspace, as the CLI does |
| Order of K2 and K3 (2026-12-25) | K3 may be done before the human review. **K2 stays mandatory for K4 and every later step** | K3 has synthetic data, no command and no daemon connection. ADR-0055 asks for the review before a real connection |

A consequence of the principal row: owner actions (redaction, purge, verification, sharing) are refused to this principal. They come in K6, with a separate, explicit grant.

## Steps

| Step | Content | Done when | Needs first |
|---|---|---|---|
| **K0 Evidence** | Show the gates against the real daemon with synthetic data (table below) | every row is shown or its gap is accepted | nothing; started |
| **K1 Freshness (G3)** | [ADR-0057](adr/0057-privacy-change-signal.md) (accepted; daemon and client part implemented and measured, the native part belongs to K4): one read operation for users only, polled every 5 s, that changes with a redaction, purge, own permission change or replaced vault; content is hidden after 10 s without a successful check | ADR accepted, then daemon code and a measured staleness test | contract change: maintainer decision |
| **K2 Security review** | An independent human reviews ADR-0055, the command list, K0 and K1 ([brief](WP-06K-SECURITY-REVIEW.md), prepared; no review yet) | findings fixed or accepted in writing | a reviewer; blocks K4, not K3 |
| **K3 Empty shell** (built, [report](reports/M6-WP06K-K3-SHELL.md)) | Tauri v2 window with the prototype on mock data: capability files, strict CSP, no shell, HTTP or file plugin | a test shows that no command is exposed and that one added later is refused; no daemon call exists | dependency approval, licence and advisory check |
| **K4 Read only** | Typed read commands in the Rust process, UI principal, compatibility check, "daemon unavailable" state | the webview cannot obtain the token; synthetic vault only | K0 to K3 |
| **K5 Writes** | Create, edit, archive with revision checks and idempotent retry; a conflict keeps the draft | negative tests for stale revision, lost answer and revoked token | K4 |
| **K6 Owner actions** | Redaction, purge, revert and grants, each confirmed in a native dialog that shows the exact effect | injected script can request but never complete them | K5, review of the dialogs |
| **K7 Three systems** | The journeys of WP-06M on Windows, macOS and Linux | recorded runs | K6 |

Installers, signing, updates and publication (D-10, D-11) are not part of this plan.

## K0: evidence so far

All tests run against a real daemon over HTTP with synthetic data, in [`disclosure_http.rs`](../crates/memory-daemon/tests/disclosure_http.rs) unless named.

| Gate | Shown | Not shown yet |
|---|---|---|
| All | Every operation of the contract that an agent may call is probed for hidden text and identifiers. A new operation fails the test until it is probed (`every_operation_open_to_an_agent_is_probed_for_leaks`) | operations with owner or administrator rights are not part of the probe |
| RC-1 | After a redaction in which the owner names the candidates, no read returns the text to a user with read and write access (`after_a_redaction_no_read_returns_the_text_to_a_user`) | paraphrases, partial titles and unlinked events are found by no plan: the owner has to name them. Backup listings are not covered by this test |
| RC-2 | Impact, receipts, replay, handoff, search and history for a restricted agent; the same reads after a redaction | conflict answers of a merge: no interface exposes branches |
| RC-3 | Checkpoint pages and the commit log pass over hidden records; numbers, path lengths and policy counts are withheld ([ADR-0056](adr/0056-hidden-activity-numbers-and-quoted-text.md)) | pages of memories, events and sessions with many hidden records are probed for text, not compared page by page |
| RC-4 | Error answers of the probed operations; hidden and unknown records give the same error; the client discard rules, on mock data; removal after a real redaction, measured ([ADR-0057](adr/0057-privacy-change-signal.md#measured)) | the same in a real webview and after a real permission change |

The gates are **not** declared met. The remaining documented limits are in [SECURITY-AND-PRIVACY](SECURITY-AND-PRIVACY.md).

## Rollback

K0 is tests only. K1 adds one endpoint that nothing else depends on. K3 to K6 live in `apps/desktop`; removing it leaves the daemon and the agent API as they are.
