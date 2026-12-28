//! R3 (ADR-0067): what a restore may never bring back, and how a failed or killed one is repeated.
//! Synthetic vaults in temporary directories only.

mod branch_common;
mod dense_common;
use branch_common::{Work, new};
use dense_common::Vault;

use memory_core::context::Profile;
use memory_core::event::*;
use memory_core::model::*;
use memory_core::*;
use memory_storage::anchor::{self, AnchorFault, inject_anchor_fault};
use memory_storage::vault::{
    RestoreStep, Restored, inject_restore_hook, refuse_interrupted_restore,
};
use memory_storage::{
    InitOptions, RESTORE_MARKER, RestoreRequest, SqliteStore, StoreOptions, VaultConfig,
    VaultPaths, backup_database, lineage, restore_protected,
};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Duration;
use tempfile::TempDir;

const MARK: &str = "lantern harbour compass";

fn backup(v: &Vault, name: &str) -> PathBuf {
    let paths = VaultPaths::new(v.dir.path());
    let to = paths.backups().join(name);
    backup_database(&paths.db(), &to, Duration::from_secs(5)).unwrap();
    to
}

fn restore(from: &Path, target: &Path, live: &Path) -> Result<Restored, StoreError> {
    let request = RestoreRequest {
        backup: from,
        target,
        live_vault: live,
        ledger: None,
    };
    restore_protected(&request, &InitOptions::default()).map(|r| r.0)
}

/// A restored vault opened by its owner, with the workspace and the agent of the vault it is of.
struct Copy {
    dir: PathBuf,
    store: Arc<SqliteStore>,
    s: MemoryService<SqliteStore>,
    owner: Principal,
}

fn open(dir: &Path, owner_token: &str) -> Copy {
    let cfg = VaultConfig::default();
    let store = Arc::new(SqliteStore::open(StoreOptions::new(dir, &cfg).unwrap()).unwrap());
    let limits = Limits::default();
    let s = MemoryService::new(store.clone(), limits, cfg.search_config().unwrap());
    let owner = s.authenticate(owner_token).unwrap();
    Copy {
        dir: dir.into(),
        store,
        s,
        owner,
    }
}

fn sql(dir: &Path, query: &str) -> i64 {
    let c = rusqlite::Connection::open(VaultPaths::new(dir).db()).unwrap();
    c.query_row(query, [], |r| r.get(0)).unwrap()
}

fn compile(session: &str) -> CompileInput {
    CompileInput {
        session_id: session.into(),
        query: Some(MARK.into()),
        project_id: None,
        profile: Profile::Detailed,
        budget_tokens: Some(2000),
        max_bytes: None,
        destination: None,
        include_historical: true,
        base_context_id: None,
    }
}

const FULL: Grant = Grant {
    read: true,
    write: true,
    verify: false,
    admin: false,
};

/// Everything an owner can open to an agent, open at the moment of the backup.
struct Open {
    v: Vault,
    token: String,
    memory: String,
    branch: String,
    branch_memory: String,
    session: String,
    checkpoint: String,
    event: String,
    backup: PathBuf,
}

fn all_open() -> Open {
    let v = Vault::new();
    let (s, ws) = (&v.svc, v.ws.as_str());
    let token = s.rotate_token(&v.owner, &v.agent.id).unwrap().token;
    s.set_provider(&v.owner, ws, "external", "trusted").unwrap();
    s.set_default_sharing(&v.owner, ws, &v.agent.id, Privacy::Shareable)
        .unwrap();
    let memory = v.add(MARK, MARK);
    let w = Work::new(&v, "w");
    let branch = w.fork(&v.owner, "work");
    s.grant_branch(&v.owner, ws, &branch, &v.agent.id).unwrap();
    let on_branch = NewMemory {
        project_id: Some(v.project.clone()),
        ..new("branch only", MARK)
    };
    let branch_memory = s
        .branch_create_memory(&v.agent, ws, &branch, on_branch, None)
        .unwrap()
        .memory_id
        .unwrap();
    let project = v.project.clone();
    let session = s
        .create_session(&v.agent, ws, Some(&project), "test")
        .unwrap()
        .id;
    let input = CheckpointInput {
        body: CheckpointBody {
            task: MARK.into(),
            remaining: vec![MARK.into()],
            ..Default::default()
        },
        trigger: CheckpointTrigger::AgentInitiated,
        privacy: None,
    };
    let checkpoint = s
        .create_checkpoint(&v.agent, ws, &session, input)
        .unwrap()
        .0
        .id;
    let event = EventInput {
        protocol: PROTOCOL.into(),
        idempotency_key: "one".into(),
        event_type: EventType::UserMessageCaptured,
        session_id: Some(session.clone()),
        project_id: Some(project),
        client_type: "test".into(),
        client_version: None,
        event_ts: None,
        source_kind: "mcp".into(),
        source_ref: "t".into(),
        source_offset: None,
        privacy: None,
        payload: serde_json::json!({"candidates": [{"key": "k", "title": "late", "content": "late"}]}),
    };
    let event = s
        .submit_events(&v.agent, ws, vec![event])
        .unwrap()
        .remove(0)
        .event_id;
    let backup = backup(&v, "open.kwbackup");
    Open {
        v,
        token,
        memory,
        branch,
        branch_memory,
        session,
        checkpoint,
        event,
        backup,
    }
}

/// The owner connects the agent again and gives it back exactly one thing: its project.
fn connect_again(o: &Open, c: &Copy) -> Principal {
    let ws = o.v.ws.as_str();
    let id = &o.v.agent.id;
    let token = c.s.rotate_token(&c.owner, id).unwrap().token;
    let agent = c.s.authenticate(&token).unwrap();
    c.s.set_grant(&c.owner, ws, id, FULL).unwrap();
    c.s.set_provider(&c.owner, ws, "external", "trusted")
        .unwrap();
    c.s.set_binding(&c.owner, ws, id, "external", Some(&[&o.v.project]))
        .unwrap();
    agent
}

#[test]
fn a_restore_closes_every_way_of_an_agent_and_keeps_the_data_for_the_owner() {
    let o = all_open();
    let ws = o.v.ws.as_str();
    let id = &o.v.agent.id;
    let t = TempDir::new().unwrap();
    let r = restore(&o.backup, &t.path().join("r"), o.v.dir.path()).unwrap();
    let c = open(&r.paths.dir, &r.owner_token);
    assert!(c.s.authenticate(&o.token).is_err(), "the old token is dead");

    // a new token alone opens nothing at all
    let token = c.s.rotate_token(&c.owner, id).unwrap().token;
    let agent = c.s.authenticate(&token).unwrap();
    assert!(c.s.search(&agent, ws, MARK, None, None, None).is_err());
    assert!(c.s.get_memory(&agent, ws, &o.memory).is_err());
    assert!(c.s.get_session(&agent, ws, &o.session).is_err());
    assert!(c.s.get_checkpoint(&agent, ws, &o.checkpoint).is_err());
    assert!(
        c.s.compile_context(&agent, ws, compile(&o.session))
            .is_err()
    );
    assert!(
        c.s.branch_memory(&agent, ws, &o.branch, &o.branch_memory, None)
            .is_err()
    );
    let policy = c.s.sharing_policy(&c.owner, ws).unwrap();
    assert_eq!(policy.bindings[id], "none");
    assert_eq!(policy.project_scopes[id], scope::ProjectAccess::none());
    assert_eq!(policy.providers["external"], "none");
    assert!(policy.labels.values().all(|l| *l == Privacy::LocalOnly));

    // the owner has everything, the history of the decisions included
    assert_eq!(
        c.s.get_memory(&c.owner, ws, &o.memory)
            .unwrap()
            .body
            .content,
        MARK
    );
    c.s.get_checkpoint(&c.owner, ws, &o.checkpoint).unwrap();
    c.s.branch_memory(&c.owner, ws, &o.branch, &o.branch_memory, None)
        .unwrap();
    assert!(
        sql(
            &c.dir,
            "SELECT COUNT(*) FROM sharing_policy WHERE value = 'shareable'"
        ) >= 2
    );
}

#[test]
fn the_project_given_back_brings_no_earlier_sharing_with_it() {
    let o = all_open();
    let ws = o.v.ws.as_str();
    let t = TempDir::new().unwrap();
    let r = restore(&o.backup, &t.path().join("r"), o.v.dir.path()).unwrap();
    let c = open(&r.paths.dir, &r.owner_token);
    let agent = connect_again(&o, &c);
    let hidden = |what: &str, text: String| assert!(!text.contains(MARK), "{what}: {text}");
    hidden(
        "get",
        format!("{:?}", c.s.get_memory(&agent, ws, &o.memory)),
    );
    let found = c.s.search(&agent, ws, MARK, None, None, None).unwrap();
    assert!(found.items.is_empty(), "{found:?}");
    let session =
        c.s.create_session(&agent, ws, Some(&o.v.project), "t")
            .unwrap();
    let context =
        c.s.compile_context(&agent, ws, compile(&session.id))
            .unwrap();
    assert!(!context.text.contains(&o.memory), "{}", context.text);
    // the branch is asked for again too, and its texts were written under labels of before
    assert!(c.s.get_branch(&agent, ws, &o.branch).is_err());
    c.s.grant_branch(&c.owner, ws, &o.branch, &agent.id)
        .unwrap();
    let b =
        c.s.branch_memory(&agent, ws, &o.branch, &o.branch_memory, None);
    assert!(b.is_err(), "{b:?}");

    // another tool of the owner does not read what this one left for it before
    let made =
        c.s.create_principal(&c.owner, "second", PrincipalKind::Agent, false)
            .unwrap();
    let second = c.s.authenticate(&made.token).unwrap();
    c.s.set_grant(&c.owner, ws, &second.id, FULL).unwrap();
    c.s.set_binding(&c.owner, ws, &second.id, "external", Some(&[&o.v.project]))
        .unwrap();
    assert!(c.s.get_checkpoint(&second, ws, &o.checkpoint).is_err());
    assert!(
        c.s.list_checkpoints(&second, ws, None, None, None)
            .unwrap()
            .is_empty()
    );
    hidden(
        "resumable",
        format!("{:?}", c.s.resumable_checkpoints(&second, ws, None)),
    );

    // sharing decided now counts, for the old record and for a new checkpoint
    c.s.set_sharing(&c.owner, ws, &o.memory, Privacy::Shareable)
        .unwrap();
    assert_eq!(
        c.s.get_memory(&agent, ws, &o.memory).unwrap().body.content,
        MARK
    );
    let input = CheckpointInput {
        body: CheckpointBody {
            task: "after".into(),
            remaining: vec!["after".into()],
            ..Default::default()
        },
        trigger: CheckpointTrigger::AgentInitiated,
        privacy: None,
    };
    let after =
        c.s.create_checkpoint(&agent, ws, &session.id, input)
            .unwrap()
            .0;
    c.s.get_checkpoint(&second, ws, &after.id).unwrap();
}

#[test]
fn a_merge_after_the_restore_publishes_no_earlier_label() {
    let o = all_open();
    let ws = o.v.ws.as_str();
    let t = TempDir::new().unwrap();
    let r = restore(&o.backup, &t.path().join("r"), o.v.dir.path()).unwrap();
    let c = open(&r.paths.dir, &r.owner_token);
    let agent = connect_again(&o, &c);
    // even with the default of new records open again
    c.s.set_default_sharing(&c.owner, ws, &agent.id, Privacy::Shareable)
        .unwrap();
    let plan = c.s.prepare_merge(&c.owner, ws, &o.branch, None).unwrap();
    c.s.apply_merge(
        &c.owner,
        ws,
        &o.branch,
        None,
        plan.token.as_deref().unwrap(),
        None,
        None,
    )
    .unwrap();
    c.s.get_memory(&c.owner, ws, &o.branch_memory).unwrap();
    assert!(c.s.get_memory(&agent, ws, &o.branch_memory).is_err());
}

#[test]
fn what_waited_in_the_backup_waits_for_the_owner() {
    let o = all_open();
    let ws = o.v.ws.as_str();
    let t = TempDir::new().unwrap();
    let r = restore(&o.backup, &t.path().join("r"), o.v.dir.path()).unwrap();
    let c = open(&r.paths.dir, &r.owner_token);
    // nothing is processed on its own, not even when the agent is connected first
    connect_again(&o, &c);
    let report = c.s.process_pending(None, 100).unwrap();
    assert_eq!((report.claimed, report.committed), (0, 0), "{report:?}");
    let kept = c.s.get_event(&c.owner, ws, &o.event).unwrap();
    assert_eq!(kept.state, EventState::Quarantined);
    assert!(kept.payload.is_some(), "kept, not discarded");
    let session = c.s.get_session(&c.owner, ws, &o.session).unwrap();
    assert_eq!(session.state, SessionState::Interrupted);
    c.s.resolve_quarantine(&c.owner, ws, &o.event, true)
        .unwrap();
    assert_eq!(c.s.process_pending(None, 100).unwrap().committed, 1);
}

#[test]
fn a_revoked_principal_stays_revoked() {
    let o = all_open();
    let s = &o.v.svc;
    let person = s
        .create_principal(&o.v.owner, "person", PrincipalKind::User, false)
        .unwrap()
        .principal;
    let ws = o.v.ws.as_str();
    s.set_grant(
        &o.v.owner,
        ws,
        &person.id,
        Grant {
            verify: true,
            ..FULL
        },
    )
    .unwrap();
    let from = backup(&o.v, "later.kwbackup");
    s.revoke_principal(&o.v.owner, &o.v.agent.id).unwrap();
    s.set_grant(
        &o.v.owner,
        ws,
        &person.id,
        Grant {
            write: false,
            ..FULL
        },
    )
    .unwrap();
    let t = TempDir::new().unwrap();
    let r = restore(&from, &t.path().join("r"), o.v.dir.path()).unwrap();
    let c = open(&r.paths.dir, &r.owner_token);
    assert!(c.s.rotate_token(&c.owner, &o.v.agent.id).is_err());
    // a person keeps what the person still has, and nothing that was taken away
    let token = c.s.rotate_token(&c.owner, &person.id).unwrap().token;
    let person = c.s.authenticate(&token).unwrap();
    c.s.get_memory(&person, ws, &o.memory).unwrap();
    assert!(c.s.create_memory(&person, ws, new("x", "x"), None).is_err());
    assert!(
        c.s.set_sharing(&person, ws, &o.memory, Privacy::Shareable)
            .is_err()
    );
}

#[test]
fn a_revocation_between_the_restore_and_the_adoption_counts() {
    let o = all_open();
    let ws = o.v.ws.as_str();
    let t = TempDir::new().unwrap();
    let r = restore(&o.backup, &t.path().join("r"), o.v.dir.path()).unwrap();
    // the owner opens the copy before it is the vault in use, and revokes the agent in the other
    let c = open(&r.paths.dir, &r.owner_token);
    let agent = connect_again(&o, &c);
    c.s.set_sharing(&c.owner, ws, &o.memory, Privacy::Shareable)
        .unwrap();
    c.s.get_memory(&agent, ws, &o.memory).unwrap();
    o.v.svc.revoke_principal(&o.v.owner, &agent.id).unwrap();
    o.v.store.close();
    c.store.close();
    lineage::adopt(&c.dir, o.v.dir.path()).unwrap();
    let c = open(&r.paths.dir, &r.owner_token);
    assert!(c.s.rotate_token(&c.owner, &agent.id).is_err());
    let policy = c.s.sharing_policy(&c.owner, ws).unwrap();
    assert_eq!(policy.bindings[&agent.id], "none");
    assert_eq!(policy.labels[&o.memory], Privacy::LocalOnly);
    c.s.get_memory(&c.owner, ws, &o.memory).unwrap();
}

#[test]
fn an_adoption_that_stops_anywhere_leaves_no_agent_open() {
    for fault in [
        AnchorFault::AdoptAfterPrepared,
        AnchorFault::AdoptBeforeAuthority,
        AnchorFault::AdoptAfterAuthority,
    ] {
        let o = all_open();
        let ws = o.v.ws.as_str();
        let t = TempDir::new().unwrap();
        let r = restore(&o.backup, &t.path().join("r"), o.v.dir.path()).unwrap();
        let c = open(&r.paths.dir, &r.owner_token);
        let agent = connect_again(&o, &c);
        o.v.svc.revoke_principal(&o.v.owner, &agent.id).unwrap();
        o.v.store.close();
        c.store.close();
        inject_anchor_fault(&c.dir, Some(fault));
        assert!(lineage::adopt(&c.dir, o.v.dir.path()).is_err());
        // whichever of the two is in use now, a repeat ends with the restored one, closed
        lineage::adopt(&c.dir, o.v.dir.path()).unwrap();
        assert!(anchor::status(&c.dir).unwrap().refusal(true).is_none());
        let c = open(&c.dir, &r.owner_token);
        assert!(c.s.rotate_token(&c.owner, &agent.id).is_err(), "{fault:?}");
        assert_eq!(
            c.s.sharing_policy(&c.owner, ws).unwrap().bindings[&agent.id],
            "none"
        );
    }
}

/// A checkpoint of one tool in the copy, meant for other tools, does not outlive the adoption either:
/// also if the adoption was interrupted and the copy was used in between.
#[test]
fn a_checkpoint_from_before_the_adoption_is_shared_with_nobody_after_it() {
    for interrupted in [false, true] {
        let o = all_open();
        let ws = o.v.ws.as_str();
        let t = TempDir::new().unwrap();
        let r = restore(&o.backup, &t.path().join("r"), o.v.dir.path()).unwrap();
        o.v.store.close();
        let checkpoint = |c: &Copy, agent: &Principal| {
            let input = CheckpointInput {
                body: CheckpointBody {
                    task: MARK.into(),
                    remaining: vec![MARK.into()],
                    ..Default::default()
                },
                trigger: CheckpointTrigger::AgentInitiated,
                privacy: None,
            };
            let project = Some(o.v.project.as_str());
            let session = c.s.create_session(agent, ws, project, "test").unwrap().id;
            let made = c.s.create_checkpoint(agent, ws, &session, input).unwrap().0;
            assert_ne!(made.privacy, Privacy::LocalOnly);
            made.id
        };
        if interrupted {
            inject_anchor_fault(&r.paths.dir, Some(AnchorFault::AdoptBeforeAuthority));
            assert!(lineage::adopt(&r.paths.dir, o.v.dir.path()).is_err());
        }
        let c = open(&r.paths.dir, &r.owner_token);
        let earlier = checkpoint(&c, &connect_again(&o, &c));
        c.store.close();
        lineage::adopt(&c.dir, o.v.dir.path()).unwrap();

        let c = open(&c.dir, &r.owner_token);
        let first = connect_again(&o, &c);
        let made =
            c.s.create_principal(&c.owner, "second", PrincipalKind::Agent, false);
        let second = made.unwrap().principal;
        c.s.set_grant(&c.owner, ws, &second.id, FULL).unwrap();
        let project: &[&str] = &[&o.v.project];
        c.s.set_binding(&c.owner, ws, &second.id, "external", Some(project))
            .unwrap();
        assert!(
            c.s.get_checkpoint(&second, ws, &earlier).is_err(),
            "{interrupted}"
        );
        c.s.get_checkpoint(&c.owner, ws, &earlier).unwrap();
        // one that is made now is shared as the owner decided now
        let new = checkpoint(&c, &first);
        c.s.get_checkpoint(&second, ws, &new).unwrap();
    }
}

/// Of the administrators the one goes on whom nobody revoked. Only if none is left it is a revoked
/// one, so that the data stays reachable.
#[test]
fn a_revoked_administrator_does_not_come_back_as_the_owner() {
    let disabled = |dir: &Path, id: &str| {
        sql(
            dir,
            &format!("SELECT disabled_at_us IS NOT NULL FROM principals WHERE id = '{id}'"),
        ) == 1
    };
    let t = TempDir::new().unwrap();
    for before_the_backup in [false, true] {
        let v = Vault::new();
        let made = v
            .svc
            .create_principal(&v.owner, "other", PrincipalKind::User, true);
        let other = made.unwrap().principal;
        if before_the_backup {
            v.svc.revoke_principal(&other, &v.owner.id).unwrap();
        }
        let from = backup(&v, "b.kwbackup");
        if !before_the_backup {
            v.svc.revoke_principal(&other, &v.owner.id).unwrap();
        }
        let target = t.path().join(format!("a{before_the_backup}"));
        let r = restore(&from, &target, v.dir.path()).unwrap();
        assert_eq!(open(&target, &r.owner_token).owner.id, other.id);
        assert!(disabled(&target, &v.owner.id));
    }
    // the only administrator of the backup was revoked since
    let v = Vault::new();
    let from = backup(&v, "b.kwbackup");
    let made = v
        .svc
        .create_principal(&v.owner, "later", PrincipalKind::User, true);
    v.svc
        .revoke_principal(&made.unwrap().principal, &v.owner.id)
        .unwrap();
    let target = t.path().join("only");
    let r = restore(&from, &target, v.dir.path()).unwrap();
    assert_eq!(open(&target, &r.owner_token).owner.id, v.owner.id);
}

// ------------------------------------------------------------------------ failure and recovery

const STEPS: [RestoreStep; 8] = [
    RestoreStep::Reserved,
    RestoreStep::Verified,
    RestoreStep::Copied,
    RestoreStep::Rewritten,
    RestoreStep::Committed,
    RestoreStep::Recorded,
    RestoreStep::Complete,
    RestoreStep::Anchored,
];

/// The vault in use works as before, for its owner and for the agent it is open to.
fn in_use(o: &Open) {
    let ws = o.v.ws.as_str();
    let s = &o.v.svc;
    let agent = s.authenticate(&o.token).unwrap();
    s.get_memory(&agent, ws, &o.memory).unwrap();
    s.create_memory(&o.v.owner, ws, new("more", "more"), None)
        .unwrap();
    let a = anchor::status(o.v.dir.path()).unwrap();
    assert!(a.refusal(true).is_none(), "{a:?}");
}

/// A finished restore: complete for its owner, closed to the agent.
fn finished(o: &Open, r: &Restored) {
    let ws = o.v.ws.as_str();
    let c = open(&r.paths.dir, &r.owner_token);
    c.s.get_memory(&c.owner, ws, &o.memory).unwrap();
    assert!(c.s.authenticate(&o.token).is_err());
    let policy = c.s.sharing_policy(&c.owner, ws).unwrap();
    assert_eq!(policy.bindings[&o.v.agent.id], "none");
    c.store.close();
}

fn anchors(o: &Open) -> usize {
    let id = anchor::status(o.v.dir.path()).unwrap().identity.unwrap();
    let file = anchor::anchor_path(
        &anchor::default_root().unwrap(),
        &id.vault_id,
        &id.lineage_id,
    );
    let dir = std::fs::read_dir(file.parent().unwrap()).unwrap();
    dir.flatten()
        .filter(|e| e.file_name().to_string_lossy().ends_with(".anchor.json"))
        .count()
}

#[test]
fn a_restore_that_fails_at_any_step_changes_nothing_and_can_be_repeated() {
    let o = all_open();
    let t = TempDir::new().unwrap();
    for step in STEPS {
        let target = t.path().join(format!("{step:?}"));
        let before = anchors(&o);
        inject_restore_hook(
            &target,
            step,
            Box::new(|| Err(StoreError::Internal("no space left".into()))),
        );
        let e = restore(&o.backup, &target, o.v.dir.path()).err().unwrap();
        assert!(e.to_string().contains("no space left"), "{e}");
        assert!(!target.exists(), "{step:?}");
        let made = usize::from(step == RestoreStep::Anchored);
        assert_eq!(anchors(&o), before + made, "{step:?}");
        in_use(&o);
        finished(&o, &restore(&o.backup, &target, o.v.dir.path()).unwrap());
    }
}

/// Not a test of its own: the process that `a_killed_restore_…` starts and that ends inside the
/// restore, without unwinding and without cleaning up.
#[test]
#[ignore = "started by a_killed_restore_is_repeated_in_its_own_directory"]
fn killed_child() {
    let Some(job) = std::env::var_os("KAIWEN_TEST_KILLED_RESTORE") else {
        return;
    };
    let job = job.into_string().unwrap();
    let parts: Vec<&str> = job.split('|').collect();
    let step = STEPS[parts[3].parse::<usize>().unwrap()];
    let target = Path::new(parts[1]);
    inject_restore_hook(target, step, Box::new(|| std::process::abort()));
    let _ = restore(Path::new(parts[0]), target, Path::new(parts[2]));
}

fn kill_at(o: &Open, target: &Path, step: usize) {
    let job = [&o.backup, target, o.v.dir.path()].map(|p| p.to_str().unwrap().to_string());
    let status = std::process::Command::new(std::env::current_exe().unwrap())
        .args(["--exact", "killed_child", "--ignored"])
        .env(
            "KAIWEN_TEST_KILLED_RESTORE",
            format!("{}|{step}", job.join("|")),
        )
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .status()
        .unwrap();
    assert!(!status.success());
    assert!(target.join(RESTORE_MARKER).is_file(), "{:?}", STEPS[step]);
}

#[test]
fn a_killed_restore_is_repeated_in_its_own_directory() {
    let o = all_open();
    let t = TempDir::new().unwrap();
    for (n, step) in STEPS.iter().enumerate() {
        let target = t.path().join(format!("{step:?}"));
        kill_at(&o, &target, n);
        // nobody can open what it left: at `Copied` it still holds every permission of the backup
        assert!(refuse_interrupted_restore(&VaultPaths::new(&target)).is_err());
        let options = StoreOptions::new(&target, &VaultConfig::default()).unwrap();
        assert!(SqliteStore::open(options).is_err(), "{step:?}");
        in_use(&o);
        // killed again while it repeats, then finished
        kill_at(&o, &target, (n + 3) % STEPS.len());
        let r = restore(&o.backup, &target, o.v.dir.path()).unwrap();
        assert!(!target.join(RESTORE_MARKER).exists());
        finished(&o, &r);
        assert!(
            matches!(
                restore(&o.backup, &target, o.v.dir.path()),
                Err(StoreError::AlreadyExists(_))
            ),
            "a finished one is never taken over"
        );
        finished(&o, &r);
    }
    // and the vault in use can still be replaced by one of them
    let copy = t.path().join("Anchored");
    o.v.store.close();
    lineage::adopt(&copy, o.v.dir.path()).unwrap();
    assert!(anchor::status(&copy).unwrap().refusal(true).is_none());
}

#[test]
fn a_running_restore_is_never_taken_over() {
    let o = all_open();
    let t = TempDir::new().unwrap();
    let target = t.path().join("r");
    for step in [
        RestoreStep::Reserved,
        RestoreStep::Copied,
        RestoreStep::Anchored,
    ] {
        let (b, to, live) = (
            o.backup.clone(),
            target.clone(),
            o.v.dir.path().to_path_buf(),
        );
        let second = move || {
            let e = restore(&b, &to, &live).err().unwrap();
            assert!(e.to_string().contains("still running"), "{e}");
            Ok(())
        };
        inject_restore_hook(&target, step, Box::new(second));
    }
    finished(&o, &restore(&o.backup, &target, o.v.dir.path()).unwrap());
}

#[test]
fn a_repeat_deletes_only_what_a_restore_makes() {
    let o = all_open();
    let t = TempDir::new().unwrap();
    for place in [
        "notes.txt",
        "credentials/other",
        "backups/b.kwbackup",
        "vault.db-2026.kwbackup",
        "purge-ledger.json",
        "mine/x",
    ] {
        let target = t.path().join(place.replace(['/', '.'], "-"));
        kill_at(&o, &target, 6);
        let theirs = target.join(place);
        std::fs::create_dir_all(theirs.parent().unwrap()).unwrap();
        std::fs::write(&theirs, "theirs").unwrap();
        let e = restore(&o.backup, &target, o.v.dir.path()).err().unwrap();
        assert!(e.to_string().contains("not part of a restore"), "{e}");
        assert_eq!(std::fs::read(&theirs).unwrap(), b"theirs");
        assert!(target.join("vault.db").is_file(), "nothing was changed");
        std::fs::remove_file(&theirs).unwrap();
        if place.starts_with("mine") {
            std::fs::remove_dir(theirs.parent().unwrap()).unwrap();
        }
        finished(&o, &restore(&o.backup, &target, o.v.dir.path()).unwrap());
    }
    // the marker of an earlier version was never locked: that restore may be running
    let target = t.path().join("earlier");
    std::fs::create_dir(&target).unwrap();
    let text = "a restore is in progress or was interrupted: this is not a vault\n";
    std::fs::write(target.join(RESTORE_MARKER), text).unwrap();
    std::fs::write(target.join("vault.db"), "x").unwrap();
    let e = restore(&o.backup, &target, o.v.dir.path()).err().unwrap();
    assert!(e.to_string().contains("earlier version"), "{e}");
    assert_eq!(std::fs::read(target.join("vault.db")).unwrap(), b"x");
}

/// A marker in the wrong place must not turn a repeat into the deletion of a vault or a backup.
#[test]
fn neither_the_vault_in_use_nor_the_backup_is_ever_a_target() {
    let o = all_open();
    let live = o.v.dir.path();
    let t = TempDir::new().unwrap();
    kill_at(&o, &t.path().join("r"), 0);
    let marker = std::fs::read(t.path().join("r").join(RESTORE_MARKER)).unwrap();
    let holder = t.path().join("holder");
    std::fs::create_dir(&holder).unwrap();
    let inside = holder.join("vault.db-backup");
    for (from, to) in [
        (o.backup.clone(), inside.clone()),
        (
            memory_storage::manifest_path(&o.backup),
            memory_storage::manifest_path(&inside),
        ),
    ] {
        std::fs::copy(from, to).unwrap();
    }
    for dir in [live, &holder] {
        std::fs::write(dir.join(RESTORE_MARKER), &marker).unwrap();
    }
    assert!(restore(&o.backup, live, live).is_err());
    std::fs::remove_file(live.join(RESTORE_MARKER)).unwrap();
    assert!(restore(&inside, &holder, live).is_err());
    let ledger = holder.join("purge-ledger.jsonl");
    std::fs::copy(live.join("purge-ledger.jsonl"), &ledger).unwrap();
    let request = RestoreRequest {
        backup: &o.backup,
        target: &holder,
        live_vault: live,
        ledger: Some(&ledger),
    };
    let e = restore_protected(&request, &InitOptions::default()).err();
    assert!(e.unwrap().to_string().contains("ledger that was given"));
    assert!(ledger.is_file());
    assert!(inside.is_file());
    in_use(&o);
}

/// A scanner or another program holds a file of the restore, or the backup itself.
#[cfg(windows)]
#[test]
fn a_file_lock_only_delays_a_restore() {
    use std::os::windows::fs::OpenOptionsExt;
    let hold = |p: &Path| {
        let mut o = std::fs::OpenOptions::new();
        o.read(true).share_mode(0).open(p).unwrap()
    };
    let o = all_open();
    let t = TempDir::new().unwrap();
    let target = t.path().join("r");
    // the restore fails and cannot clean up either
    let held = Arc::new(std::sync::Mutex::new(None));
    let (keep, db) = (held.clone(), target.join("vault.db"));
    let lock = move || {
        *keep.lock().unwrap() = Some(hold(&db));
        Ok(())
    };
    inject_restore_hook(&target, RestoreStep::Copied, Box::new(lock));
    assert!(restore(&o.backup, &target, o.v.dir.path()).is_err());
    assert!(
        target.join(RESTORE_MARKER).is_file(),
        "never looks like a vault"
    );
    let e = restore(&o.backup, &target, o.v.dir.path()).err().unwrap();
    assert!(e.to_string().contains("try again"), "{e}");
    in_use(&o);
    held.lock().unwrap().take();
    {
        let _backup = hold(&o.backup);
        assert!(restore(&o.backup, &target, o.v.dir.path()).is_err());
    }
    finished(&o, &restore(&o.backup, &target, o.v.dir.path()).unwrap());
}

#[test]
fn a_target_that_cannot_be_written_and_a_damaged_backup_change_nothing() {
    let o = all_open();
    let t = TempDir::new().unwrap();
    let file = t.path().join("file");
    std::fs::write(&file, "x").unwrap();
    assert!(restore(&o.backup, &file.join("r"), o.v.dir.path()).is_err());
    assert!(restore(&o.backup, &file, o.v.dir.path()).is_err());
    assert_eq!(std::fs::read(&file).unwrap(), b"x");
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let closed = t.path().join("closed");
        std::fs::create_dir(&closed).unwrap();
        std::fs::set_permissions(&closed, std::fs::Permissions::from_mode(0o500)).unwrap();
        // root may write everywhere
        if std::fs::write(closed.join("probe"), "x").is_err() {
            assert!(restore(&o.backup, &closed.join("r"), o.v.dir.path()).is_err());
            assert!(restore(&o.backup, &closed, o.v.dir.path()).is_err());
        }
        std::fs::set_permissions(&closed, std::fs::Permissions::from_mode(0o700)).unwrap();
    }

    let target = t.path().join("r");
    kill_at(&o, &target, 4);
    let bad = t.path().join("bad.kwbackup");
    std::fs::copy(
        memory_storage::manifest_path(&o.backup),
        memory_storage::manifest_path(&bad),
    )
    .unwrap();
    let bytes = std::fs::read(&o.backup).unwrap();
    for damaged in [&bytes[..bytes.len() / 2], b"no backup", b""] {
        std::fs::write(&bad, damaged).unwrap();
        assert!(restore(&bad, &target, o.v.dir.path()).is_err());
        in_use(&o);
    }
    finished(&o, &restore(&o.backup, &target, o.v.dir.path()).unwrap());
}

/// The vault in use goes on while a restore runs: work, and a revocation after the restore has
/// read what is revoked.
#[test]
fn writes_and_a_revocation_during_the_restore_are_not_lost() {
    let o = all_open();
    let ws = o.v.ws.as_str();
    let t = TempDir::new().unwrap();
    let target = t.path().join("r");
    let (store, owner, agent) = (o.v.store.clone(), o.v.owner.clone(), o.v.agent.clone());
    let (ws2, token, memory) = (o.v.ws.clone(), o.token.clone(), o.memory.clone());
    let meanwhile = move || {
        let search = VaultConfig::default().search_config().unwrap();
        let s = MemoryService::new(store, Limits::default(), search);
        // an agent that is connected keeps working in the vault in use
        let connected = s.authenticate(&token).unwrap();
        s.get_memory(&connected, &ws2, &memory).unwrap();
        s.create_memory(&connected, &ws2, new("meanwhile", "meanwhile"), None)
            .unwrap();
        s.revoke_principal(&owner, &agent.id).unwrap();
        assert!(
            s.get_memory(&connected, &ws2, &memory).is_err() || s.authenticate(&token).is_err()
        );
        Ok(())
    };
    inject_restore_hook(&target, RestoreStep::Verified, Box::new(meanwhile));
    let r = restore(&o.backup, &target, o.v.dir.path()).unwrap();
    let written =
        o.v.svc
            .search(&o.v.owner, ws, "meanwhile", None, None, None)
            .unwrap();
    assert_eq!(written.items.len(), 1);
    finished(&o, &r);
    // the copy was read before the revocation: the adoption brings it
    o.v.store.close();
    lineage::adopt(&target, o.v.dir.path()).unwrap();
    let c = open(&target, &r.owner_token);
    assert!(c.s.rotate_token(&c.owner, &o.v.agent.id).is_err());
}

/// Not a property to keep, but what a program that swaps the directories itself has to know
/// (condition in the R3 report): after the adoption only the copy is the vault in use. If it is
/// deleted then, the replaced vault still opens and can never be the base of a restore again.
#[test]
fn limitation_a_copy_deleted_after_its_adoption_leaves_no_vault_to_restore_against() {
    let o = all_open();
    let t = TempDir::new().unwrap();
    let copy = t.path().join("r");
    restore(&o.backup, &copy, o.v.dir.path()).unwrap();
    o.v.store.close();
    lineage::adopt(&copy, o.v.dir.path()).unwrap();
    std::fs::remove_dir_all(&copy).unwrap();
    let e = restore(&o.backup, &t.path().join("again"), o.v.dir.path())
        .err()
        .unwrap();
    assert!(
        matches!(
            e,
            StoreError::Blocked {
                code: "LINEAGE_NOT_AUTHORITATIVE",
                ..
            }
        ),
        "{e:?}"
    );
    assert!(lineage::select(o.v.dir.path(), None).is_err());
}
