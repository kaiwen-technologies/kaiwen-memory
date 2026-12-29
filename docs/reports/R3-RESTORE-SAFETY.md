# R3: restore safety

> **Date:** 2026-12-29 · **Branch:** `fix/restore-safety` (local, not pushed), on R2 `4b1b614dd699dab3b413544c334d3fd97a67486d` · **Decision record:** [ADR-0067](../adr/0067-a-restore-opens-nothing-to-an-agent.md), Proposed · **Data:** made up, in temporary directories. No real vault was opened. No person has reviewed this.

## Result

1. A restored vault is closed to every agent. Nothing that was revoked comes back with a backup.
2. A restore that fails or is killed leaves the vault in use as it was, and can be repeated in the same directory.

No migration, no change of the contract, no new dependency.

## The fault, measured before the change

The first six tests of `crates/memory-storage/tests/restore_safety.rs` ran against the unchanged code. All six failed:

| Test | What happened |
|---|---|
| closes every way of an agent | with a new token alone the agent could search the restored vault |
| the project given back | a record shared before the restore was readable at once |
| a merge after the restore | the merged text was readable for the agent |
| what waited in the backup | the waiting event was processed: one new record |
| a revoked principal | the owner could give the revoked principal a new token |
| a revocation before the adoption | did not count |

By reading and by the existing test: a repeat into the directory of a killed restore was refused until it was deleted by hand. `connect` failed in a restored vault, because the name of the tool was taken (`crates/memory-cli/tests/m4_e2e.rs`, failed before the change).

## The two restore mechanisms

### `main`

`restore` makes a **new** directory from a verified backup and only reads the vault in use. `lineage adopt` then makes the copy the vault in use, with a compare-and-swap of the authority reference as the last step. No file of a used vault is ever replaced. This is what R3 changes.

### The 26 local commits (`67bfcc1`), read only

The engine is the same. New is the **Desktop** part (`apps/desktop/src-tauri/src/service.rs`): backup of today, stop the service, `restore` beside the vault, `lineage adopt`, a note `vault.swapping`, two renames, new credential. Nothing of it was moved to R3. What was found by reading:

| No. | Finding | Condition for the transfer |
|---|---|---|
| E1 | The note is written **after** the adoption. A stop between them leaves the old directory in its place although only the copy is the vault in use. Every later restore is then refused (`LINEAGE_NOT_AUTHORITATIVE`) | write the plan of the swap before the adoption, and finish it at the next start |
| E2 | If the renames fail 20 times, the copy is **deleted**, after it was adopted. Then no vault in use exists any more. Test: `limitation_a_copy_deleted_after_its_adoption_…` | after the adoption only go forward: never delete the copy, repeat the renames |
| E3 | The old settings file is copied into the new vault | no permission may ever live in it |
| E4 | The window gets grants with the right to decide about suggestions by itself after the restore | it is a person's account of the owner; the confirmation of the restore has to say so |

E1 and E2 are faults of code that is not on `main`. They must be fixed before that code is transferred.

### Notes (not on `main`)

A future transfer of the notes has to add these in the same change:

1. `notes.ai_access` and `note_folders.ai_access`: closed for every note and folder in the transaction of the restore **and** of the adoption (`restore_access::close`). A value left empty inherits from the folder, so an explicit "no" at the top is not enough if a folder below says "yes".
2. A test like the ones here, with a note that was opened before the backup and closed after it.
3. Notes that were deleted for good come back with an older backup, because the redaction ledger does not know them. This needs a decision, or a clear sentence before the restore.
4. Standing consents of an agent (ADR-0064) are ended by the same call as other consents. A test has to show it.
5. Waiting events keep their consent generation. The owner's retry must not count as that consent.

## Permissions before and after

| Fact | Before R3 | After R3 |
|---|---|---|
| Token | invalid | invalid |
| Consent of a conversation | ended | ended |
| Revoked principal | enabled again | stays revoked |
| Workspace and branch grant of an agent | as in the backup | none |
| Project scope, destination, level of a provider | as in the backup | none |
| Label, default label, label of branch text | as in the backup | `local_only` |
| Checkpoint for other tools | as in the backup | counts as `local_only` |
| Waiting event of an agent | processed | held for the owner |
| Active session of an agent | active | interrupted |
| Grant of a person | as in the backup | never more than in the vault in use |
| Data, history, owner | kept | kept |

## Life cycle of a restore

| Step | If it fails or the process is killed here |
|---|---|
| Manifest and place are checked | nothing exists |
| Directory reserved, marker locked | nothing but the marker |
| Backup, vault in use, ledger, lineage verified | nothing but the marker |
| Database copied | the copy still holds every old permission; only the marker keeps it closed |
| Permissions closed, redactions applied, new lineage (one transaction) | as above |
| Ledger, settings, owner token | closed copy, still with the marker |
| Anchor, outside the directory | one unused anchor file may stay |
| Marker removed | the restore is complete |
| Adoption | the reference moves last; a repeat completes it |

At each of the eight points a test lets the restore fail, and another test ends the process with `abort`. Each time the vault in use works for its owner and its agent, the leftover cannot be opened, and the repeat succeeds. The killed restore is killed a second time during the repeat.

The daemon of the vault in use may run during a restore. An agent that is connected there keeps working there. The copy has another token and another lineage.

## Scenarios

| Asked for | Test |
|---|---|
| normal restore | `a_restore_closes_every_way_…`, `backup_and_restore_through_the_cli_…` |
| file lock | `a_file_lock_only_delays_a_restore` (Windows) |
| target that cannot be written, damaged backup | `a_target_that_cannot_be_written_and_a_damaged_backup_…` |
| fault while preparing or writing | `a_restore_that_fails_at_any_step_…` |
| process killed, restart, repeat | `a_killed_restore_is_repeated_in_its_own_directory` |
| second restore at the same time | `a_running_restore_is_never_taken_over` |
| foreign files, vault or backup as the target | `a_repeat_deletes_only_what_a_restore_makes`, `neither_the_vault_in_use_nor_the_backup_…` |
| old token, scope, sharing, session | `a_restore_closes_every_way_…`, `the_project_given_back_…`, `a_merge_after_the_restore_…` |
| connected agent, write and revocation during the restore | `writes_and_a_revocation_during_the_restore_are_not_lost` |
| revocation before the adoption, interrupted adoption | `a_revocation_between_…`, `an_adoption_that_stops_anywhere_…` |
| owner opens access again | `the_project_given_back_…`, `a_tool_is_connected_again_after_a_restore_…` |
| lineage and anchor | `wp05b_lineage`, `protected_restore`, `anchor_dir_race` (unchanged) |

Cost: a vault with 50,000 shared labels is restored in 1.9 s (debug build, one run on the development machine).

## Independent review by an AI (advisory, once)

A separate agent read the change and ran nothing. It found no way in for an agent through the restore alone. Three findings of medium weight were valid. Each was reproduced on the first version (`dd2a73a`) with a failing test and then fixed:

| Finding | Fix | Test |
|---|---|---|
| A checkpoint that a tool wrote in the copy **before** the adoption stayed shared after it | the time of the adoption counts too, also after an interrupted one | `a_checkpoint_from_before_the_adoption_…` |
| A repeat could delete a foreign file whose name starts like one of ours (`vault.db-….kwbackup`), or the ledger given to it | exact names only; a given ledger inside the target is refused | `a_repeat_deletes_only_…`, `neither_the_vault_…` |
| A revoked administrator `owner` came back, or the restore gave a token that did not work | an administrator whom nobody revoked goes on | `a_revoked_administrator_…` |

Of the seven light findings two were fixed: a file system without locks no longer leaves a marker behind (not tested: no such file system here), and `connect` says when an earlier principal holds the name. The other five are limits and are written in the ADR.

## Existing tests that changed

Two tests expected that the permissions of the backup count after a restore. They now expect the new rule, because the maintainer chose it: `a_restored_vault_answers_from_its_own_ledger` (labels and destinations) and `a_restored_vault_never_writes_an_identity_its_reference_completed` (the agent gets its grant again before the check of its consent). No other existing test was changed.

## Open points

- The limits listed in ADR-0067.
- If the adopted vault is lost completely, the vault it replaced cannot take its place again (ADR-0053). It opens, but no restore against it is possible.
- A power failure was not tested. The files are flushed before the marker goes; the test ends the process, not the machine.
- macOS and Linux were not run for this branch, because it is not pushed.
- Gates that stay as they were: K2, RC-1 to RC-4, G3. No ADR was accepted.
