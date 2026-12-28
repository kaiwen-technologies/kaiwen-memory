# ADR-0066: A project is a boundary for agents

> **Status:** **Proposed** (2026-12-28). **Not implemented.** The failing tests exist; the implementation needs an additive change of the API contract and waits for the maintainer. Amends [ADR-0025](0025-sharing-firewall-and-destination-binding.md) and [ADR-0027](0027-central-disclosure-gate-and-operational-quotas.md). Requirement: R-02. Numbers 0059 to 0065 are used by work that is not on `main` yet.

## Problem

R-02 asks for the scopes of workspace, project, agent and session **before** every read and change. For projects this does not hold on `main` (`aba4415b`):

- The owner says `connect --project A`. The CLI keeps the project in a file of the adapter. **The service never learns it.** It receives a grant for the workspace, a destination and a default label.
- The disclosure gate (`Visibility::sees`) compares the destination with the label of a record. It does not look at the project.
- The MCP adapter adds the project to `memory_recall`, and to nothing that names an identifier.
- A caller names the project of a session itself. An agent opens a session in project B and gets the compiled context of B.

A record labelled `trusted_agents` in project B is therefore open to the tool of project A. `local_only` records and other workspaces are closed.

### What was measured

`crates/memory-daemon/tests/project_isolation_http.rs`, real daemon and HTTP, made-up data, with the state that `connect --project A` leaves behind:

| Path | Result today |
|---|---|
| Reads: list, search, get, history, diff, blame, evidence, commits, commit diff, relations, impact, checkpoints, handoff, names of projects | 22 of 25 probes return text or identifiers of B |
| Closed already: sessions, events (own ones only), tags | nothing of B |
| Context for the own session | nothing of B |
| Context for a session that the agent opened in B | **text of B** |
| Writes: create in B, add evidence, link into B, link inside B, remove a relation, update, revert | 7 of 11 go through |
| Writes refused already: verify evidence, revert a commit, revalidate, archive | nothing changed; not because of the project |

Read in the code, not run: branches, merge, conflicts and bisect (`service_branch::Reader`), dense and fused retrieval, graph and history as of a commit decide by the same destination and label. They have no operation in the API. Dense and fused retrieval use `ProjectScope::All` when no project is named.

## Terms

| Term | Meaning |
|---|---|
| Workspace | outer boundary. A grant (read, write, verify, admin) exists for a workspace only |
| Project | a part of a workspace. A record gets its project when it is made and never changes it. **For an agent it becomes a boundary**; for a person it stays an ordering |
| General record | a record without a project. It belongs to the workspace; context already includes it for every project |
| User principal | a person. Everything the workspace grant allows, in every project. Unchanged |
| Owner | the user principal with administration. Only the owner decides scopes, providers, bindings and consent |
| Agent principal | a tool with its own credential. Needs all of: workspace grant, destination, **project scope**, and the label of the record |
| Session | work of one principal. Its project is a claim of the caller and gives no right; it has to lie inside the scope |
| Memory | visible to an agent only if its label **and** its project allow it |
| Note | does not exist on `main`. The local note work has no projects and its own consent (`ai_access`); it is judged when it is transferred |
| Explicit sharing grant | two separate decisions: the label says that a record may leave to a kind of destination; the scope says which projects a tool works in. **A label never opens a project** |

## Proposed decision

1. **Scope of an agent, set by the owner and kept by the service:** a list of projects, or the whole workspace by an explicit word. It is a fact of the sharing policy, like the destination.
2. **One gate.** `Visibility` gets the scope beside the destination, for `local` agents too. Everything that asks it today (get, history, commits, relations, impact, validity paths, replayed answers) is then covered. The branch reader, checkpoints, sessions and the list of projects use the same rule. Search, context, dense and fused retrieval receive the scope as part of the eligibility, so that ranking, limits, counts and cursors never see another record.
3. **Writes are checked again in the transaction.** The gate for creations (`policy_gate`) already covers every binding row, so a scope that is taken away meanwhile gives `POLICY_CHANGED` and writes nothing. The other writes need the same check of the project; the tests have to show it for each.
4. **No signal.** A record outside the scope is `NOT_FOUND`, a project outside the scope is the same error as an unknown one, and names of other projects are not listed.
5. **General records:** an agent with a scope may read them. It may not change them or create them, because they reach every other project.
6. **No scope means no project.** An agent connected before this change sees shared general records and nothing of any project, until the owner connects it again. No data is changed.
7. **One tool in several folders.** `connect` sends the projects of all its folders. The tool may then use all of them, whichever folder it runs in. The adapter narrows to the folder's project, but that is convenience: a real boundary between two folders of one tool needs a credential for each, which is a later decision.

### Why the contract has to change

The owner's decision must reach the service, and no request can carry it. `SetBindingRequest`, `SetGrantRequest`, `SetDefaultSharingRequest` and `GrantConsentRequest` have no field for a project and refuse unknown fields. What the service has instead does not help: a session's project is chosen by the agent, and the adapter's file may not become a source of rights for the core.

| Operation | Change | Kind |
|---|---|---|
| `PUT …/sharing/bindings` | optional `projects`: a list of identifiers, or `"*"`; missing on a new binding means none, on an existing one unchanged | additive |
| `GET …/sharing` | new map `project_scopes` for the owner | additive |

This is a minor version. **1.7.0 to 1.10.0 are already used by local work that is not on `main`** (Package D and later), so the order of transfer decides the number. Both SDKs are generated again. The meaning of existing operations becomes stricter for agents; that is the purpose.

### Why no migration is needed

`sharing_policy` is an append-only ledger with the kinds `provider`, `binding` and `label`. A scope can be a `binding` row with the subject `projects:<principal>`, as `default:<principal>` already is a `label` row. Snapshots, revision checks and backups then cover it without a new table. An older program ignores the row and enforces nothing, so a downgrade opens the projects again. A new kind would be cleaner, but the table has a `CHECK` and would have to be rebuilt.

## Alternatives

| Option | Why not |
|---|---|
| A filter in the MCP adapter | plain HTTP with the tool's credential stays open: search finds B and its identifiers |
| Trust the project of the session | the agent chooses it |
| Let the service read the adapter's profile file | the core would depend on an adapter, and agents of an SDK have no such file |
| Hide the scope in the name of a provider or principal | a contract change that nobody can see |
| One workspace for each project | a boundary today without any change, but nothing can be shared, and existing records cannot move. Until this is built it separates the MCP tools of two folders; one tool connected to both still holds one credential with both grants |
| Keep the reach of today for agents without a scope | existing installations would stay open without a word |

## Limits

- A process of the same system user can read the owner's token, as before.
- Time, tag names that are taken, and the presence of a missing support stay observable ([ADR-0056](0056-hidden-activity-numbers-and-quoted-text.md)).
- What a tool has read before cannot be taken back.
- **Restore brings back an older policy**, and with it a scope that the owner took away since. Labels have this fault today. It is a package of its own (R3) and is not solved here.

## Verification plan

- The tests named `other_project_*` pass; `the_own_project_general_records_and_a_person_keep_their_access` still does.
- The same probes with a `local` agent, an agent without a scope, a scope of two projects, `"*"`, and after a scope was taken away, with an old session, checkpoint, receipt, cursor and idempotent replay.
- A scope taken away between the decision and the write, for every kind of write.
- `disclosure_http.rs` requires that every operation open to an agent is probed; the same list is probed for projects.
- Storage tests for the capabilities without an operation: branches, merge, bisect, dense and fused retrieval, graph, history.
- Rank parity and commit cost before and after.
