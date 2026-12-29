# R2: project isolation for agents

> **Status:** 2026-12-29, implementation complete, maintainer review pending. Local branch `fix/project-isolation`, base `aba4415b`; not pushed, not merged, no human review. Design: [ADR-0066](../adr/0066-project-as-a-boundary-for-agents.md), Proposed.

## Results at `7946598`

| Check | Result |
|---|---|
| `cargo test --workspace --no-fail-fast --offline --locked` (Windows) | 1051 passed, 0 failed, 16 ignored |
| `cargo clippy --workspace --all-targets -- -D warnings`, `cargo fmt` | clean, before the commit |
| 25 read and 11 write probes over HTTP | no text or identifier of the other project; before: 22 of 25 reads, the context and 7 of 11 writes were open |
| TypeScript SDK `pnpm run check` | 487 passed, with a daemon built **before** `643e69e` |
| Python SDK, without the packaging test | 920 passed, with the same older daemon |

Earlier runs had two failures under parallel load, a timing test in `m5c_engine.rs` and a writer timeout in `m5e_segments.rs`. Both passed in the run above.

## Cost

Release build, 8,000 records, median, one computer that was also doing other work. Search, dense search, context and creation showed no clear difference. A list of 50 for an agent with half of the records took about 6 ms instead of 3.4 ms. An agent with 3 records among 14,000 needed 400 ms, and 20 ms after the scope became part of the query.

## Independent AI review

Advisory, no human review; by reading only, at `0ad52f7`. It found no way to read or change a record of another project, and eight smaller points. Fixed with `7946598`: checkpoints without a project, tags, project creation, names of hidden projects in the inner searches, checks for activity without a project, an unknown project in `connect`. Two low points stay and are listed in the ADR.

## Controlled mutations

One check switched off at a time in a copy of the tree, 25 in all; the tests of the scope and of the eligibility metadata ran against each. **All 25 are caught.** Five were not at first:

| Not noticed at first | Reason | Now |
|---|---|---|
| in-memory eligibility metadata ignores the scope | used only from 1,000 records; the test vaults were smaller | compared with SQLite for six scopes over random histories |
| list query returns general records | the gate after it hides them | the query is tested alone |
| the compiler ignores the scope | its input is filtered before | tested with an input that holds too much |
| decision of a merge conflict ignores the scope in the transaction | the service refuses earlier | the command is submitted directly |
| own session of a project that was taken away | refused later, with another error | the answer must be "not found" |

A sixth, agents bound `local`, was found missing in the first round and got its test with `7946598`. No mutation showed a hole in the product; they showed missing tests.

The reviewer also suspected that a merge plan may lack the project of a record. That hides a conflict from a limited agent and gives nothing: a record without a known project counts as hidden, and no operation moves a record to another project.

## Open

1. Restore brings back permissions that were taken away: [R3 plan](../R3-RESTORE-PERMISSIONS-PLAN.md), not started.
2. Two folders of one tool share one credential, so they are no boundary to each other.
3. Not run: Linux, macOS, CI. No human security review.

The source is that of `7946598`; later commits hold tests and documents only. The runs of the last commit are in the hand-over of the package.
