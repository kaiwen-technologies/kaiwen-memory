# ADR-0067: A restore opens nothing to an agent, and can always be repeated

> **Status:** **Proposed** (2026-12-29). Implemented on the local branch `fix/restore-safety`; not pushed, not merged, and no human has reviewed it. The maintainer chose the fail-closed rule below for the first version; accepting this record is a separate step. Extends [ADR-0053](0053-restore-lineage-and-ledger-anchoring.md) and [ADR-0066](0066-project-as-a-boundary-for-agents.md). Report: [R3](../reports/R3-RESTORE-SAFETY.md).

## Problem

1. **Permissions come back.** A restore made old tokens invalid and ended the consent of conversations. Everything else counted again as it was in the backup: workspace and branch grants, project scopes, destinations, levels of providers, labels, default labels, and principals that had been revoked. As soon as the owner gave the tool a new token, a permission that had been taken away since the backup was back. Events of agents that waited in the backup were processed without a question.
2. **A killed restore blocks its directory.** Its marker keeps the half-made copy closed, which is right. But a repeat into the same directory was refused until somebody deleted the directory by hand.
3. **A tool could not be connected again.** Its principal comes back with the backup and holds its name, so `connect` failed in a restored vault.

## Decision

### Permissions

After a restore no agent has any access. It does not matter what the backup allowed, what the vault in use allows, or what both allow. The owner decides again.

| Fact | After the restore |
|---|---|
| Tokens of all principals | invalid (as before); only the owner gets a new one |
| Consent of conversations | ended (as before) |
| Principal revoked in the vault in use | stays revoked, agent or person |
| Workspace grants of agents | all capabilities off |
| Branch grants of agents | removed |
| Project scope | nothing |
| Destination, level of a provider | `none` |
| Label of a record, default label | `local_only` |
| Text that exists on a branch only | `local_only`, also when it is merged later |
| Checkpoints from before the restore, or from the copy before its adoption | count as `local_only`; their own label cannot be changed |
| Waiting events of agents | `quarantined`, kept with their content; the owner retries or discards them |
| Active sessions of agents | `interrupted` |
| Records, history, checkpoints, sessions, events | kept |
| Access of people | kept, but never more than in the vault in use |
| Administrators | only one of the vault in use **now** goes on with the copy and gets the new token (`owner` if there is a choice). Every other administrator of the backup who is not one now is revoked |
| No administrator in use | the restore is refused, nothing is made |

The closing rows are **new** rows of the append-only ledger `sharing_policy`. The earlier decisions stay readable as history and give nothing. Everything is written in the one transaction that rewrites the copy, before it can be opened.

**Who goes on with the copy.** The backup gives nobody this right. If every administrator of the backup was revoked since, the restore does not bring one back: it takes over the administrator of the vault in use, with the same identity and grants and a new token. If the vault in use has none either, the owner first recovers **that** vault with the explicit offline command `token reset-owner`. The restore names the administrator in its text output; the JSON output is unchanged and does not. If somebody else in the backup has the same name, the restore is refused and says what to do.

The vault in use may itself go back to an older backup than the one that is restored now. Whom it never knew, person or agent, is revoked: nobody can tell whether they were revoked meanwhile. This is final: they need a new principal under another name.

The right to run a restore rests on access to the files of the vault in use, as `token reset-owner` does (ADR-0022). No password or second secret proves more than that.

At the adoption the holder of the token that the restore gave out has to be an administrator of the vault in use still. If the token file is gone or changed, no administrator of the copy may have been revoked. Otherwise the adoption is refused before anything is written, and the restore is repeated. An administrator who was made in the copy only is revoked, and people get no more than the vault in use gives them.

**Adoption closes again.** `lineage adopt` makes the copy the vault in use. Between the restore and the adoption the owner may have revoked something in the other vault, or opened something in the copy. The same rules run again in the transaction of the adoption. So tools are connected **after** the adoption.

`connect` gives a tool whose name is taken a new principal with a name of its own. It never revives the earlier one.

### Failure and repetition

| Rule | How |
|---|---|
| The vault in use is only read | as before; its ledger may be brought up to its own redactions |
| A half-made copy is never a vault | the marker is the first file and goes last |
| Running or interrupted? | the marker is locked by the restore. The operating system ends the lock with the process |
| A repeat into the same directory works | it takes the lock, checks that every entry is one that a restore makes, deletes the leftovers and starts again |
| Nothing foreign is deleted | one unknown file or link refuses the repeat and changes nothing |
| The vault in use, the backup and a ledger that was given are never a target | checked before anything else, even if a marker lies there |
| A marker of an earlier version | is not taken over: that version held no lock, so nobody can tell whether it still runs |
| A failed restore leaves no anchor behind, except at the very end | the anchor lies outside the directory, so it is now the last file that is written |

Leftovers are deleted and not kept: they may hold text that was redacted after the backup.

If it is not clear which of two vaults is in use, the existing refusals of ADR-0053 stay (`AUTHORITY_UNRESOLVED`, `AUTHORITY_CONFLICT`). An interrupted adoption is repeated with the same command.

## What it does not need

No migration (schema 20), no change of the contract (1.7.0), no dependency and no new kind of stored fact. For checkpoints the times of the existing records of the restore, the adoption and the first selection are compared; those times are never before the newest checkpoint that is there.

## Alternatives

| Option | Why not |
|---|---|
| Intersection of backup and vault in use (recommended by the earlier plan) | needs a rule for each fact; a mistake in one rule opens something. The maintainer chose to close everything |
| Disable all agents | cannot be undone; an owner could never use the principal again |
| Delete the old rows of the ledger | it is append-only, and the history would be lost |
| Move leftovers aside | keeps redacted text on the disk |

## Consequences

- The owner connects every tool again and shares records again. That is the price of the simple rule.
- A vault that was restored by an earlier version has a lineage record of that restore. Its checkpoints from before it count as `local_only` from now on. Its other permissions stay as they are.
- A tool that runs on this computer (destination `local`) reads `local_only` records of the projects it is given. That is the rule of ADR-0025, not new.

## Limits

- A copy of the directory, or a disk image, is no restore. It brings everything back.
- The replaced vault can still be started by hand, with its own tokens and permissions. Nothing restored is in it. Whoever keeps it should keep it closed.
- An earlier program version that restores a backup does not follow these rules. An adoption with this version closes the copy.
- A restore that is killed after the anchor was written, or that cannot delete its marker then, leaves one unused anchor file. It matters only if the authority reference is lost as well; `lineage select` then refuses instead of guessing.
- If the owner opens the **earlier** principal of an agent again instead of connecting the tool anew, it is the author of what it wrote: it reads its own checkpoints and the branches it made, within the projects it is given. `connect` makes a new principal.
- If the owner shares a record of `main` again and also opens a branch, the text of that record on the branch follows its earlier label there.
- A record that exists on a branch only cannot be shared again before it is merged.
- If the clock was far ahead when a checkpoint was made, later checkpoints count as `local_only` until that time. Nothing is opened, but a handoff to another tool does not work until then.
- `lineage select` (the repair after the authority reference was lost) has no second vault to compare with. It takes over no revocation made after the restore.
- What an agent has read before cannot be taken back.

## Verification

Tests on made-up data: every fact of the table, eight points of failure, a killed process at each of the eight points, file locks, a running second restore, foreign files, damaged backups, writes and a revocation during the restore, and three interruptions of the adoption. Numbers in the report.
