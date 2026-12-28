# R2: project isolation for agents

> **Status:** 2026-12-28, **work not finished** (see Open). Local branch `fix/project-isolation`, base `aba4415b`; not pushed, not merged, no human review. Design: [ADR-0066](../adr/0066-project-as-a-boundary-for-agents.md), Proposed.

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

One check switched off at a time, 25 planned. **13 ran: 10 caught, 3 survived.** Number 13 did not match the changed source and stopped the script; 12 have not run on this version.

| Survived | To do |
|---|---|
| `eligibility.rs` ignores the scope | find out whether a second check covers it or a test is missing |
| `read.rs` lists general records without permission | the gate after the query probably hides it; confirm |
| `CompileSpec::may_deliver` ignores the scope | find out whether a second check covers it or a test is missing |

## Open

1. The three survivors and the 12 mutations that have not run.
2. Both SDK suites and the Python packaging test against a daemon of the final commit.
3. The full regression on the final commit.
4. Restore brings back permissions that were taken away: [R3 plan](../R3-RESTORE-PERMISSIONS-PLAN.md), not started.
