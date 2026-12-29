# Contract versions: `main`, R2 and the local work

> **Status:** plan, 2026-12-28. Nothing here is done yet except that R2 uses 1.7.0. The local commits are not changed, renumbered or rebased.

## The collision

`main` has contract 1.6.0 and schema 20. Two lines of work start from there and both call their next contract 1.7.0.

| Line | Commit | Contract | Schema | What it adds |
|---|---|---|---|---|
| **R2** (`fix/project-isolation`) | this branch | **1.7.0** | 20, unchanged | `projects` in `PUT …/sharing/bindings`, `project_scopes` in `GET …/sharing` |
| Local, Package D | `e32e5ea` | 1.7.0 | 20 | `contract_version` in the answer of `health` |
| Local, notes | `c481f93` | 1.8.0 | 21 | nine operations for notes and folders |
| Local, notes for AI tools and trash | `e379a9d` | 1.9.0 | 22 | two operations, note access and trash fields |
| Local, consent for events | `68c1b24` | 1.10.0 | 23 | optional headers of `submit_events`, consent checked by the service |

R2 needs no migration, so the numbers 21 to 23 stay free for the local work.

## Rule

A contract number belongs to the document that reaches `main` first. All changes above are additive, so each is a minor version. A number that exists only on this computer was never published and may change when the work is transferred. The commits themselves stay as they are: the number changes in a **new** commit of the transfer branch.

## Order, if R2 is transferred first

| Transfer | New contract | Schema |
|---|---|---|
| R2 | 1.7.0 | 20 |
| Package D (`health`) | 1.8.0 | 20 |
| Notes | 1.9.0 | 21 |
| Notes for AI tools, trash | 1.10.0 | 22 |
| Consent for events | 1.11.0 | 23 |

If Package D goes first, it keeps 1.7.0 and R2 becomes 1.8.0. The other rows do not change.

## What to change at each transfer

1. The version in `crates/memory-protocol/src/openapi.rs` (two places), then generate `contracts/`, both SDKs and their catalogues. Never resolve a conflict in a generated file by hand.
2. Texts that name a version. The field `contract_version` says "always sent since contract 1.7.0" in the protocol, both SDKs and their READMEs; after R2 it has to say 1.8.0.
3. The window requires a contract: `apps/desktop/src-tauri/src/daemon.rs` has `CONTRACT = (1, 10)`, and its tests use 1.10.0. After the shift this is `(1, 11)`. **With the old value it would accept a daemon without the consent check for events.**
4. ADR-0062 and ADR-0063, `CHANGELOG.md` and `CURRENT-STATE.md` name the local numbers.

A local build that says 1.7.0 to 1.10.0 must not be compared by number with a build of `main`. Such builds have opened marked test vaults and trial vaults only.

## Conflicts that are more than numbers

`git merge-tree` of this branch with the local head `67bfcc1` reports conflicts in 11 files; with Package C (`49aa31a`) in two: `crates/memory-cli/src/agent.rs` and the list of ADRs. Six of the 11 are generated or lists. These need thought:

| File | Both sides change |
|---|---|
| `memory-core/src/inbox.rs`, `memory-storage/src/inbox.rs` | R2 checks the project of an event in the transaction, the local work checks its consent there. **Both checks have to stay** |
| `memory-core/src/service.rs` | the scope of lists and writes beside the notes |
| `memory-cli/src/agent.rs` | `--project`, `--all-projects`, `--extend-scope` beside the private credential files of Package C and the consent of the local work |

A merge without a conflict is not enough either. The window connects AI tools by itself in the local work: it has to send a scope, or every tool it connects stays closed. Notes have no project and their own consent (`ai_access`); whether a limited agent may read them is a decision for that transfer. After each step the tests of R2 run again.
