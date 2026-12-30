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
| Administrator who gets the new token | the one named `owner` in the backup, revoked or not | an administrator of the vault in use now |
| Data and history | kept | kept |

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
| A revoked administrator `owner` came back, or the restore gave a token that did not work | only an administrator of the vault in use goes on (see the next section) | `only_an_administrator_…` |

Of the seven light findings two were fixed: a file system without locks no longer leaves a marker behind (not tested: no such file system here), and `connect` says when an earlier principal holds the name. The other five are limits and are written in the ADR.

## Administrators after a restore (2026-12-29)

The first version enabled a revoked administrator again if the backup had no other. The maintainer did not accept that. What it was:

| Question | Answer from the code of `f854dad` (`restore_access::administrator`) |
|---|---|
| Which principal | a person with administration (`kind = 'user'`, `is_admin = 1`), by preference the one named `owner`. Never an agent: the schema forbids an agent with administration |
| What it got back | everything an administrator may do, in every workspace |
| Old token or session | stayed dead; it got a new token, written to `credentials/owner.token` of the copy |
| Proof that it is the owner | none, beyond access to the files |
| Could a revoked or hostile one use it | not from outside: it needs the files. But the identity the owner had revoked was an administrator again |
| Is there an owner recovery | yes: `token reset-owner`, explicit, offline, with the exclusive lock |

Now the right comes from the vault in use only. Tests, all on made-up data. Six of the eight failed on `f854dad`:

| Test | On `f854dad` |
|---|---|
| `a_backup_with_revoked_administrators_only_goes_to_the_one_in_use` | failed: the revoked owner came back |
| `without_an_administrator_in_use_a_restore_is_refused` | failed: the restore went through |
| `a_copy_of_a_revoked_administrator_is_not_adopted` | failed: it was adopted |
| `an_administrator_made_in_the_copy_ends_with_the_adoption` | failed: it stayed |
| `an_interrupted_recovery_brings_no_revoked_administrator_back` (fails and is killed at each of eight steps) | failed |
| `an_expired_token_of_the_owner_does_not_lock_the_restored_vault` | failed: the new token was dead |
| `a_revoked_person_stays_revoked_through_restore_and_adoption` (person, administrator, agent, tokens, sessions) | passed |
| `only_an_administrator_of_the_vault_in_use_goes_on_with_the_copy` | passed |

A separate agent then checked this fix alone (advisory, read only). It found no way back for an old token and no administrator from the backup. Three gaps at the edge were reproduced and closed: an adoption with a changed token file (`without_the_token_file_…`), and principals or a name that the vault in use never knew because it goes back to an older backup itself (`principals_the_vault_in_use_never_knew_…`). The fourth remark was a sentence of the ADR.

`token reset-owner` is unchanged. It enables the principal `owner` of the vault it is run on, also a revoked one. It is an explicit command of whoever has the files, not a part of a restore.

## The five light findings that stay

| No. | Where | When | Effect | Data loss or more rights | Blocks a first version |
|---|---|---|---|---|---|
| L1 | `anchor.rs` `create_identity`, `inbox.rs` `checkpoint_privacy!` | a checkpoint was made while the clock was far ahead | later checkpoints count as `local_only` until that time; a handoff to another tool fails | no; closes too much | no |
| L2 | `overlay.rs` `Overlay::label` | the owner shares a record of `main` again **and** opens a branch to an agent | the text of that record on the branch follows its earlier label there | no loss. The agent may read a second wording of a record it was given, on a branch it was given. Two decisions of the owner are needed | no: no operation of the API or CLI reaches branches. **To be settled before branches are exposed** |
| L3 | `service_m3.rs` `set_sharing` | a record exists on a branch only | it cannot be shared again before a merge | no; closes too much | no, same reason |
| L4 | `service_m3.rs` `may_see`, `branch_access.rs` `visible` | the owner opens the **earlier** principal again, with grant, destination and project | it reads its own checkpoints and the branches it made | no loss. Only its own text, only in projects it was given. A revoked principal cannot be opened again | no: `connect` always makes a new principal |
| L5 | `vault.rs` `restore_reserved`, `Reservation::release` | killed or stuck between the anchor and the marker | one unused anchor file. If the authority reference is lost too, `lineage select` refuses instead of guessing | no | no |

The weight was judged again with the question whether rights come back. L2 and L4 are the only ones that touch reading. Neither opens anything without a new decision of the owner, so they stay light.

## Old vaults, plain copies and older programs

| Case | What stops it | What does not |
|---|---|---|
| **Older program**, before schema 20 | refuses the vault: "newer than this build supports" (`migrate.rs`) | |
| **Older program** with schema 20 (`main` before R2) | the closed grants, destinations and labels hold there too, because they are ordinary rows | it does not know project scopes: a tool that was connected again sees every project. It reads the stored label of a checkpoint and not the cut-off. A restore with it follows the old rules |
| **The replaced vault** | it cannot be the base of a restore or an adoption (`LINEAGE_NOT_AUTHORITATIVE`); `lineage status` says that it is not in use | it opens. Its own tokens and permissions work on its own data. Nothing new gets into it. Test: `limitation_a_replaced_vault_and_a_plain_copy_…` |
| **Plain copy or disk image of the directory** | if the ledger moved since (a redaction, an adoption), the anchor outside the directory shows it and the start is refused (`LEDGER_ROLLED_BACK`) | a revocation is not in the ledger. A copy from before a revocation opens with the revoked permission. Same test |
| **Whole disk or user profile set back** | nothing on this computer can tell | outside the security model of ADR-0053; its test `limitation_a_joint_rollback_…` shows it. **Not solved** |

What a first version has to tell its users:

1. Go back with `restore` and never by copying the folder.
2. After the adoption keep the replaced folder closed, or delete it yourself when you no longer need it. It may hold text that was redacted later.
3. After a folder or disk was set back: check the connected tools and revoke them again.
4. Do not open a vault with an older program after the update.

A small addition with existing means is possible later: the service could refuse agents while `lineage status` says that the vault is not in use. It is not built, because it changes what the start does.

## Existing tests that changed

Two older tests expected that the permissions of the backup count after a restore. They now expect the new rule, because the maintainer chose it: `a_restored_vault_answers_from_its_own_ledger` (labels and destinations) and `a_restored_vault_never_writes_an_identity_its_reference_completed` (the agent gets its grant again before the check of its consent). No other existing test was changed.

## Open points

- The limits listed in ADR-0067.
- If the adopted vault is lost completely, the vault it replaced cannot take its place again (ADR-0053). It opens, but no restore against it is possible.
- A power failure was not tested. The files are flushed before the marker goes; the test ends the process, not the machine.
- macOS and Linux were not run for this branch, because it is not pushed.
- Gates that stay as they were: K2, RC-1 to RC-4, G3. No ADR was accepted.
