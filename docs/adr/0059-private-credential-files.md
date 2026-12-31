# ADR-0059: Credential files that are private from their first moment

> **Status:** **Proposed** (2026-12-27; macOS access lists and interrupted rotations added 2026-12-31), not merged. No person has reviewed it ([brief](../ADR-0059-SECURITY-REVIEW.md)). Amends points 5, 6, 8 and 10 of [ADR-0022](0022-migration-protection-credential-files-and-token-lifecycle.md). Needs a maintainer decision because it adds two `unsafe` modules, `secret.rs` for Windows and `mac_acl.rs` for macOS (after `detach.rs` and `segment_map.rs`). Requirements: the credential rules of [SECURITY-AND-PRIVACY](../SECURITY-AND-PRIVACY.md).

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
2. **Checked while empty, on the handle.** A file system that ignores rights is refused. macOS: so is a file with an access list that allows anybody anything, because a directory can hand such entries down (`chmod +a`) and mode 0600 does not take them away. Entries that only deny are fine. The list is not changed: the message says how to remove it. `init` and `restore` check the directory for credentials before they make a database, and `doctor` reports a list on existing files.
3. **The file comes first, the credential second.** The commands reserve the file, then ask the daemon, then write through the same handle. A destination that cannot be used stops everything while nothing has happened.
4. **No link at the destination is followed, nothing is overwritten.** Links in the directories above it are followed, as in every command. A replacement is a sibling with a name of its own that takes the place of the old file in one step.
5. **Failure after the credential exists.** A new principal is revoked; if that fails too, the message gives the command. A rotated token cannot be taken back: if only the last step failed, the private copy is kept and named; otherwise the message says how to get another. **A token is never printed** by these paths. `principal create` without `--token-out` still shows it once, as documented.
6. **`reset-owner`** writes the new token to the disk before the database takes it.
7. The first `connect` of a client takes the place of its token exclusively, before a principal is made: of two at the same time one stops. A client that is connected again gets a principal with a name of its own: a revoked one keeps its name, which made every second `connect` fail.
8. **An answer that is lost or cut off is not success.** The client refuses an answer that is shorter than announced, and nothing without a token is written. The message then says that the rotation may have happened, and what to do.

## An interrupted rotation

The daemon ends the old token and makes the new one in one transaction, and only its answer holds the new one. The file follows. Between the two is a window that this decision makes visible, not one that it closes. **A token can be lost in it, never leaked, and no data is touched.**

| Interrupted | Old token | New token | What the user sees |
|---|---|---|---|
| before the daemon has the request | works | none | an error; nothing changed. After a crash an empty `.new` file can be left |
| after the daemon, before the file is written | dead | **lost** | an error that says so; after a crash or a power loss the next command says `UNAUTHENTICATED` and names the way back |
| after the file is written, before it takes its place | dead | in the private `NAME.….new` next to the old file | an error that names the file; after a crash nobody names it |
| after that | dead | in its place | nothing, or an error although all is done |

| Whose token | Way back |
|---|---|
| an AI tool | `integration rotate CLIENT` again; it uses the token of the owner |
| another person or administrator | an administrator runs `token rotate --principal ID --token-out FILE` |
| the owner | another administrator as above, or `stop` and `token reset-owner`. `stop` needs a token too: if it is refused, it names the process to end |

`reset-owner` cannot lose a token this way: the new one is on the disk before the database takes it. After a crash in between, run it again.

Closing the window needs a rotation in two steps, where the old token works until the new one was used once. That changes the API and the schema, so it is a proposal, not part of this decision.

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
- macOS: only credentials are checked for access lists. The database, backups and the anchor are not: a vault in a directory that hands down an entry for others can be read by them although its token cannot. `doctor` does not report that. Volumes that ignore owners were not tested.
- After a crash an empty reserved file, or a private `.new` file next to the destination, can be left. The program never reads it. The first has to be removed by hand before the same name can be used.
- An interrupted rotation can lose the new token, see above.
- An answer of the daemon that is lost on the way can leave a principal whose token nobody has. It has no grants yet (one made with `--admin` is an administrator), and the message says that it may exist.

## Verification

Unit tests in `secret.rs`: an open directory, rights that cannot be set, a partial write, existing files, eight creators and six replacements at the same time, symbolic links, a junction, devices, a long path, an answer without a token; on macOS lists handed down by the directory. `crates/memory-cli/tests/token_files.rs`: the real program and daemon, every path above, with the answer of the daemon lost, cut off, and the program killed while it waits for it. **Not covered:** a second real account on Windows (the access list is checked instead), and a file system without rights.
