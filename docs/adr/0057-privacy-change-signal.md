# ADR-0057: Privacy change signal for a connected UI

> **Status:** **Accepted** by the maintainer (2026-12-24). The daemon operation (contract 1.6.0) and the client rules are implemented; **the rule for the Rust process and the webview (section 3, rule 5) is not**, because no Desktop application exists, and no UI is connected to a daemon. The independent human security review is still open. It is step K1 of the [WP-06K plan](../WP-06K-DESKTOP-PLAN.md), closes gap G3 and defines the privacy-freshness policy of [UI-AND-UX](../UI-AND-UX.md#server-state-cache-freshness-and-privacy). It adds one operation to the contract. Requirements: RC-1, RC-4.

## Problem

A window that shows a record keeps showing it after the owner redacts it with the CLI. The client already removes everything it holds when told to (`InvalidationController.discard`), but nothing tells it:

- An error code arrives only if the window happens to make a request that fails. A read after a finished redaction succeeds.
- The client can detect a replaced vault from its identity, but **the daemon does not report that identity over HTTP** (it is in the database and the anchor only). That rule cannot fire against a real daemon today.
- A 30 second `staleTime` schedules refetches. It removes nothing.

## Decision

### 1. One read operation

`GET /v1/workspaces/{workspace_id}/privacy-state` answers two opaque strings, compared for equality only:

| Field | Changes when | Client reaction |
|---|---|---|
| `vault_token` | the vault, its lineage or its instance is another one (restore, replacement) | discard everything (`vault_replaced`) |
| `privacy_token` | a redaction or purge of the workspace is applied, or the caller's own grant in it changes | discard the workspace (`redaction`), drafts included |

- Each token is a SHA-256 over a versioned label and the inputs. It is not a secret, a credential or a counter, and promises no order.
- Inputs of `vault_token`: vault, lineage and instance id. Inputs of `privacy_token`: those, the workspace, the principal, its grant, and the number of redaction and purge records. These records are permanent, so the number only grows. No new table or migration is needed.
- It is answered behind the redaction barrier. While a confirmed redaction is unfinished it returns `REDACTION_PENDING`, and the client discards on that code already. A disabled principal or a replaced token answers `UNAUTHENTICATED`, which discards everything today. A removed grant answers `FORBIDDEN` and a missing workspace `NOT_FOUND`; **the client discards on neither today**. Both are also ordinary refusals elsewhere, so the new rule applies to the answer of this operation only (section 3).
- **Ordinary edits do not change the tokens.** They are a matter of freshness, not of privacy, and would delete drafts on every write.
- **A change of the sharing policy does not change them.** The policy restricts agents, never a `user`, so what the window may show stays the same.

### 2. Only for a `user` principal

An agent is refused, with a new authorization class `workspace_read_user`. A restricted agent that could read the token would learn that the owner redacted something, even without a number. If agents ever need such a signal, it needs its own decision and has to include the sharing policy.

### 3. Freshness policy

| Rule | Value |
|---|---|
| Check interval, for the open workspace | 5 s after the previous answer |
| Timeout of one check | 2 s |
| **Maximum age:** content is hidden when the last successful check **started** longer ago | **10 s** |
| Time from the decision to an empty screen | at most 1 s, measured |

So redacted text leaves an open window **within 11 s, also when the daemon hangs or stops**, and normally within about 6 s. See "Measured" below.

1. **Baseline first.** The first check finishes before the first content read starts. Otherwise a redaction between the two would never be noticed.
2. A read that started before a discard never fills the cache afterwards (existing epoch rule).
3. **Fail closed.** No answer, an unknown answer or an unknown error counts as no check. After 10 s the content is hidden, not only marked as old. `FORBIDDEN` and `NOT_FOUND` from this operation discard the workspace at once, drafts included.
4. After sleep, or when a hidden window is shown again, content stays hidden until a new check succeeds. Elapsed time must include sleep; a clock that stops during sleep is not enough.
5. The check runs in the Rust process of the Desktop app, because a webview slows down timers of hidden windows. The webview receives "discard" and "valid for another N ms" only. N counts from the **start** of the check, not from its answer, and the webview hides its content by itself when N runs out. A message carries its check number and a deadline on a clock that both sides read and that includes sleep; a late or older message is ignored. Without this, a slow check would add up to 2 s to the maximum.
6. A window that opens a workspace discards what the client still holds of it before it shows anything: an earlier window may have left content that no check was compared with. Drafts of that workspace go too, so a draft that should survive a change of workspace has to be kept elsewhere.

### 4. What this does not cover

Text that a person copied, exported or photographed, memory pages of the operating system, and another program's own cache.

Text that expires by itself does not change the token either: retention empties old event payloads, and a decided or expired candidate loses its text. An open window may show such text until its next refetch. This is housekeeping, not an owner's decision to hide something; if that should change, retention has to leave a record the token can count.

Redaction plans still find only what they find ([ADR-0033](0033-owner-redaction-of-immutable-history.md)). The gates RC-1 to RC-4 are not met by this ADR.

## Alternatives

| Alternative | Why not |
|---|---|
| Event stream (SSE, WebSocket) | The hand-written HTTP server has no streaming, each window would hold a connection, and a lost stream still needs a maximum age. Can be added later on top of the same rules |
| The commit number as signal | Changes with every edit and does not change with a grant or a replaced vault. It is withheld from restricted readers ([ADR-0056](0056-hidden-activity-numbers-and-quoted-text.md)) |
| A token in a header of every answer | Says nothing while the window is idle, which is the case that matters. It would also reach agents |
| A shorter `staleTime` | Refetches all content and still removes nothing |
| Report what was redacted | Tells more than needed. Discarding the workspace is simpler and safe |

## Cost and risk

One small read every 5 s per open window. The count of redactions of a workspace has no index of its own; the implementation measures it and adds one only if the measurement asks for it. A redaction deletes unsaved drafts of that workspace, as today: a draft may quote what was redacted. The window has to say so.

## Verification plan

1. Daemon: the token changes after a redaction, a session purge, a change of the caller's grant and a restore; it stays the same after create, edit, archive, tag, a sharing change, a grant change of somebody else, activity in another workspace and a daemon restart.
2. Daemon: an agent is refused, also with admin rights; a withheld workspace answers `REDACTION_PENDING`.
3. Client, with a controlled clock: a change between baseline and first read; a late answer; a hanging daemon; sleep; a hidden window; an unknown error; `FORBIDDEN` and `NOT_FOUND` from this operation and from another one; a check that takes the full 2 s before the daemon hangs; delayed messages to the webview.
4. End to end with synthetic data: a redaction by the CLI while a client shows the record. The time to removal is measured over repeated runs and reported with its maximum.

## Measured

One Windows 11 computer, debug build, disposable vault, six windows (rendered in jsdom, not in a real webview) at once, on 2026-12-24. The time starts before the confirming CLI command is started and ends when the text has left the document. The moments of the redaction are spread over the check interval.

| Daemon | Redactions | Median | Maximum | Limit |
|---|---|---|---|---|
| answers | 30 | 2.6 s | 4.9 s | 8 s |
| no longer reaches the client from the moment of the redaction (simulated in the test client) | 6 | 8.0 s | 9.8 s | 11 s |

Repeat: `KAIWEN_MEMORY_BIN=<program> pnpm --filter @kaiwen-technologies/api-client exec vitest run test/freshness.daemon.test.mjs`. CI has no program in the frontend job, so the test is skipped there. Not measured: a real webview, macOS, Linux, a loaded computer, and a workspace with very many redactions (their count has no index).

After sleep, content whose maximum age has passed leaves the screen within 1 s even if nobody asks for a new check. While the daemon hangs the text is hidden, but stays in the memory of the client until the next answer decides.

## Compatibility and rollback

Additive: contract 1.6.0, no change to existing operations, no migration. A client that needs the operation and does not find it shows no content. Removing it returns the UI to "not allowed to connect"; agents are not affected.
