//! ADR-0066 below the API: an agent the owner limited to projects gets nothing of another project
//! from ANY read path of the engine (the ones without an operation in the API included), and every
//! write is decided again inside the transaction that writes. Synthetic data only.

mod branch_common;
mod dense_common;
use branch_common::{Work, main_head, new, patch};
use dense_common::*;

use memory_core::branch::BranchCommand;
use memory_core::context::Profile;
use memory_core::event::*;
use memory_core::graph::{GraphDirection, GraphQuery};
use memory_core::history::HistoryLimits;
use memory_core::ids::new_id;
use memory_core::merge::{Decision, Side};
use memory_core::model::*;
use memory_core::store::*;
use memory_core::validity::*;
use memory_core::*;
use std::collections::BTreeMap;

const MARK: &str = "OTHERPROJECTMARKER";

/// Projects of the agent of the shared vault, whose destination stays as it is.
fn scope(v: &Vault, list: &[&str]) {
    v.svc
        .set_binding(&v.owner, &v.ws, &v.agent.id, "external", Some(list))
        .unwrap();
}

fn own_scope(v: &Vault) {
    scope(v, &["general", &v.project.clone()]);
}

fn history_query(text: &str) -> HistoricalQuery {
    HistoricalQuery {
        query: text.into(),
        as_of: "head".into(),
        project_id: None,
        limit: 20,
        include_historical: true,
        limits: HistoryLimits::default(),
    }
}

fn compile_input(session: &str) -> CompileInput {
    CompileInput {
        session_id: session.into(),
        query: Some(QUERY.into()),
        project_id: None,
        profile: Profile::Detailed,
        budget_tokens: Some(2000),
        max_bytes: None,
        destination: None,
        include_historical: true,
        base_context_id: None,
    }
}

/// Identifiers become the title they stand for (`?`: anything else), so that two vaults compare.
fn neutral(text: &str, names: &BTreeMap<String, String>) -> String {
    let mut out = String::new();
    let mut rest = text;
    while let Some(i) = rest.find('_') {
        let hex = rest[i + 1..]
            .bytes()
            .take_while(|b| b.is_ascii_hexdigit())
            .count();
        if hex < 32 {
            out.push_str(&rest[..=i]);
            rest = &rest[i + 1..];
            continue;
        }
        let start = rest[..i]
            .rfind(|c: char| !c.is_ascii_alphanumeric())
            .map_or(0, |n| n + 1);
        let id = &rest[start..i + 1 + hex];
        out.push_str(&rest[..start]);
        out.push_str(names.get(id).map_or("<?>", String::as_str));
        rest = &rest[i + 1 + hex..];
    }
    out.push_str(rest);
    out
}

struct Seen {
    /// what each read says, comparable between vaults
    compared: Vec<(&'static str, String)>,
    /// everything it returned, for the search for hidden text and identifiers
    raw: Vec<(&'static str, String)>,
    hidden: Vec<String>,
}

/// The same visible vault, with or without another project full of shareable records on the same
/// subject, and what the limited agent gets from every read of the engine.
fn observe(with_hidden: bool) -> Seen {
    let v = Vault::new();
    let ws = v.ws.as_str();
    let mut names = BTreeMap::new();
    let mut hidden = Vec::new();
    let mut hide = |title: &str| {
        if with_hidden {
            let text = format!("{QUERY} {MARK} {title}");
            hidden.push(v.add_to(ws, Some(&v.elsewhere), &text, &text, true));
        }
    };
    hide("one");
    hide("two");
    let mut show = |project: Option<&str>, title: &str, body: &str| {
        let id = v.add_to(ws, project, title, body, true);
        names.insert(id.clone(), title.to_string());
        id
    };
    let here = v.project.clone();
    let first = show(Some(&here), "first", "lantern harbour");
    hide("three");
    let second = show(Some(&here), "second", "lantern harbour compass");
    show(None, "general", "compass of the lantern");
    hide("four");
    v.relate(RelationKind::Supports, &first, &second);
    if let [a, b, c, _] = &hidden[..] {
        // hidden records hang on visible ones and on each other; one is pinned
        v.relate(RelationKind::DependsOn, a, &first);
        v.relate(RelationKind::DependsOn, b, a);
        v.relate(RelationKind::Supports, c, &first);
        let pin = MemoryPatch {
            expected_revision: 1,
            pinned: Some(true),
            ..Default::default()
        };
        v.svc.update_memory(&v.owner, ws, c, pin, None).unwrap();
        for i in 0..3 {
            v.svc
                .create_tag(&v.owner, ws, &format!("{MARK}{i}"), None, None)
                .unwrap();
        }
    }
    own_scope(&v);
    v.index();
    let work = Work::new(&v, "w");
    let mine = work.fork(&v.agent, "mine");
    let agent = &v.agent;
    let s = &v.svc;
    let session = s.create_session(agent, ws, Some(&here), "test").unwrap().id;
    let compiled = s
        .compile_context(agent, ws, compile_input(&session))
        .unwrap();
    let historical = s
        .compile_context_as_of(
            agent,
            ws,
            compile_input(&session),
            "head",
            None,
            &HistoryLimits::default(),
        )
        .unwrap();
    let graph = GraphQuery {
        direction: GraphDirection::Both,
        ..Default::default()
    };
    let fusion = FusionOptions::default();
    let mut raw: Vec<(&'static str, String)> = Vec::new();
    let mut compared: Vec<(&'static str, String)> = Vec::new();
    let title = |r: &MemoryRecord| r.body.title.clone();
    macro_rules! read {
        ($name:literal, $value:expr, $key:expr) => {{
            let value = $value;
            raw.push(($name, format!("{value:?}")));
            #[allow(clippy::redundant_closure_call)]
            compared.push(($name, neutral(&format!("{:?}", ($key)(&value)), &names)));
        }};
    }
    // every page of a small page size: neither sizes nor cursors may tell of a hidden record
    for (name, limit) in [("list", 50), ("list paged", 1)] {
        let (mut pages, mut cursor) = (Vec::new(), None::<String>);
        loop {
            let page = s
                .list_memories_filtered(
                    agent,
                    ws,
                    None,
                    None,
                    ValidityFilter::Any,
                    Some(limit),
                    cursor.as_deref(),
                )
                .unwrap();
            raw.push((name, format!("{page:?}")));
            pages.push(page.items.iter().map(title).collect::<Vec<_>>());
            cursor = page.next_cursor;
            if cursor.is_none() {
                break;
            }
        }
        compared.push((name, format!("{pages:?}")));
    }
    read!(
        "search",
        s.search(agent, ws, QUERY, None, Some(2), None).unwrap(),
        |p: &Page<SearchHit>| (
            p.items
                .iter()
                .map(|h| (title(&h.record), h.score))
                .collect::<Vec<_>>(),
            p.next_cursor.clone()
        )
    );
    read!(
        "dense",
        v.dense(agent, None, 2, None),
        |r: &DenseSearchResult| (
            titles(r),
            scores(r),
            r.complete,
            r.unusable_vectors,
            r.page.next_cursor.clone()
        )
    );
    read!(
        "fused",
        s.search_fused(agent, ws, QUERY, None, Some(10), &v.query, fusion)
            .unwrap(),
        |r: &FusedSearchResult| (
            r.hits.iter().map(|h| title(&h.record)).collect::<Vec<_>>(),
            r.complete
        )
    );
    read!(
        "search as of",
        s.search_as_of(agent, ws, &history_query(QUERY)).unwrap(),
        |r: &HistoricalSearch| r
            .hits
            .iter()
            .map(|h| (h.title.clone(), h.score))
            .collect::<Vec<_>>()
    );
    read!(
        "branch search",
        s.branch_search(agent, ws, &mine, &history_query(QUERY))
            .unwrap(),
        |r: &HistoricalSearch| r
            .hits
            .iter()
            .map(|h| (h.title.clone(), h.score))
            .collect::<Vec<_>>()
    );
    read!(
        "branch records",
        s.branch_memories(agent, ws, &mine, None).unwrap(),
        |r: &Vec<BranchItem>| {
            let mut t: Vec<_> = r.iter().map(|i| i.title.clone()).collect();
            t.sort();
            t
        }
    );
    read!(
        "branch relations",
        s.branch_relations(agent, ws, &mine, None).unwrap().len(),
        |n: &usize| *n
    );
    read!(
        "graph",
        s.graph_as_of(agent, ws, &first, "head", &graph).unwrap(),
        |g: &memory_core::graph::GraphView| format!("{g:?}")
    );
    read!(
        "relations",
        s.list_relations(agent, ws, Some(&first), true).unwrap(),
        |r: &Vec<Relation>| r.len()
    );
    read!(
        "log",
        s.log(agent, ws, None, Some(2), None).unwrap(),
        |p: &Page<CommitSummary>| (
            p.items
                .iter()
                .map(|c| c.commit.message.clone())
                .collect::<Vec<_>>(),
            p.next_cursor.is_some()
        )
    );
    read!(
        "history",
        s.history(agent, ws, &first, true).unwrap(),
        |h: &Vec<RevisionEntry>| h.len()
    );
    let archive = Proposal::Archive {
        expected_revision: 1,
    };
    read!(
        "impact",
        s.impact(agent, ws, &first, archive).unwrap(),
        |r: &ImpactReport| (
            r.direct_dependents.len(),
            r.transitive_dependents.len(),
            r.proposed_validity_changes.len(),
            r.unaffected_edges.len(),
            r.unaffected_support.len(),
            r.conflicts.clone(),
            r.warnings.clone()
        )
    );
    read!(
        "record",
        s.get_memory(agent, ws, &first).unwrap(),
        |r: &MemoryRecord| (r.validity, r.rev)
    );
    read!(
        "reviewed record",
        s.get_memory_reviewed(agent, ws, &first).unwrap(),
        |r: &(MemoryRecord, memory_core::review::DependencyReview)| format!("{:?}", r.1)
    );
    read!(
        "projects",
        s.list_projects(agent, ws).unwrap(),
        |p: &Vec<Project>| p.len()
    );
    read!("tags", s.list_tags(agent, ws).unwrap(), |t: &Vec<Tag>| t
        .len());
    for (name, c) in [("context", &compiled), ("context as of", &historical)] {
        raw.push((name, format!("{} {:?}", c.text, c.commit_seq)));
        compared.push((
            name,
            format!(
                "{:?} {:?} {}",
                c.receipt
                    .items
                    .iter()
                    .map(|i| names.get(&i.memory_id).cloned())
                    .collect::<Vec<_>>(),
                c.commit_seq,
                neutral(&c.text, &names).lines().count()
            ),
        ));
    }
    let receipt = s.inspect_receipt(agent, ws, &compiled.receipt.id).unwrap();
    raw.push(("receipt", format!("{receipt:?}")));
    let replay = s.replay_context(agent, ws, &compiled.receipt.id).unwrap();
    raw.push(("replay", format!("{replay:?}")));
    compared.push(("replay", replay.fidelity.to_string()));
    // the reads really had something to show
    assert!(compiled.text.contains("lantern"), "{}", compiled.text);
    hidden.push(v.elsewhere.clone());
    Seen {
        compared,
        raw,
        hidden,
    }
}

/// The strongest form of the rule: whether the other project is full or empty makes NO difference
/// to what the agent gets: no text, identifier, count, page, score, order or cursor.
#[test]
fn no_read_of_the_engine_depends_on_another_project() {
    let (without, with) = (observe(false), observe(true));
    assert_eq!(with.hidden.len(), 5);
    for (name, text) in &with.raw {
        assert!(!text.contains(MARK), "{name} shows text: {text}");
        for id in &with.hidden {
            assert!(!text.contains(id.as_str()), "{name} shows {id}: {text}");
        }
    }
    for ((name, a), (_, b)) in without.compared.iter().zip(&with.compared) {
        assert_eq!(a, b, "{name} differs when the other project is full");
    }
    assert_eq!(without.compared.len(), with.compared.len());
}

#[test]
fn branches_and_merges_are_read_and_written_within_the_scope() {
    let v = Vault::new();
    let ws = v.ws.as_str();
    let s = &v.svc;
    let mine = v.add("mine", "lantern harbour");
    let general = v.add_to(ws, None, "general", "harbour", true);
    let text = format!("{MARK} content");
    let other = v.add_to(ws, Some(&v.elsewhere), MARK, &text, true);
    let other_two = v.add_to(ws, Some(&v.elsewhere), MARK, &text, true);
    let w = Work::new(&v, "w");
    let b = w.fork(&v.owner, "shared work");
    w.update(&v.owner, &b, &other, 1, &format!("{MARK} on the branch"));
    w.update(&v.owner, &b, &mine, 1, "lantern on the branch");
    w.relate(&v.owner, &b, RelationKind::RelatedTo, &other, &other_two);
    v.revise(&other, &format!("{MARK} on main"));
    s.grant_branch(&v.owner, ws, &b, &v.agent.id).unwrap();
    let agent = &v.agent;
    own_scope(&v);

    for id in [&other, &other_two] {
        assert!(matches!(
            s.branch_memory(agent, ws, &b, id, None),
            Err(ServiceError::NotFound)
        ));
        assert!(matches!(
            s.branch_history(agent, ws, &b, id),
            Err(ServiceError::NotFound)
        ));
    }
    let all = [
        format!("{:?}", s.branch_memories(agent, ws, &b, None).unwrap()),
        format!("{:?}", s.branch_relations(agent, ws, &b, None).unwrap()),
        format!("{:?}", s.branch_log(agent, ws, &b, None, None).unwrap()),
        format!("{:?}", s.branch_diff(agent, ws, &b, "head").is_err()),
        format!("{:?}", s.merge_preview(agent, ws, &b, None).unwrap()),
        format!("{:?}", s.prepare_merge(agent, ws, &b, None).unwrap()),
        format!("{:?}", s.merge_conflicts(agent, ws, &b, None).unwrap()),
        format!(
            "{:?}",
            s.branch_search(agent, ws, &b, &history_query("content branch"))
                .unwrap()
        ),
    ];
    for (n, text) in all.iter().enumerate() {
        assert!(!text.contains(MARK), "{n}: {text}");
        for id in [&other, &other_two, &v.elsewhere] {
            assert!(!text.contains(id.as_str()), "{n} names {id}: {text}");
        }
    }
    assert!(all[0].contains(&mine), "{}", all[0]);
    // the owner sees the conflict; the agent can neither find nor decide it
    let conflict = s.merge_conflicts(&v.owner, ws, &b, None).unwrap().remove(0);
    let decision = Decision {
        side: Side::Ours,
        value: None,
    };
    let r = s.decide_conflict(agent, ws, &b, None, &conflict.id, &conflict.basis, decision);
    assert!(matches!(r, Err(ServiceError::NotFound)), "{r:?}");
    // nor when the project went away after the service had looked
    let r = v.store.submit(WriteCommand::Branch(BranchCommand::Decide {
        workspace_id: ws.into(),
        branch_id: b.clone(),
        by: agent.id.clone(),
        pick: None,
        conflict_id: conflict.id.clone(),
        basis: conflict.basis.clone(),
        decision: Decision {
            side: Side::Ours,
            value: None,
        },
        now_us: 1,
    }));
    assert!(matches!(r, Err(StoreError::NotFound)), "{r:?}");

    // writes on the branch: not in the other project, and not on a record without a project
    let relate = |src: &str, dst: &str, kind| {
        let input = RelationInput {
            kind,
            src: src.into(),
            dst: dst.into(),
            track: Track::Revision,
        };
        s.branch_add_relation(agent, ws, &b, input, None)
    };
    let head = s.get_branch(&v.owner, ws, &b).unwrap().head_seq;
    let create = |project: Option<&str>| {
        let req = NewMemory {
            project_id: project.map(str::to_string),
            ..new("planted", "planted")
        };
        s.branch_create_memory(agent, ws, &b, req, None)
    };
    assert!(create(Some(&v.elsewhere)).is_err());
    assert!(matches!(create(None), Err(ServiceError::Forbidden(_))));
    let update = |id: &str, rev| s.branch_update_memory(agent, ws, &b, id, patch(rev, "x"), None);
    assert!(matches!(update(&other, 2), Err(ServiceError::NotFound)));
    assert!(matches!(
        update(&general, 1),
        Err(ServiceError::Forbidden(_))
    ));
    assert!(relate(&mine, &other, RelationKind::RelatedTo).is_err());
    assert!(relate(&mine, &general, RelationKind::RelatedTo).is_err());
    assert_eq!(s.get_branch(&v.owner, ws, &b).unwrap().head_seq, head);
    // what it may do: its own project, resting on a general record
    create(Some(&v.project)).unwrap();
    relate(&mine, &general, RelationKind::DependsOn).unwrap();
    update(&mine, 2).unwrap();
}

/// What the service decided before it queued a write may be over when the write runs. The commands
/// below are what the service queues; the scope, a label or the grant goes away in between.
#[test]
fn a_write_is_decided_again_in_its_transaction() {
    let v = Vault::new();
    let ws = v.ws.clone();
    let (a, b) = (v.add("a", "lantern"), v.add("b", "harbour"));
    v.relate(RelationKind::RelatedTo, &a, &b);
    let relation = v
        .svc
        .list_relations(&v.owner, &ws, Some(&a), false)
        .unwrap()
        .remove(0)
        .id;
    let body = v.svc.get_memory(&v.owner, &ws, &a).unwrap().body;
    let changed = RevisionBody {
        content: "changed in flight".into(),
        ..body.clone()
    };
    let relate = |src: &str, dst: &str, kind| {
        CommitOp::AddRelation(NewRelation {
            id: new_id("rel"),
            kind,
            src: src.into(),
            dst: dst.into(),
            src_rev: 1,
            dst_rev: 1,
            bind_revision: false,
        })
    };
    let create = || {
        CommitOp::Memory(MemoryChange::Create {
            memory_id: new_id("mem"),
            body: body.clone(),
        })
    };
    let ops = || {
        vec![
            ("create", vec![create()]),
            (
                "update",
                vec![CommitOp::Memory(MemoryChange::Update {
                    memory_id: a.clone(),
                    expected_rev: 1,
                    op: ChangeOp::Update,
                    body: changed.clone(),
                })],
            ),
            (
                "evidence",
                vec![CommitOp::AddEvidence(NewEvidence {
                    id: new_id("ev"),
                    memory_id: a.clone(),
                    memory_rev: 1,
                    kind: EvidenceKind::TestResult,
                    reference: "x".into(),
                    digest_sha256: None,
                    note: None,
                    source_kind: SourceKind::Agent,
                    state: EvidenceState::Asserted,
                    state_by: None,
                })],
            ),
            ("link", vec![relate(&a, &b, RelationKind::Supports)]),
            (
                "unlink",
                vec![CommitOp::RemoveRelation {
                    relation_id: relation.clone(),
                }],
            ),
            // one permitted step does not carry the others
            (
                "batch",
                vec![create(), relate(&a, &b, RelationKind::DependsOn)],
            ),
        ]
    };
    let submit = |ops: Vec<CommitOp>, initial_label| {
        v.store.submit(WriteCommand::Commit(CommitRequest {
            workspace_id: ws.clone(),
            principal_id: v.agent.id.clone(),
            idempotency_key: None,
            request_digest: "0".repeat(64),
            message: "in flight".into(),
            now_us: 1,
            ops,
            expect_impact: None,
            limits: memory_core::deps::DependencyLimits::default(),
            initial_label,
            operation: None,
        }))
    };
    let rows = || {
        [
            "commits",
            "memory_revisions",
            "relations",
            "evidence",
            "sharing_policy",
        ]
        .map(|t| v.sql_scalar(&format!("SELECT COUNT(*) FROM {t}")))
    };
    let refused = |why: &str| {
        let before = rows();
        for (name, ops) in ops() {
            match submit(ops, None) {
                Err(StoreError::Blocked { code, .. }) => assert!(
                    ["AUTHORIZATION_CHANGED", "PRINCIPAL_REVOKED"].contains(&code),
                    "{why}, {name}: {code}"
                ),
                other => panic!("{why}, {name}: {other:?}"),
            }
        }
        assert_eq!(rows(), before, "{why}");
    };
    scope(&v, &[]);
    refused("no project any more");
    let elsewhere = v.elsewhere.clone();
    scope(&v, &["general", &elsewhere]);
    refused("another project");
    // a scope taken away between the decision about the label and the commit
    own_scope(&v);
    let gate = memory_core::inbox::InboxReads::policy_gate(&*v.store, &ws, &v.agent.id).unwrap();
    scope(&v, &["general", &elsewhere]);
    let label = InitialLabel {
        cap: Privacy::Shareable,
        gate,
        needs_read: true,
    };
    let before = rows();
    let r = submit(vec![create()], Some(label));
    assert!(
        matches!(
            r,
            Err(StoreError::Blocked {
                code: "POLICY_CHANGED",
                ..
            })
        ),
        "{r:?}"
    );
    assert_eq!(rows(), before);
    // the label of a record it changes was narrowed
    own_scope(&v);
    v.svc
        .set_sharing(&v.owner, &ws, &a, Privacy::LocalOnly)
        .unwrap();
    let before = rows();
    for (name, ops) in ops() {
        if name != "create" {
            assert!(submit(ops, None).is_err(), "{name}");
        }
    }
    assert_eq!(rows(), before);
    v.svc
        .set_sharing(&v.owner, &ws, &a, Privacy::Shareable)
        .unwrap();
    // the grant
    let grant = |write| Grant {
        read: true,
        write,
        verify: false,
        admin: false,
    };
    let give = |write| {
        v.svc
            .set_grant(&v.owner, &ws, &v.agent.id, grant(write))
            .unwrap()
    };
    give(false);
    refused("no write grant any more");
    give(true);
    // and with everything in place the same commands succeed: the refusals were about the rights
    let n = ops().len();
    let good = ops()
        .into_iter()
        .filter(|(_, ops)| submit(ops.clone(), None).is_ok())
        .count();
    assert!(good >= 3, "{good} of {n}");
    v.svc.revoke_principal(&v.owner, &v.agent.id).unwrap();
    refused("revoked");
}

#[test]
fn a_session_lives_only_as_long_as_its_project_is_given() {
    let v = Vault::new();
    let ws = v.ws.as_str();
    let (s, agent) = (&v.svc, &v.agent);
    let here = v.project.clone();
    let id = v.add("mine", "lantern harbour compass");
    own_scope(&v);
    let session = s.create_session(agent, ws, Some(&here), "test").unwrap().id;
    // no session, and no claim of one, in a project it was not given
    let elsewhere = v.elsewhere.clone();
    let unknown = format!("{}{}", &here[..here.len() - 32], "0".repeat(32));
    let ask = |p: &str| format!("{:?}", s.create_session(agent, ws, Some(p), "t"));
    assert!(ask(&elsewhere).starts_with("Err"));
    assert_eq!(ask(&elsewhere), ask(&unknown), "like an unknown project");
    let mut other = compile_input(&session);
    other.project_id = Some(elsewhere.clone());
    assert!(s.compile_context(agent, ws, other).is_err());
    let compiled = s
        .compile_context(agent, ws, compile_input(&session))
        .unwrap();
    assert!(compiled.text.contains(&id));
    let body = CheckpointBody {
        task: "work".into(),
        decisions: vec![MemoryRef {
            memory_id: id.clone(),
            rev: 1,
        }],
        ..Default::default()
    };
    let checkpoint = |task: &str| {
        let input = CheckpointInput {
            body: CheckpointBody {
                task: task.into(),
                ..body.clone()
            },
            trigger: CheckpointTrigger::Manual,
            privacy: None,
        };
        s.create_checkpoint(agent, ws, &session, input)
    };
    let saved = checkpoint("work").unwrap().0.id;

    // an event accepted while the project was given, processed after it was taken away
    let event = |key: &str, session: Option<&str>, project: Option<&str>| EventInput {
        protocol: PROTOCOL.into(),
        idempotency_key: key.into(),
        event_type: EventType::UserMessageCaptured,
        session_id: session.map(str::to_string),
        project_id: project.map(str::to_string),
        client_type: "test".into(),
        client_version: None,
        event_ts: None,
        source_kind: "mcp".into(),
        source_ref: "t".into(),
        source_offset: None,
        privacy: None,
        payload: serde_json::json!({"candidates": [{"key": "k", "title": "late", "content": "late"}]}),
    };
    let accepted = s
        .submit_events(agent, ws, vec![event("one", Some(&session), Some(&here))])
        .unwrap()
        .remove(0)
        .event_id;
    // a batch with one foreign project is refused as a whole
    let batch = vec![
        event("two", None, Some(&here)),
        event("three", None, Some(&elsewhere)),
    ];
    assert!(s.submit_events(agent, ws, batch).is_err());
    assert_eq!(v.sql_scalar("SELECT COUNT(*) FROM events"), 1);
    // and one that would write a record of no project
    assert!(matches!(
        s.submit_events(agent, ws, vec![event("four", None, None)]),
        Err(ServiceError::Forbidden(_))
    ));

    scope(&v, &["general", &elsewhere]);
    let head = main_head(&v);
    let report = s.process_pending(Some(ws), 10).unwrap();
    assert_eq!((report.committed, report.quarantined), (0, 1), "{report:?}");
    assert_eq!(main_head(&v), head);
    // nothing is lost: the owner sees the event and may retry it when the project is given again
    let kept = s.get_event(&v.owner, ws, &accepted).unwrap();
    assert_eq!(kept.state, EventState::Quarantined);
    assert!(kept.payload.is_some());

    // as if it had never been there: no other error may tell that it was
    let gone = |r: String| assert!(r.starts_with("Err(NotFound"), "{r}");
    gone(format!("{:?}", s.get_session(agent, ws, &session)));
    gone(format!("{:?}", s.resume_session(agent, ws, &session)));
    gone(format!("{:?}", s.get_checkpoint(agent, ws, &saved)));
    gone(format!("{:?}", s.handoff(agent, ws, &saved, None)));
    gone(format!("{:?}", s.get_event(agent, ws, &accepted)));
    gone(format!("{:?}", checkpoint("again")));
    let receipt = &compiled.receipt.id;
    gone(format!("{:?}", s.inspect_receipt(agent, ws, receipt)));
    gone(format!("{:?}", s.replay_context(agent, ws, receipt)));
    let again = s.compile_context(agent, ws, compile_input(&session));
    gone(format!("{again:?}"));
    for (what, n) in [
        ("sessions", s.list_sessions(agent, ws, None).unwrap().len()),
        (
            "events",
            s.list_events(agent, ws, None, None).unwrap().len(),
        ),
        (
            "checkpoints",
            s.list_checkpoints(agent, ws, None, None, None)
                .unwrap()
                .len(),
        ),
    ] {
        assert_eq!(n, 0, "{what}");
    }
    // the owner keeps all of it, and giving the project back restores the agent's access
    assert_eq!(s.list_sessions(&v.owner, ws, None).unwrap().len(), 1);
    own_scope(&v);
    s.get_session(agent, ws, &session).unwrap();
    s.get_checkpoint(agent, ws, &saved).unwrap();
    s.resolve_quarantine(&v.owner, ws, &accepted, true).unwrap();
    assert_eq!(s.process_pending(Some(ws), 10).unwrap().committed, 1);
}

/// What the writer checks for sessions and events themselves, past the service.
#[test]
fn sessions_and_events_are_decided_again_in_their_transaction() {
    use memory_core::inbox::M3Command;
    let v = Vault::new();
    let ws = v.ws.clone();
    own_scope(&v);
    let session = v
        .svc
        .create_session(&v.agent, &ws, Some(&v.project), "test")
        .unwrap();
    scope(&v, &["general"]);
    let blocked = |c: M3Command| {
        let r = v.store.submit(WriteCommand::M3(Box::new(c)));
        assert!(
            matches!(
                r,
                Err(StoreError::Blocked {
                    code: "AUTHORIZATION_CHANGED",
                    ..
                })
            ),
            "{r:?}"
        );
    };
    let mut second = session.clone();
    second.id = new_id("ses");
    blocked(M3Command::CreateSession(second, None, Quotas::default()));
    blocked(M3Command::UpdateSession {
        workspace_id: ws.clone(),
        session_id: session.id.clone(),
        state: Some(SessionState::Active),
        new_epoch: true,
        now_us: 2,
    });
    assert_eq!(v.sql_scalar("SELECT COUNT(*) FROM sessions"), 1);
    // a session without a project needs a principal that still exists and still may write
    let own = v.svc.create_session(&v.agent, &ws, None, "test").unwrap();
    v.svc.revoke_principal(&v.owner, &v.agent.id).unwrap();
    let r = v
        .store
        .submit(WriteCommand::M3(Box::new(M3Command::UpdateSession {
            workspace_id: ws.clone(),
            session_id: own.id,
            state: None,
            new_epoch: true,
            now_us: 3,
        })));
    assert!(
        matches!(&r, Err(StoreError::Blocked { code, .. }) if *code == "PRINCIPAL_REVOKED"),
        "{r:?}"
    );
}

/// Free text an agent leaves outside any project may come from any project it works in.
#[test]
fn a_checkpoint_without_a_project_carries_nothing_between_projects() {
    let v = Vault::new();
    let ws = v.ws.as_str();
    let s = &v.svc;
    let made = s
        .create_principal(&v.owner, "other-tool", PrincipalKind::Agent, false)
        .unwrap();
    let grant = Grant {
        read: true,
        write: true,
        verify: false,
        admin: false,
    };
    s.set_grant(&v.owner, ws, &made.principal.id, grant)
        .unwrap();
    let other = s.authenticate(&made.token).unwrap();
    let elsewhere = v.elsewhere.clone();
    let give = |list: &[&str]| {
        s.set_binding(&v.owner, ws, &other.id, "external", Some(list))
            .unwrap()
    };
    own_scope(&v);
    s.set_provider(&v.owner, ws, "external", "trusted").unwrap();
    let session = s.create_session(&v.agent, ws, None, "t").unwrap().id;
    let input = CheckpointInput {
        body: CheckpointBody {
            task: MARK.into(),
            remaining: vec![MARK.into()],
            ..Default::default()
        },
        trigger: CheckpointTrigger::AgentInitiated,
        privacy: None,
    };
    let id = s
        .create_checkpoint(&v.agent, ws, &session, input)
        .unwrap()
        .0
        .id;
    let seen = |p: &Principal| {
        let listed = s.list_checkpoints(p, ws, None, None, None).unwrap().len();
        let got = s.get_checkpoint(p, ws, &id).is_ok();
        let handed = s.handoff(p, ws, &id, None).is_ok();
        let latest = s.resumable_checkpoints(p, ws, None);
        let latest = format!("{latest:?}").contains(MARK);
        (listed, got, handed, latest)
    };
    give(&["general", &elsewhere]);
    assert_eq!(seen(&other), (0, false, false, false));
    // its author and a reader of the whole workspace
    assert_eq!(seen(&v.agent), (1, true, true, true));
    give(&["*"]);
    assert_eq!(seen(&other), (1, true, true, true));
}

/// Nothing leaves the machine through an agent bound `local`, so no label stops it: its projects do.
#[test]
fn a_local_agent_is_held_by_its_projects_too() {
    let v = Vault::new();
    let ws = v.ws.as_str();
    let mine = v.add_to(ws, Some(&v.project), "mine", "lantern", false);
    let other = v.add_to(ws, Some(&v.elsewhere), MARK, "lantern", false);
    let here = v.project.clone();
    v.svc
        .set_binding(&v.owner, ws, &v.agent.id, "local", Some(&[&here]))
        .unwrap();
    v.svc.get_memory(&v.agent, ws, &mine).unwrap();
    let r = v.svc.get_memory(&v.agent, ws, &other);
    assert!(matches!(r, Err(ServiceError::NotFound)), "{r:?}");
    let listed = v
        .svc
        .list_memories(&v.agent, ws, None, None, None, None)
        .unwrap();
    let found = v
        .svc
        .search(&v.agent, ws, "lantern", None, None, None)
        .unwrap();
    let log = v.svc.log(&v.agent, ws, None, None, None).unwrap();
    for text in [
        format!("{listed:?}"),
        format!("{found:?}"),
        format!("{log:?}"),
    ] {
        assert!(!text.contains(MARK) && !text.contains(&other), "{text}");
    }
    assert_eq!((listed.items.len(), found.items.len()), (1, 1));
    let r = v
        .svc
        .update_memory(&v.agent, ws, &other, patch(1, "changed"), None);
    assert!(matches!(r, Err(ServiceError::NotFound)), "{r:?}");
}

/// The query and the compiler decide by themselves, not only because the gate stands behind or
/// before them.
#[test]
fn the_list_query_and_the_compiler_hold_the_scope_on_their_own() {
    use memory_core::context::{CompileSpec, DepLink, Destination, Priorities, Snapshot, select};
    use memory_core::inbox::InboxReads;
    use memory_core::scope::ProjectAccess;
    let v = Vault::new();
    let ws = v.ws.as_str();
    let (project, elsewhere) = (v.project.clone(), v.elsewhere.clone());
    let mine = v.add_to(ws, Some(&project), "mine", "lantern", true);
    let leaning = v.add_to(ws, Some(&project), "leaning", "lantern", true);
    let general = v.add_to(ws, None, "general", "lantern", true);
    let other = v.add_to(ws, Some(&elsewhere), "other", "lantern", true);
    let only = |general| ProjectAccess::Only {
        projects: [project.clone()].into_iter().collect(),
        general,
    };
    let sorted = |list: &[&String]| {
        let mut l: Vec<String> = list.iter().map(|s| s.to_string()).collect();
        l.sort();
        l
    };
    let listed = |access| {
        let q = ListQuery {
            project_id: None,
            access,
            status: None,
            validity: ValidityFilter::Any,
            limit: 50,
            after: None,
        };
        let found = v.store.list_memories(ws, &q).unwrap();
        sorted(&found.iter().map(|r| &r.id).collect::<Vec<_>>())
    };
    assert_eq!(listed(only(false)), sorted(&[&mine, &leaning]));
    assert_eq!(listed(only(true)), sorted(&[&mine, &leaning, &general]));
    assert_eq!(listed(ProjectAccess::All).len(), 4);

    // a snapshot that holds more than the reader may have
    let mut snap = Snapshot {
        policy: v.store.sharing_policy(ws).unwrap(),
        dependencies: vec![DepLink {
            src: leaning.clone(),
            dst: other.clone(),
            kind: RelationKind::DependsOn,
        }],
        ..Default::default()
    };
    for id in [&mine, &leaning, &general, &other] {
        let mut r = v.svc.get_memory(&v.owner, ws, id).unwrap();
        r.body.pinned = true;
        snap.records.insert(id.clone(), r);
    }
    let selected = |access| {
        let spec = CompileSpec {
            profile: Profile::Detailed,
            project_id: Some(project.clone()),
            destination: Destination::Local,
            access,
            budget_tokens: 4000,
            max_bytes: 100_000,
            include_historical: true,
            priorities: Priorities::default(),
        };
        format!("{:?}", select(&spec, &snap).unwrap())
    };
    let narrow = selected(only(false));
    assert!(narrow.contains(&mine), "{narrow}");
    assert!(
        !narrow.contains(&general) && !narrow.contains(&other),
        "{narrow}"
    );
    let wider = selected(only(true));
    assert!(
        wider.contains(&general) && !wider.contains(&other),
        "{wider}"
    );
}

/// A tag and its message reach everybody who sees the commit.
#[test]
fn a_limited_agent_tags_only_commits_of_its_projects() {
    let v = Vault::new();
    let ws = v.ws.as_str();
    let mine = v.add("mine", "lantern");
    let general = v.add_to(ws, None, "general", "harbour", true);
    v.relate(RelationKind::DependsOn, &mine, &general);
    own_scope(&v);
    let commit = |id: &str| {
        v.svc.history(&v.owner, ws, id, true).unwrap()[0]
            .commit
            .commit_id
            .clone()
    };
    let head = v.svc.show_commit(&v.owner, ws, "head").unwrap();
    let tag = |name: &str, at: &str| {
        v.svc
            .create_tag(&v.agent, ws, name, Some(at), Some(MARK.into()))
    };
    assert!(tag("a", &commit(&general)).is_err());
    assert!(!format!("{:?}", v.svc.list_tags(&v.owner, ws)).contains(MARK));
    tag("b", &commit(&mine)).unwrap();
    // the link belongs to its source
    tag("c", &head.commit.commit_id).unwrap();
}

#[test]
fn a_hidden_project_is_named_like_an_unknown_one_by_the_inner_searches() {
    let v = Vault::new();
    let ws = v.ws.as_str();
    v.add("mine", "lantern");
    v.index();
    own_scope(&v);
    let unknown = format!(
        "{}{}",
        &v.elsewhere[..v.elsewhere.len() - 32],
        "0".repeat(32)
    );
    let ask = |project: &str| {
        let dense = v.svc.search_dense(
            &v.agent,
            ws,
            QUERY,
            Some(project),
            None,
            None,
            &v.query,
            DenseOptions::default(),
        );
        let fused = v.svc.search_fused(
            &v.agent,
            ws,
            QUERY,
            Some(project),
            None,
            &v.query,
            FusionOptions::default(),
        );
        assert!(dense.is_err() && fused.is_err());
        format!("{dense:?} {fused:?}")
    };
    assert_eq!(ask(&v.elsewhere), ask(&unknown));
}

#[test]
fn an_agent_never_decides_about_rights() {
    let v = Vault::new();
    let ws = v.ws.as_str();
    // even with every grant of the workspace
    v.svc
        .set_grant(&v.owner, ws, &v.agent.id, Grant::FULL)
        .unwrap();
    own_scope(&v);
    let id = v.agent.id.as_str();
    let r = [
        format!(
            "{:?}",
            v.svc
                .set_binding(&v.agent, ws, id, "external", Some(&["*"]))
        ),
        format!("{:?}", v.svc.set_provider(&v.agent, ws, "p", "trusted")),
        format!(
            "{:?}",
            v.svc
                .set_default_sharing(&v.agent, ws, id, Privacy::Shareable)
        ),
        format!("{:?}", v.svc.set_grant(&v.agent, ws, id, Grant::FULL)),
        format!("{:?}", v.svc.sharing_policy(&v.agent, ws)),
        format!("{:?}", v.svc.create_project(&v.agent, ws, "elsewhere")),
    ];
    for x in &r {
        assert!(x.contains("Forbidden"), "{x}");
    }
}
