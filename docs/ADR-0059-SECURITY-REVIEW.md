# Credential files: brief for the independent security review

> **Status:** prepared (2026-12-31), **no review by a person has taken place**. For one human reviewer who did not write this code and knows Win32 security descriptors; macOS access lists are a plus. Reviews by AI models were advisory and do not count. It covers the credential part of gate **K2**; the desktop part has [its own brief](WP-06K-SECURITY-REVIEW.md). [ADR-0059](adr/0059-private-credential-files.md) stays Proposed until the result below is filled in and the maintainer decides.

## What is asked

1. Is every `unsafe` block in the two modules below sound?
2. Does the design keep its promise: **no other account can read a credential, at any moment, and no failure hides that a credential was lost?**

Three to four hours should do.

## The code

| File | `unsafe` for | Platform |
|---|---|---|
| `crates/memory-storage/src/secret.rs`, `mod sys` (Windows) | create a file with an access list, read the list back, delete through the handle | Windows |
| `crates/memory-storage/src/mac_acl.rs` | read the access list of an open file | macOS |

Callers without `unsafe`: `Ctx::issue`, `cmd_token`, `cmd_principal` (`crates/memory-cli/src`), `connect` and `integration rotate` (`agent.rs`), `reset_owner_token`, `init_vault` and the restore (`crates/memory-storage/src/vault.rs`).

## What each call relies on

| Call | Must hold | Where to look |
|---|---|---|
| `CreateFileW` | the name ends in NUL and has none inside; attributes and descriptor live across the call; the result is compared with -1, not with null | `name`, `create_private` |
| `File::from_raw_handle` | the handle is new and has no other owner | `create_private` |
| `OpenProcessToken`, `GetTokenInformation` | the token handle is closed once; the buffer (256 bytes, aligned to 8) holds a `TOKEN_USER` with the longest SID (68 bytes); the SID pointer is used only while the buffer lives | `user_sid` |
| `ConvertSidToStringSidW` and both descriptor conversions | results are `LocalAlloc` memory, freed once by `Local`; strings end in NUL | `take_string`, `descriptor`, `dacl_text` |
| `GetSecurityInfo` | the handle has `READ_CONTROL`; the result is an error code, not a BOOL; the descriptor is freed once | `check_private` |
| `SetFileInformationByHandle` | class 4 takes one byte; the handle has `DELETE` | `remove` |
| `acl_get_fd_np` | the descriptor is open; null with `ENOENT` means that there is no list | `refuse_allow` |
| `acl_get_entry`, `acl_get_tag_type` | entries point into the list and are used only while it lives; -1 with `EINVAL` is the end of the list | `refuse_allow` |

## Questions, most important first

| # | Question |
|---|---|
| 1 | Do the declared signatures, constants and the layout of `SecurityAttributes` match the headers, also on ARM64? |
| 2 | Is `D:P(A;;FA;;;SID)` right when the program runs elevated, as a service or while impersonating? The owner of the file may then be another SID with an implicit right to change the list |
| 3 | Is the comparison of two access lists as text a safe check? Can two different lists give the same text? |
| 4 | Alternate data streams (`file:stream`), devices, network shares, reparse points above the destination: can the token end somewhere else? |
| 5 | macOS: is it right that `EINVAL` ends the list, and is every tag except "deny" refused? What about volumes that ignore owners, and network volumes? |
| 6 | Is it enough that an account which opened the empty file on macOS or Linux is refused through the rights **at creation**, since it would keep its handle? |
| 7 | Rotation: is a lost token (never a leaked one) acceptable in the window described in [ADR-0059](adr/0059-private-credential-files.md#an-interrupted-rotation), or is a rotation in two steps needed? |
| 8 | Is it acceptable that an account with rights on the directory can remove or replace the finished file? |

## How to check

1. A fresh clone at the commit under review; synthetic data only. `KAIWEN_MEMORY_DIR` and `KAIWEN_ANCHOR_DIR` point to empty folders.
2. `cargo test -p memory-storage --lib --locked secret::` and `cargo test -p memory-cli --test token_files --locked`.
3. By hand, because no test covers it: a second real account on Windows and macOS that tries to open the file while a token is rotated; a FAT volume; a network share; a full disk.
4. Exploit details go the private way described in [SECURITY](../SECURITY.md#reporting-a-vulnerability). The pull request gets the severity, the place and the outcome of each finding, without them.

## Result (filled in by the reviewer)

| Field | Value |
|---|---|
| Reviewer, and relation to the project | |
| Date and reviewed commit | |
| Questions not covered | |
| Each `unsafe` block: sound, or finding | |
| Findings, by severity, without exploit details | |
| Fixed, or accepted in writing by the maintainer | |
| Conclusion | |
