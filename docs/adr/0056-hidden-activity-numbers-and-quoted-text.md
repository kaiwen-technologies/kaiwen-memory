# ADR-0056: Commit numbers for restricted readers, and quoted text in a redaction

- Status: **Accepted as direction** (2026-12-24): the maintainer, shown the options, the residual risk of part B and the loss of a downgrade, delegated the choice to the recommended options (A2 and B2). Not a production acceptance, and the independent human review below is still owed. **Part B is implemented** (PR #80, merged) and **part A is implemented** (PR #81, merged). The addendum to part A is proposed; its code is on the branch `feat/privacy-plan-closure`. The parts are independent.
- Date: 2026-12-24
- Amends: [ADR-0027](0027-central-disclosure-gate-and-operational-quotas.md) (part A), [ADR-0033](0033-owner-redaction-of-immutable-history.md) (part B)
- Related: gates RC-1 and RC-3 in [UI-AND-UX](../UI-AND-UX.md#real-connectivity-acceptance-gates-rc-1-to-rc-4)
- Basis: the code of `main` at `e2161f2`, read and not executed unless a test is named.

"Restricted reader" below means a reader for whom the disclosure gate is not unrestricted: today an agent principal bound to an external destination. A user principal and an agent bound to `local` are unrestricted, and nothing changes for them except the form of the log cursor.

## Problem

**A. Numbers count what is hidden.** Commits are numbered 1, 2, 3 per workspace. A restricted reader that sees 5 and then 8 knows of two commits it may not see. ADR-0027 records this as a known limit. The number is already withheld in receipts for the head, in checkpoints (`memory_commit_seq`) and in events (`processed_commit_seq`), but not elsewhere:

- `CommitDto.seq` in the log, commit detail and diff, and in **every write response**: two writes by the same agent are enough to measure hidden activity between them;
- `CommitDto.parent_commit_id`, which can name a hidden commit;
- `TagDto.commit_seq` and `BlameDto.commit_seq`;
- the log's `next_cursor`, which is a commit number.

Withholding the output is not enough, because a number is also accepted as **input**. `GET commits/{n}` answers `NotFound` for a hidden commit and returns a visible one, so a reader can try 1, 2, 3 and rebuild the numbering of the commits it sees. `head` has a similar effect: it names the newest commit of the workspace and answers `NotFound` when that one is hidden, which cannot happen in a workspace that has commits and hides none.

Checkpoints have the same problem on a smaller scale. `CheckpointDto.number` counts per session, so a gap shows a withheld checkpoint. The handoff text prints the number as well (`HANDOFF checkpoint <id> #<n>`).

**B. A redaction leaves quotations behind, silently.** Redacting a memory blanks the messages of the commits that touch it. A commit that only *mentions* it (its title or identifier in the message of another change) keeps its text, and the plan does not say so. The same holds for the name and message of a tag. The owner is told the redaction is complete while the title can still be read in the log. This concerns every reader, the user interface included, so it is the more urgent part.

## Part A: options

| | A1. Keep as a known limit | A2. Withhold numbers from restricted readers | A3. A separate numbering per reader |
| --- | --- | --- | --- |
| Hidden activity | countable | not countable through numbers | not countable through numbers |
| Contract | unchanged | `seq` and `commit_seq` become nullable | unchanged in form |
| Cost | none | two generated SDKs, CLI output, UI | numbering depends on labels: it shifts when a label or binding changes, and two readers name one commit differently |
| RC-3 | not met for restricted readers | the known number gaps are closed | same |

**Recommendation: A2.** It extends what receipts, checkpoints and events already do. Commit identifiers are random (128 bits), so they carry no order and can replace the number everywhere.

## Part A: proposed decision

1. **One predicate.** The existing one (`head_disclosed`, an unrestricted visibility) decides for every surface. No second rule.
2. **Output.** For a restricted reader these are `null`: `CommitDto.seq`, `CommitDto.parent_commit_id`, `TagDto.commit_seq`, `BlameDto.commit_seq`, `CheckpointDto.number`. The rule covers write responses and replayed results. The handoff text omits the checkpoint number. The parent is `null` also when it is visible: a value that is sometimes withheld would itself be a signal.
3. **Input.** A purely numeric commit reference from a restricted reader is refused with one constant validation error, decided before any lookup, whether or not the commit exists. This applies to commit detail, diff, revert, revert preview and tag creation. Identifiers and tag names keep working; tag names cannot be numeric, so nothing becomes ambiguous.
4. **`head`** in those operations means the newest commit the reader may see, as branch merge previews already define it. For state queries (graph and history as of `head`) it stays the present state, with no number returned.
5. **Cursor.** The log cursor carries a commit identifier instead of a number, for every reader. An unknown, hidden or numeric cursor gives the same `invalid cursor` error. A client that holds an old cursor starts again.
6. **Internal surfaces follow the same rule before they are exposed.** As-of graph and history queries, historical receipts, bisect and branch reads currently return the number of a commit the reader named itself. They must stop doing so. They also compare `head` case-sensitively while the store does not, so `HEAD` takes the path of a named commit; the comparison must be the same in both places.
7. **Unrestricted readers** keep every number, numeric references included.

### What part A does not hide

- Time: `created_at` is shown, and answers take longer when many hidden commits are skipped.
- Creating a tag whose name is taken by a hidden tag still conflicts.
- An impact token covers the whole dependency closure, so it can change because of a hidden record.
- `required_support_unavailable` and the handoff's "not available" note. They tell an agent that information is incomplete; see the addendum.
- `session_revision` counts state changes of a session (see the implementation status), also of another session whose checkpoint is shared.
- An impact preview says that the traversal limit was reached when hidden dependents alone reach it: without that the reader could not tell why its change is refused.

### Addendum (2026-12-24, proposed): what stays, and one more number

- **`policy_revision` of a receipt is withheld like a commit number.** It counts every change of the sharing policy of the workspace, those of hidden records included. Branch merge previews already withheld it. Contract 1.5.0: required and nullable.
- **`depth` in validity marks, validity changes and impact nodes is withheld when its path is.** The path was already emptied when it held a hidden record, but its length still said how many. That there is at least one still shows.
- **The exclusion reason `required_support_unavailable` stays.** Leaving it out hides nothing: the reader sees the record itself and that it was not delivered, and the package would pass for complete. Delivering the record without its support would present an unsupported claim as usable. What the reader learns is limited to "it rests on something not available here": not what, how many, or whether its content or sharing changed, except as follows.
- **A visible record that rests on a hidden one becomes `needs_review` when the hidden one changes, is archived or is disputed.** This does show that something happened. It is kept because the alternative shows outdated content as current. The cause is not named and is the same for all three.
- **The `redacted` mark of a receipt stays.** Only the principal that compiled it, or a user who administers the workspace, can open a receipt. The mark is set only for entries the compilation had already named.
- **Project names stay visible** to every principal granted the workspace, as ADR-0027 states. There is no permission per project; work whose name is confidential belongs in its own workspace.

## Part B: options

| | B1. The UI hides such messages | B2. The plan reports candidates, the owner names them | B3. Every match is blanked automatically |
| --- | --- | --- | --- |
| Text in the store and in backups | stays | removed when named | removed |
| Wrong match | harmless | the owner sees it and leaves it out | irreversible loss of an unrelated message |
| Fits ADR-0033 | no | yes: "only may be derived" is listed, the owner names it, as for checkpoints | no: nothing is guessed |

**Recommendation: B2.**

## Part B: proposed decision

1. **Candidates.** The plan gains `candidate_commits` (commit identifiers) and `candidate_tags`: commits and tags outside the plan whose message, or tag name, contains the identifier of a selected memory or the title of any of its stored revisions. Titles are compared without case, with Turkish letters folded and any run of white space as one space, whatever the search configuration of the vault. The marker of an earlier redaction is not a title. There is no minimum title length: a short title gives more false candidates, which cost the owner a look and nothing else.
2. **Naming.** The request gains `commit_ids` (identifiers only, never numbers). Tags are already named by `tags`. A commit can be named without any memory. This is the only way to remove quotations left by an **earlier** redaction, whose titles no longer exist to search for: candidates should be named before the memory is redacted, or together with it.
3. **Effect on a named commit.** Its message and the free text of its event details are replaced by the marker, exactly as for a commit that touches a redacted memory. The memories it changed keep their text. The event it was processed from, if any, is listed as a candidate, because its payload may hold the same message. The stored result and the request digest of the operation that made it are scrubbed too, because the result holds the message and a digest lets a short text be guessed. A later replay of that operation is refused, as today.
4. **Finding that operation.** By the identifier of the result's own commit, not by a text search: a stored result also holds the identifier of its *parent* commit, so a text search would also scrub the operation that came next.
5. **Confirmation.** Unchanged: the token covers the candidates and the named commits, and naming a candidate needs a new plan and a new token.
6. **No text in durable records.** The ledger and the stored report hold commit identifiers only. Names of candidate tags are returned to the owner and never stored, since a name can be the very text to remove; a repeated confirmation, answered from the stored report, omits them.
7. **Ledger compatibility.** The recorded scope gains `commits`, which is **omitted when empty**. This is a requirement, not a style choice: ledger records are verified against their exact canonical text, so writing an empty list would make every existing record fail verification. An older binary refuses a ledger that contains the new field instead of ignoring it. That is the safe outcome, and it means there is no downgrade after the first redaction that names a commit.
8. **Restore.** Replaying the ledger into an older backup redacts the named commits that exist there and skips the others, as for every other target.
9. **Schema.** No migration for the main history: `commit` is already a kind of redaction target, and the triggers allow the update for a named one.
10. **Branches.** A message on a branch can quote too, but the immutability trigger of branch commits allows an update only for commits that touch a redacted memory. Removing such a quotation needs a migration. The plan therefore reports the **number** of quoting branch commits as not covered, and the migration is a condition for exposing any branch surface. Branches are internal today.

### Residual risk the maintainer has to accept

- Paraphrases, partial titles, translations and quoted **content** are not found. Only the identifier and full titles are searched, and a title written with combining characters does not match its composed form.
- Quotations of titles removed by earlier redactions are found only if the owner finds and names them.
- Quotations in the text of *other memories*, in checkpoints that give a title without an identifier, and in events are not searched for titles.
- Everything ADR-0033 lists as unmanaged stays so: exports, copies elsewhere, text already sent to a provider.
- Without a redaction, a message that quotes the *title* of a hidden record is still shown to a restricted reader. The gate recognises identifiers in messages, not titles.

## Compatibility and rollback

| | Part A | Part B |
| --- | --- | --- |
| API | breaking: required fields become nullable, numeric references refused for restricted readers | additive: one request field, new report fields |
| SDKs | both regenerated from the contract | both regenerated |
| CLI | must print a commit without a number | new option and candidate lists |
| Database | none | none for the main history |
| Rollback | revert the code | revert is possible until the first ledger record that names a commit; redacted text never returns |

## Verification plan

Synthetic data only. Each test must fail before its change and pass after it.

Part A, over real HTTP:

1. For a restricted reader, every route that returns a commit, tag, blame or checkpoint, write responses and idempotent replays included, holds no number and no parent.
2. Twin workspaces, one with additional hidden commits and checkpoints: all answers to the restricted reader are equal apart from identifiers and times.
3. Numeric references below, at and above the head, visible and hidden, give byte-identical errors.
4. `head` with a hidden newest commit answers as if that commit did not exist; paging over hidden commits loses and repeats nothing.
5. Unrestricted readers get the same values as before.
6. Log paging is measured with many hidden commits between visible ones.

Part B:

1. A quoting commit message, tag name and tag message are reported; a message without a match is not.
2. A named commit loses its text in the log, detail, diff, blame, the stored operation result and the database files after `compact`; the memory it changed keeps its text, and the next operation is untouched.
3. Restoring a backup made before the redaction does not bring the text back, and an inventory of every table finds no copy.
4. Ledgers written before the change verify unchanged; an older binary refuses a ledger with the new field.
5. Fault injection at the existing points leaves nothing or all of it, and a repeated confirmation is the same operation.
6. The plan is measured on a large history, because it runs in the writer and searches every message.

The ignored tests in [PR #79](https://github.com/kaiwen-technologies/kaiwen-memory/pull/79) (`a_restricted_agent_cannot_count_hidden_commits`, `a_redaction_plan_reports_commit_messages_that_name_the_record`) already show both gaps and would lose `#[ignore]`. An independent human security review remains necessary. Neither part closes RC-1 or RC-3 by itself.

## Order of implementation

Part B first: it concerns text that every reader can see and removes a false impression of completeness. Part A second, while the SDKs are unpublished and the breaking change is cheap. Separate pull requests.

## Implementation status (2026-12-24, part A)

Contract 1.4.0. `CommitDto.seq`, `TagDto.commit_seq`, `BlameDto.commit_seq` and `CheckpointDto.number` are required and nullable; the parent is null for a restricted reader. This breaks a client that serves a restricted agent and expects a number, and one that stored a log cursor; the SDKs are unpublished, so the API prefix stays `v1`. No migration.

- The response types have no conversion without the decision about numbers, so a new route cannot leave it out by accident.
- Decision 6 is done for as-of graph and history queries, receipts and bisect (which names a commit by identifier). `HEAD` and `head` are the same everywhere, and a restricted reader cannot name a branch commit by number either. **Still a condition for exposing a branch surface:** branch log, history and diff return branch commit numbers to the in-process caller, and the range limit of bisect counts hidden commits.
- **Cost:** `head` and the log read on, 100 commits at a time and without a limit, until a restricted reader has a visible commit. If it may see none, every request for `head` reads the whole history.
- `session_revision` counts changes of the session's own state (compaction, resume, end, interruption), not commits or checkpoints. It stays.
- Tests in `crates/memory-daemon/tests/disclosure_http.rs`: `a_restricted_agent_is_shown_no_commit_or_checkpoint_number`, `hidden_commits_and_checkpoints_change_no_answer` (two workspaces, one with more hidden activity, give equal answers), `a_restricted_agent_cannot_probe_commit_numbers`, `head_and_the_log_cursor_pass_over_hidden_commits`.

## Implementation status (2026-12-24, part B)

Contract 1.3.0 (additive): `commit_ids` in the request; `candidate_commits`, `candidate_tags` and `uncovered_branch_commits` in the report. CLI: `redact --commits ID,..`. No migration. Tests: `crates/memory-storage/tests/redaction_quotes.rs` and `a_redaction_plan_reports_commit_messages_that_name_the_record` in `crates/memory-daemon/tests/disclosure_http.rs`. A plan over 3001 commits took about 49 ms (one Windows machine, unoptimised build); the cost is linear in the history and is paid inside the writer. The refusal by an older binary is shown with an unknown field in a ledger, not by running an old binary.
