# WP-06I product prototype (synthetic data)

> **Status:** foundation implemented on a local branches (`feat/wp06i-product-prototype`, `feat/wp06j-advanced-prototype`), **not pushed, not merged, not accepted** · all 22 screens are interactive prototypes on synthetic data · no visual decision is final.

## Purpose

An interactive prototype of the Kaiwen Memory application for visual and workflow review. It runs entirely on a **synthetic, in-memory dataset**; there is no daemon, no network request and nothing is stored. It exists so the Founder decisions listed in [WP-06I-DESIGN-HANDOFF](../WP-06I-DESIGN-HANDOFF.md#founder-decisions-needed-before-product-screens) can be made against something real. It is **not** a product, makes no claim about what the daemon does today, and is excluded from production builds.

## Launch

```
corepack pnpm install --frozen-lockfile
pnpm run fe:dev        # then open http://127.0.0.1:5173/app
```

`/app?scenario=restricted` starts in a scenario (see below). A production-like build that includes the prototype: `VITE_KAIWEN_PROTOTYPE=1 pnpm --filter @kaiwen-technologies/web run build`.

## Gating (same mechanism as `/preview`)

* Routes under `/app/*` exist only when `import.meta.env.DEV || import.meta.env.VITE_KAIWEN_PROTOTYPE === '1'`. The condition is written inline in `packages/app/src/routes.tsx`, so a default production build replaces it with `false` and drops the `React.lazy` import, the prototype chunks, the fixture data and the `product` strings.
* `scripts/check-bundle.mjs` (`pnpm run fe:check-bundle`) fails if a prototype marker (sentinel `kaiwen-prototype-sentinel`, the English and Turkish demo-indicator strings, the fixture workspace name) or a `prototype`-named chunk appears in `apps/web/dist`. `apps/web/test/bundle.test.ts` proves it on real builds: absent by default and with only the preview flag, present (all markers) with `VITE_KAIWEN_PROTOTYPE=1`, and the preview stays out of the prototype build.

## Architecture

```
packages/app/src/prototype/
  PrototypeApp.tsx      lazy entry: registers the `product` catalogue, DemoProvider, guard, nested <Routes>
  routes.tsx            typed registry: id, path(s), nav group, titleKey, icon, capability, lazy Page
  shell/                AppShell, sidebar, breadcrumbs, header controls, PageHeader, QueryBoundary, hooks, guard
  data/                 fixtures (one dataset), DemoStore, scenarios, createPrototypeAdapter
  features/<id>/Page.tsx   one folder per screen (interactive prototype)
packages/i18n/src/catalogs/product/{en,tr}/<feature>.ts   strings; combined by index.ts; entry `@kaiwen-technologies/i18n/product`
```

* **One service of data.** Screens read with `useOperationQuery` and write with `useOperationMutation` (wrapped by `useProtoQuery` / `useProtoMutation` in `shell/hooks.ts`) through a **nested `PlatformProvider`** whose adapter is a `MockPlatformAdapter` with handlers keyed by operation id. There is no second API client. The rest of the application keeps its own platform.
* **Operation ids.** Ids of `contracts/api-catalogue.json` use the SDK wire shapes (snake_case DTOs re-exported by `@kaiwen-technologies/api-client`). Concepts the API does not have use ids prefixed `proto.` and local types in `data/types.ts`; they are inventions of the prototype, not a contract.
* **Simulated writes.** `DemoStore` honours `expected_revision` (409 `CONFLICT` with `current_revision`), idempotent replay by `Idempotency-Key` (`OperationCall.idempotencyKey`; same key and same request returns the first result with `replayed: true`, another request is 422 `IDEMPOTENCY_MISMATCH`), bounded cursor pagination (limit 1 to 200, cursor valid for the same query only) and validation. `reset()` restores the deterministic start.
* **Cache discipline.** Switching workspace calls `discard('workspace_changed', previous)`; a scenario change discards everything (`authorization_changed`); reset discards everything (`vault_replaced`). Drafts, if a screen keeps them, go in the existing in-memory `InMemoryDraftStore`.
* **Unsaved changes.** `useUnsavedChangesGuard(dirty)` (from `shell`) uses react-router's `useBlocker`, which needs a data router: when the prototype is enabled, `App.tsx` lazily loads `prototype/DataRouterApp.tsx` (`createBrowserRouter` + `RouterProvider`, same routes); a default production build keeps the plain `BrowserRouter` and none of the data-router runtime (about 56 kB of initial JavaScript that is measured and avoided this way). The browser's own prompt covers closing the tab. Tests that need the guard render with `createMemoryRouter` (`test/prototype/helpers.tsx`); under a plain `MemoryRouter` only the tab-closing prompt is active.
* **Persistence.** Only the existing theme and language preferences are stored. The prototype source contains no `fetch`, XHR, WebSocket, EventSource, web storage or cookie access (a test scans for it).

## Route to capability matrix

`capability` is decided against the operation catalogue, not by ambition.

| Screen | Path | Group | Capability | Why |
|---|---|---|---|---|
| Welcome (onboarding) | `/app/welcome` | General (not in nav) | planned | M6 plan only; nothing exists |
| Overview | `/app` | General | implemented-backend | aggregates `status`, `list_memories`, `list_sessions` |
| Search | `/app/search` | General | implemented-backend | `search` (lexical; dense and hybrid are experimental) |
| Activity | `/app/activity` | General | mock-experience | a feed over commits, sessions and checkpoints (`proto.list_activity`) |
| Memories | `/app/memories`, `/:memoryId` | Knowledge | implemented-backend | `list_memories`, `get_memory`, `memory_history`, `list_evidence` |
| Memory editor | `/app/memories/:memoryId/edit`, `/new` | Knowledge (not in nav) | implemented-backend | `create_memory`, `update_memory`, `archive_memory` |
| Workspaces | `/app/workspaces`, `/:workspaceId` | Knowledge | implemented-backend | `list_workspaces` |
| Projects | `/app/projects`, `/:projectId` | Knowledge | implemented-backend | `list_projects` |
| Knowledge graph | `/app/graph` | Knowledge | implemented-backend | `list_relations` (graph library undecided) |
| History | `/app/history`, `/:commitId` | Version control | implemented-backend | `list_commits`, `show_commit`, `diff_commit` |
| Branches | `/app/branches` | Version control | experimental | `branches_and_merge` is `not_exposed` (ADR-0054 Proposed) |
| Conflicts | `/app/conflicts` | Version control | experimental | part of branches and merge |
| Impact analysis | `/app/impact` | Version control | implemented-backend | `impact` |
| Agents | `/app/agents`, `/:agentId` | Agents | mock-experience | no agent registry in the API; integration is a CLI (`agent_integration`) |
| Sessions | `/app/sessions`, `/:sessionId` | Agents | implemented-backend | `list_sessions`, `get_session`, `list_checkpoints` |
| Context | `/app/context` | Agents | implemented-backend | `compile_context`, `get_receipt`, `replay_context` |
| Operations and recovery | `/app/operations` | Agents | mock-experience | `operation_status` exists; listing and recovery are CLI-only (`operation_journal_recovery`) |
| Retrieval | `/app/retrieval` | Agents | experimental | dense and hybrid search are internal experimental |
| Settings | `/app/settings` | System | mock-experience | no settings API (`proto.get_settings`) |
| Privacy and access | `/app/privacy` | System | implemented-backend | `list_consents`, sharing, grants, redactions |
| Backup and export | `/app/backup` | System | implemented-backend | `backup` (restore is owner-offline CLI) |
| Diagnostics | `/app/diagnostics` | System | mock-experience | `status` and `health` exist; the checks list is invented |

Served operation ids are listed in `data/adapter.ts` (`CATALOGUE_OPERATIONS`, `PROTO_OPERATIONS`).

## Demo scenarios

Chosen in the header; kept in memory only. Switching to or from **empty** reloads the starting data; other switches keep your edits. **Reset demo** (after a confirmation) restores data and the normal scenario.

| Scenario | What it simulates |
|---|---|
| Normal | everything works |
| Empty workspace | the workspaces exist but hold no memories, sessions or history |
| Slow loading | every answer is delayed (1.2 s) |
| Recoverable error | each read fails (500 `INTERNAL`) until the read retry budget is spent, then succeeds; the first write of each kind fails with 504 `TIMEOUT` (outcome unknown, nothing applied) and succeeds on retry with the same key |
| Restricted access | one workspace only; other workspaces answer `NOT_FOUND`; a project's records are hidden and never counted; writes and admin reads answer `FORBIDDEN` |
| Revision conflict | the next save or archive is refused because the memory really changed (another user's edit is applied first) |
| Disconnected | every call answers `DAEMON_UNAVAILABLE`; shown as a simulated outage, never as an empty vault |
| Redacted content | one whole project was redacted: lists show masked records, reads answer `MEMORY_REDACTED`, search and context exclude them |

## Security boundaries

* No network, no remote fonts, scripts or images, no telemetry; nothing outside the theme and language preferences is persisted.
* The environment indicator always reads "Demo environment — synthetic data, no daemon". It never claims a real connection; a test checks the text in every scenario.
* Synthetic text only; digests are fake (a toy function), `synthetic://` references, no real names or addresses. A test scans the fixtures.
* Agent "connect" actions are simulated in memory: nothing edits any client configuration, hook or file.
* Raw memory text is rendered as text and never interpreted as instructions.

## Screen status (2026-12-20)

Every screen below is `INTERACTIVE_PROTOTYPE_READY`: it renders from the shared fixtures through the prototype adapter, shows loading, empty, error, restricted and disconnected states, is English and Turkish, and has feature tests with axe. "Real browser" means checked by hand in a visible browser pane (light and dark, English; Turkish and 375 px / 768 px on representative screens).

| Screen | Route | Work package | Notes |
|---|---|---|---|
| Welcome tour | `/app/welcome` | WP-06I | 7 steps; language and theme use the real appearance state; picking the demo workspace switches the shell workspace |
| Overview | `/app` | WP-06I | counts, recent changes, charts with a table alternative; every number labelled synthetic |
| Search | `/app/search` | WP-06I | lexical only; relative synthetic score; cancel |
| Activity | `/app/activity` | WP-06I | filterable feed; filter applies to the loaded page |
| Memories | `/app/memories(/:id)` | WP-06I | filters, cursor pages, detail panel or sheet, redaction notice |
| Memory editor | `/app/memories/:id/edit`, `/new` | WP-06I | safe text preview, required reason, review dialog with diff, expected revision + idempotency key, revision-conflict screen that keeps the draft, unsaved-changes guard |
| Workspaces, Projects | `/app/workspaces`, `/app/projects` | WP-06I | read plus simulated create/edit; unsupported actions listed |
| Agents | `/app/agents(/:id)` | WP-06I | no integration is runtime-verified; connect switch is simulated; CLI guidance is text only |
| Settings, Privacy, Backup, Diagnostics | `/app/settings` etc. | WP-06I | only theme and language persist; consent changes and backup/restore are not offered; remote version shown as not available |
| History | `/app/history(/:id)` | WP-06I | field and line diff; revert is a preview |
| Knowledge graph | `/app/graph` | WP-06J | hand-written SVG, at most 24 nodes and 48 relations, keyboard selection, table alternative |
| Branches, Conflicts | `/app/branches`, `/app/conflicts` | WP-06J | experimental; merge disabled, resolution simulated; redacted conflicts show nothing |
| Impact and evidence | `/app/impact` | WP-06J | `depends_on` and `derived_from` only, always marked incomplete |
| Context | `/app/context` | WP-06J | synthetic compiler; budget is an estimate, not measured tokens |
| Sessions | `/app/sessions(/:id)` | WP-06J | merged timeline is invented demo data |
| Operations and recovery | `/app/operations` | WP-06J | UnknownOutcome explained; status check only, never an automatic replay |
| Retrieval | `/app/retrieval` | WP-06J | capability table; states that no benchmark runs |

Branches: `feat/wp06i-product-prototype` holds the foundation and the WP-06I screens; `feat/wp06j-advanced-prototype` adds the WP-06J screens and is the complete prototype.

## Findings of the overnight verification (2026-12-20)

* **Scenario switch left stale or failed reads.** Found in the real browser: after "Disconnected" the screens stayed unreachable until "Try again" was pressed. Two causes, both fixed in the prototype shell (`shell/DemoContext.tsx`, regression tests in `shell.test.tsx`): the cache was discarded before the new adapter was installed, and `discard` in `@kaiwen-technologies/api-client` only removes queries that hold data or are loading, so a failed read is never discarded. The api-client behaviour is accepted candidate code (#75) and was not changed; whether a discard should also reset failed reads is an open question for the application shell (WP-06K/L).
* **Commit messages leaked redacted titles.** A fixture commit message names the memory title, so a redacted memory's title reappeared in commit and activity answers. They are now withheld (regression test). A real daemon must make the same guarantee for commit messages: this is a contract question to confirm before real connectivity.
* **Two redaction leaks found by the separate review and fixed (regression tests in `data.test.ts`).** The restricted scenario listed the hidden project's name and its session and checkpoint events in the activity feed (and `proto.list_session_events` had no visibility check); and the Memories text filter matched the content of redacted memories, which would let a user probe words of redacted text. Both answers are now filtered in the adapter.
* **Known gaps left open (P3, prototype only):** the Overview counts and the by-kind chart still include redacted memories (kind and status are metadata the owner keeps); the context receipt list shows item counts and estimated tokens computed from redacted text; `list_memories` and `list_commits` filter hidden records after paging, so a page can be shorter than its limit and a cursor can hint that hidden records exist; the `impact`, `get_receipt`, `replay_context` and `list_receipts` handlers return unmasked text and rely on the screens to withhold it (no screen shows it); changing the demo scenario discards an unsaved editor draft without asking (the guard covers navigation only). A real daemon must enforce all of these server-side; the prototype only demonstrates the intended behaviour.
* **Mobile header is heavy.** At 375 px the toolbar (search, workspace, project, scenario, theme, language, reset) takes about a fifth of the first screen. A Founder layout decision.
* **Tooling limit.** The browser pane did not paint while the window was out of view (0 frames per second), so exit animations of dialogs and sheets never finished in the automation. Closing was verified through the `data-open` and `data-closed` attributes and the jsdom tests.

## Limitations

* Fixture text is English only; interface strings are English and Turkish.
* Search is a toy lexical ranking, not the daemon's retrieval; context compilation is a simplified selection; impact follows `depends_on` and `derived_from` edges only.
* All 22 screens are interactive prototypes on synthetic data (status table above). None talks to a daemon; every write is simulated in memory and lost on reload or "Reset demo".
* The shell has no persistence of sidebar state, scenario or selection across reloads, by design.
* No claim of performance, accessibility conformance beyond the automated axe tests, or runtime verification of any agent integration.

## Founder visual decisions still pending

Brand identity; colour palette; typography; application shell and sidebar structure (this shell is the official shadcn Sidebar composition, a structural candidate only); navigation hierarchy and terminology; information density; memory editor layout; dashboard composition and priorities; responsive behaviour (including the mobile header); Knowledge Graph interaction model and library.
