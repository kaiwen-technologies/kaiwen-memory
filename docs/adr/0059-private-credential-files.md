# ADR-0059: Credential files that are private from their first moment

> **Status:** **Proposed** (2026-12-27), implemented on a local branch. Amends points 5, 6, 8 and 10 of [ADR-0022](0022-migration-protection-credential-files-and-token-lifecycle.md). Needs a maintainer decision because it adds a third `unsafe` module (after `detach.rs` and `segment_map.rs`). Requirements: the credential rules of [SECURITY-AND-PRIVACY](../SECURITY-AND-PRIVACY.md).

## Problem

| Path | What was wrong |
|---|---|
| `principal create --token-out` | On Windows the file kept the rights of its directory, for good. If writing failed, a live principal was left that nobody could use |
| `token rotate`, `token reset-owner`, owner token | On Windows the token was written first and the file restricted afterwards: another account could open it in between |
| `connect`, `integration rotate` | The same, and on Unix with the default rights of the user until the change. An error after the principal was made left a live credential that no command knew |
| `token rotate`, last resort | If the file could not be written, the new token was printed to the terminal, where logs and recordings keep it |
| `token reset-owner` | The old token stopped working before the new one was on the disk |

Checking first whether the directory can be written does not help: the real write can still fail after the token was issued.

## Decision

One type, `memory_storage::secret::SecretFile`, writes every credential.

1. **Private at birth.** Windows: `CreateFileW(CREATE_NEW)` with an access list for the user of the process only and without sharing. Unix: `O_CREAT | O_EXCL`, mode 0600.
2. **Checked while empty, on the handle.** A file system that ignores rights is refused.
3. **The file comes first, the credential second.** The commands reserve the file, then ask the daemon, then write through the same handle. A destination that cannot be used stops everything while nothing has happened.
4. **No link at the destination is followed, nothing is overwritten.** Links in the directories above it are followed, as in every command. A replacement is a sibling with a name of its own that takes the place of the old file in one step.
5. **Failure after the credential exists.** A new principal is revoked; if that fails too, the message gives the command. A rotated token cannot be taken back: if only the last step failed, the private copy is kept and named; otherwise the message says how to get another. **A token is never printed** by these paths. `principal create` without `--token-out` still shows it once, as documented.
6. **`reset-owner`** writes the new token to the disk before the database takes it.
7. The first `connect` of a client takes the place of its token exclusively, before a principal is made: of two at the same time one stops. A client that is connected again gets a principal with a name of its own: a revoked one keeps its name, which made every second `connect` fail.

## Alternatives

| Option | Why not |
|---|---|
| Keep `icacls`, but on an empty file held without sharing | no `unsafe`, but the rights come after the file, from `USERNAME` in the environment, and are not checked on the handle |
| `windows-sys` | the same `unsafe`, plus a direct dependency |
| Write into a private directory and move the file | on Windows a moved file keeps its rights, but the destination may be on another disk |

`icacls` stays for directories and for `doctor`.

## Limits

- Another process of the same user can read the file, as before.
- An account that may write to the **directory** can remove or replace the finished file. It cannot read it.
- macOS: access lists that a directory hands down (`chmod +a`) are not looked at, only the mode.
- After a crash an empty reserved file, or a private `.new` file next to the destination, can be left. It is never read. The first has to be removed by hand before the same name can be used.
- If the program ends between the rotation in the daemon and the write, the new token is lost. An administrator rotates again; the owner uses `token reset-owner`.
- An answer of the daemon that is lost on the way can leave a principal whose token nobody has.

## Verification

Unit tests in `secret.rs`: an open directory, rights that cannot be set, a partial write, existing files, eight creators and six replacements at the same time, symbolic links, a junction, devices, a long path. `crates/memory-cli/tests/token_files.rs`: the real program and daemon, every path above. **Not covered:** a second real account on Windows (the access list is checked instead), and a file system without rights.
