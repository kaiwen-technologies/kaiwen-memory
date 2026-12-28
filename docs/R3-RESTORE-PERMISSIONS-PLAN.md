# R3 plan: a restore must not bring back permissions

> **Status:** plan of 2026-12-28, **replaced on 2026-12-29**. The maintainer chose option B (close everything) and not the recommended option A. What was built: [ADR-0067](adr/0067-a-restore-opens-nothing-to-an-agent.md), [report](reports/R3-RESTORE-SAFETY.md). The text below is unchanged and shows the state before.

## Problem

The owner takes something away from an agent, and later restores a backup from before that. The restored vault holds the old decision. Read in `vault::restore_reserved`:

| Fact | After a restore today |
|---|---|
| Tokens of all principals | invalid; only the owner gets a new one |
| Consent of conversations | revoked |
| Redactions | applied again from the ledger of the live vault |
| Completed operation identities | retired |
| **Label of a record** | as in the backup: a narrowed record is open again |
| **Project scope, destination, level of a provider, default label** | as in the backup |
| **Workspace grants and branch grants** | as in the backup |
| **Revoked principals** | as in the backup: enabled again, without a valid token |

Invalid tokens delay the damage but do not prevent it. As soon as the owner connects a tool again (`rotate`), the old permissions count, and nothing says so.

## Goal

After a protected restore no agent may do more than **both** the backup and the live vault allowed at the moment of the restore. What the owner loses by that is shown, and the owner can give it back by an explicit decision. Records are not deleted or relabelled in the backup file.

## Options

| Option | For | Against |
|---|---|---|
| **A. Intersection with the live vault** | the restore already requires the live vault and reads it in one snapshot; exact; no new file | needs a rule for every kind of fact |
| B. Close everything: no scope, no binding, all labels `local_only` | very simple, and safe without a comparison | the owner labels and connects everything again; people will avoid it or open everything |
| C. A ledger of permissions outside the database, like the purge ledger | also covers a restore without the live vault | new format, anchoring and migration; a restore without the live vault is refused today anyway |
| D. Warn only | no change of behaviour | the hole stays |

**Recommendation: A, with B for every fact that cannot be compared.** C can follow if a restore without the live vault is ever allowed.

## Rule for each fact (option A)

| Fact | Restored value |
|---|---|
| Principal | revoked if it is revoked **or unknown** in the live vault |
| Workspace grant, branch grant | logical AND of the capabilities; missing in the live vault: none |
| Project scope | intersection. `*` with a list gives the list. No scope in the live vault: none |
| Destination | kept only if it is the same in both; otherwise `none` |
| Level of a provider | the stricter one; unknown in the live vault: removed or the strictest level |
| Label of a record | the narrower one. Record unknown in the live vault: `local_only` |
| Default label | the narrower one |
| Consent, tokens | as today: revoked, invalid |

The rules for people have to be decided separately: the owner must never be locked out.

The result is written as **new** rows of the append-only ledger `sharing_policy`, in the transaction of the restore. The history stays readable, and the revision grows. `changed_by` is the owner who restores.

## Work

1. ADR with the rules above, and the decision about people.
2. Tests that show the fault for each row of the table, before any change.
3. Read the permissions of the live vault in the snapshot that `snapshot()` already takes; apply the intersection before the database becomes openable, so that an interruption leaves no vault.
4. A summary for the owner: how many records were narrowed, which agents lost what. Identifiers only to the owner.
5. The same for `lineage select` and `adopt`, where a restored copy becomes the vault in use: permissions may have been taken away between the restore and the adoption.
6. Fault injection between the steps, a restore of a restore, old backups without scopes, and 10,000 labels for the cost.

## Limits that stay

- A copy of the vault directory or a whole-disk snapshot is no protected restore; it cannot be detected locally ([ADR-0053](adr/0053-restore-lineage-and-ledger-anchoring.md)).
- Changes in the live vault after the snapshot are not included. Point 5 covers the adoption, not a copy that somebody uses beside it.
- What an agent has read before cannot be taken back.

## Decisions for the maintainer

1. Option A as the default for every protected restore, or only with a switch? Recommended: always.
2. Is a label narrowed silently with a summary, or does the restore stop and ask? Recommended: narrow and show.
3. Does it change the contract? `sharing show` and the output of the restore are enough for a start; no migration is expected.
