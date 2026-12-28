# ADR-0066: A project is a boundary for agents

> **Status:** **Proposed** (2026-12-28). **Implemented on the local branch `fix/project-isolation`**; not merged, and no human has reviewed it. The maintainer approved the contract change and the rules below for the implementation; accepting this record is a separate step. Amends [ADR-0025](0025-sharing-firewall-and-destination-binding.md) and [ADR-0027](0027-central-disclosure-gate-and-operational-quotas.md). Requirement: R-02. Numbers 0059 to 0065 are used by work that is not on `main` yet.

## Problem

R-02 asks for the scopes of workspace, project, agent and session **before** every read and change. For projects this did not hold on `main` (`aba4415b`). This section describes that state:

- The owner says `connect --project A`. The CLI keeps the project in a file of the adapter. **The service never learns it.** It receives a grant for the workspace, a destination and a default label.
- The disclosure gate (`Visibility::sees`) compares the destination with the label of a record. It does not look at the project.
- The MCP adapter adds the project to `memory_recall`, and to nothing that names an identifier.
- A caller names the project of a session itself. An agent opens a session in project B and gets the compiled context of B.

A record labelled `trusted_agents` in project B is therefore open to the tool of project A. `local_only` records and other workspaces are closed.

### What was measured

`crates/memory-daemon/tests/project_isolation_http.rs`, real daemon and HTTP, made-up data, with the state that `connect --project A` leaves behind:

| Path | Result before |
|---|---|
| Reads: list, search, get, history, diff, blame, evidence, commits, commit diff, relations, impact, checkpoints, handoff, names of projects | 22 of 25 probes return text or identifiers of B |
| Closed already: sessions, events (own ones only), tags | nothing of B |
| Context for the own session | nothing of B |
| Context for a session that the agent opened in B | **text of B** |
| Writes: create in B, add evidence, link into B, link inside B, remove a relation, update, revert | 7 of 11 go through |
| Writes refused already: verify evidence, revert a commit, revalidate, archive | nothing changed; not because of the project |

The capabilities without an operation in the API (branches, merge, conflicts, bisect, dense and fused retrieval, graph and history as of a commit) decided by the same destination and label, so they had the same fault.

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

## Decision

### What an agent needs

Every access of an agent principal needs **all** of these. One missing condition closes it.

| Condition | Who decides | Where |
|---|---|---|
| Valid identity: not revoked, token not expired | owner | authentication; again in the transaction of a write |
| Grant for the workspace, with the capability (read, write) | owner | `access`; again in the transaction |
| **Project scope** | **owner only** | sharing policy, `scope::ProjectAccess` |
| Current label of the record against the destination of the agent | owner | disclosure gate; again in the transaction |
| Valid context: its own session, in a project that is still in scope | service | sessions, events, checkpoints, receipts |

A project or a session that the agent names is a request and never a right. An agent cannot read or write the sharing policy or set a grant, whatever grant it holds itself. A person keeps everything that the workspace grant allows.

### The scope

`PUT …/sharing/bindings` has the optional field `projects`. `GET …/sharing` shows `project_scopes` to the owner.

| `projects` | Meaning |
|---|---|
| missing | the scope stays as it is. An agent that never had one still has none |
| `[]` | every project is taken away. The decision is kept and shown |
| `["prj_…", …]` | exactly these projects, for reading and writing. **The list replaces** the old one |
| `"general"` in the list | records without a project may be **read** |
| `["*"]`, alone | the whole workspace: present and future projects, and writing records without a project |
| unknown, malformed, or a project of another workspace | one and the same error; neither the scope nor the destination is written |
| more than 200 entries | refused |

The binding and the scope are one transaction. The scope is a row of kind `binding` with the subject `projects:<principal>` in the append-only ledger `sharing_policy`, as `default:<principal>` already is for labels. No table changes.

**No scope means nothing**: no project and no general records. An agent that was connected before this change is closed until the owner connects it again. Its records, sessions and receipts are kept.

### Records without a project

They belong to the whole workspace. An agent reads one only if the current label permits its destination **and** its scope has `general` or `*`. An agent limited to projects cannot create, change or archive one, add evidence to it, or link it as `related_to`, `supersedes` and the like. It may cite one as a support (`depends_on`, `derived_from`), because that changes only its own record.

`connect --project P` gives `["general", P]`. The plan of `connect --dry-run` says so. An owner who does not want it uses `sharing bind … --projects P`.

### Where it is enforced

1. **One gate for reads.** `PolicyView::permits` asks for the scope and the label at the same policy revision. `local` agents are not exempt. The branch reader follows the same rule.
2. **Before the result exists.** Search, dense and fused retrieval, context, history as of a commit and lists receive the scope as part of the eligibility. Ranking, statistics, limits, counts and cursors never see another record.
3. **Again in the transaction of the write.** Every commit of an agent, on main or on a branch, checks the identity, the grant, the scope and the label of every record it touches: source and target of a relation, evidence, and each step of a batch. One refusal writes nothing (`AUTHORIZATION_CHANGED`).
4. **Sessions, events, checkpoints, receipts, replay.** They need their project in scope now, not only when they were made. What an agent leaves **outside** any project stays its own: a checkpoint without a project is open to its author and to readers of the whole workspace. `general` does not open it, because its free text may come from any project. An event that was accepted before the project was taken away is put into quarantine; the owner may retry it.
5. **Tags.** Everybody who sees a commit reads its tags. An agent limited to projects tags only commits that changed records of its projects.
6. **No signal.** A hidden record is `NOT_FOUND`. A project outside the scope gives the error of an unknown one. Names of other projects are not listed.

### Several folders and projects

An agent that the owner gave several projects uses all of them. A tool has **one credential for all its folders. That is no boundary between folders**: the adapter narrows recall to the folder's project, but the token opens every project in the scope.

- `connect` asks for `--project P` or `--all-projects`; there is no silent default.
- A second folder that would give the tool more is refused, with both lists. `--extend-scope` says yes to it. Existing projects are never dropped.
- `disconnect` of one of several folders keeps the scope and says so.

A credential for each folder would make a folder a boundary. It needs a profile, a token and a consent record for each folder and is left to the later work on connections.

### Compatibility

The fields are additive: an old request is valid, and an old reader may ignore the new map. **The behaviour is not compatible for agents, on purpose**: an agent without a scope gets nothing, and setting grants and creating projects is for people only, also for an agent that administers the workspace.

| Case | Result |
|---|---|
| Old SDK or program sends a binding without `projects` | the scope is neither widened nor dropped |
| Old program connects a new tool | the tool gets nothing until the owner gives a scope |
| New SDK, old daemon | `projects` is refused as an unknown field; nothing is written |
| Older program opens the vault | it ignores the row: **a downgrade opens the projects again** |
| Project deleted or moved to another workspace | no such operation exists. A scope entry that finds no project gives nothing |

The contract is 1.7.0. Local work that is not on `main` uses 1.7.0 to 1.10.0 too; [the plan](../R2-CONTRACT-VERSION-PLAN.md) orders the numbers.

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
- Time, tag names that are taken, the size limit of a snapshot, and the presence of a missing support stay observable ([ADR-0056](0056-hidden-activity-numbers-and-quoted-text.md)).
- What a tool has read before cannot be taken back.
- A permitted change can put a `needs_review` mark on a record of another project that depends on it. The engine does this, and the agent does not learn of it. `prepare_merge` can record a conflict that the agent may not see; it is not told and cannot decide it.
- An agent that lost a project can still learn that a wording it wrote there is waiting for review: a similar new text is refused. Without the check the agent could store the same text again elsewhere.
- The head of a branch as a merge source shows a branch-local commit number. This is older, inside the engine only, and no operation offers it.
- Two `connect` commands at the same moment: the last one wins.
- **Restore brings back an older policy**, and with it a scope that the owner took away since. Labels have this fault too. It is **open** and a package of its own ([R3 plan](../R3-RESTORE-PERMISSIONS-PLAN.md)).

## Verification

| What | Where |
|---|---|
| 25 read and 11 write probes over HTTP, written before the boundary existed; meaning of each form of the scope; old token and session after a project was taken away; general records; pages and cursors | `crates/memory-daemon/tests/project_isolation_http.rs` |
| Reads of the engine give the same answer whether the other project is empty or full; branches and merge; writes, sessions and events decided again in the transaction | `crates/memory-storage/tests/project_scope.rs` |
| A vault of schema 16 with a tool that never had a scope | `m5f_dacc5_legacy.rs` |
| `connect`, a second folder, `disconnect` | `crates/memory-cli/tests/m4_e2e.rs` |
| Old SDK requests | `sdks/python/tests/test_project_scope.py` |

Results and measurements: [report](../reports/R2-PROJECT-ISOLATION.md).
