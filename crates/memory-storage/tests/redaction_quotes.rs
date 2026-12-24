//! ADR-0056 part B: texts outside a redaction that quote the redacted record are reported, and the
//! owner can name the commits among them. SYNTHETIC text in disposable vaults only.

mod branch_common;
mod dense_common;
use branch_common::*;
use dense_common::*;

use memory_core::inbox::{RedactionReport, RedactionRequest, RedactionSpec};
use memory_core::*;
use memory_storage::ledger::{self, Ledger};
use memory_storage::{
    Fault, InitOptions, RestoreRequest, VaultPaths, backup_database, ledger_status,
    purge_ledger_path, restore_protected,
};
use std::time::Duration;

const TITLE: &str = "Zzsecret Işık Projesi";

fn write(v: &Vault, title: &str, message: &str, key: Option<&str>) -> (String, String) {
    let m = NewMemory {
        message: Some(message.into()),
        ..new(title, "synthetic body")
    };
    let w = v.svc.create_memory(&v.owner, &v.ws, m, key).unwrap();
    (w.value.id, w.commit.unwrap().commit_id)
}

fn of(memories: &[&str], commits: &[&str]) -> RedactionRequest {
    let own = |v: &[&str]| v.iter().map(|s| s.to_string()).collect();
    RedactionRequest {
        memory_ids: own(memories),
        commit_ids: own(commits),
        ..Default::default()
    }
}

fn plan(v: &Vault, r: &RedactionRequest) -> RedactionReport {
    v.svc.redact(&v.owner, &v.ws, r.clone(), None).unwrap().0
}

fn confirm(v: &Vault, r: &RedactionRequest) -> RedactionReport {
    let token = plan(v, r).token;
    (v.svc.redact(&v.owner, &v.ws, r.clone(), Some(&token)))
        .unwrap()
        .0
}

fn sorted(mut v: Vec<String>) -> Vec<String> {
    v.sort();
    v
}

fn message(v: &Vault, commit: &str) -> String {
    let c = v.svc.show_commit(&v.owner, &v.ws, commit).unwrap();
    c.commit.message
}

#[test]
fn a_plan_reports_what_quotes_the_record_and_nothing_else() {
    let v = Vault::new();
    let (secret, own) = write(&v, "zzold name", "first", None);
    let renamed = MemoryPatch {
        expected_revision: 1,
        title: Some(TITLE.into()),
        ..Default::default()
    };
    (v.svc.update_memory(&v.owner, &v.ws, &secret, renamed, None)).unwrap();
    let (_, by_id) = write(&v, "a", &format!("see {secret}"), None);
    // other case, dotless and dotted i, other spacing
    let (_, by_title) = write(&v, "b", "after ZZSECRET  ışık   projesi'nden", None);
    let (_, by_old_title) = write(&v, "c", "was: zzold name", None);
    let (_, unrelated) = write(&v, "d", "zzsecret only", None);
    let tag = |name: &str, message: &str| {
        (v.svc).create_tag(&v.owner, &v.ws, name, None, Some(message.into()))
    };
    tag("plain", "about zzold name").unwrap();
    tag("other", "nothing").unwrap();

    let p = plan(&v, &of(&[&secret], &[]));
    assert_eq!(
        sorted(p.candidate_commits.clone()),
        sorted(vec![by_id, by_title, by_old_title])
    );
    assert!(!p.candidate_commits.contains(&own) && !p.candidate_commits.contains(&unrelated));
    assert_eq!(p.candidate_tags, ["plain"]);
    assert_eq!(p.uncovered_branch_commits, 0);

    // a request that names no memory searches nothing
    assert!(
        plan(&v, &of(&[], &[&unrelated]))
            .candidate_commits
            .is_empty()
    );
}

#[test]
fn a_tag_named_like_the_record_is_reported_and_its_name_is_never_stored() {
    let v = Vault::new();
    let (secret, _) = write(&v, "zztagged", "first", None);
    (v.svc
        .create_tag(&v.owner, &v.ws, "about-zztagged", None, None))
    .unwrap();
    let r = of(&[&secret], &[]);
    let p = plan(&v, &r);
    assert_eq!(p.candidate_tags, ["about-zztagged"]);
    let (done, _) = (v.svc.redact(&v.owner, &v.ws, r.clone(), Some(&p.token))).unwrap();
    // still named, so that an overlooked tag does not look absent; not in the stored report
    assert_eq!(done.candidate_tags, ["about-zztagged"]);
    let (again, _) = (v.svc.redact(&v.owner, &v.ws, r.clone(), Some(&p.token))).unwrap();
    assert!(again.candidate_tags.is_empty());
    // the tag was not named: it keeps its name, and that is the only copy
    let db = v.dir.path().join("vault.db");
    assert_eq!(copies(&db, "zztagged"), ["tags.name"]);
    let ledger = std::fs::read_to_string(purge_ledger_path(v.dir.path())).unwrap();
    assert!(!ledger.contains("zztagged"));
}

#[test]
fn a_named_commit_loses_its_text_everywhere_and_what_it_changed_does_not() {
    let v = Vault::new();
    let (secret, _) = write(&v, "zzgone", "first", None);
    let (kept, quoting) = write(&v, "kept record", "aligned with zzgone", Some("k1"));
    let (next, _) = write(&v, "next record", "next message", Some("k2"));
    let db = v.dir.path().join("vault.db");
    let r = of(&[&secret], &[&quoting]);
    let p = plan(&v, &r);
    assert!(
        p.candidate_commits.is_empty(),
        "named, no longer a candidate"
    );
    assert_eq!((p.commits, p.operations), (2, 1));
    assert!(!copies(&db, "zzgone").is_empty(), "a plan changes nothing");
    confirm(&v, &r);

    assert_eq!(copies(&db, "zzgone"), Vec::<String>::new());
    assert_eq!(message(&v, &quoting), "[redacted]");
    for id in [&kept, &next] {
        let m = v.svc.get_memory(&v.owner, &v.ws, id).unwrap();
        assert_eq!(m.body.content, "synthetic body");
        assert!(!format!("{m:?}").contains("NeedsReview"), "{m:?}");
    }
    // the operation that made it is refused; the next one, whose stored result names the redacted
    // commit as its parent, still replays
    let again = |title: &str, message: &str, key: &str| {
        let m = NewMemory {
            message: Some(message.into()),
            ..new(title, "synthetic body")
        };
        v.svc.create_memory(&v.owner, &v.ws, m, Some(key))
    };
    assert!(again("kept record", "aligned with zzgone", "k1").is_err());
    let replay = again("next record", "next message", "k2").unwrap();
    assert!(replay.replayed && replay.value.id == next);
}

#[test]
fn no_way_of_reading_a_named_commit_shows_its_text_and_no_file_keeps_it() {
    let v = Vault::new();
    let (record, first) = write(&v, "a record", "zzshown first", Some("k"));
    let (_, second) = write(&v, "another", "zzshown second", None);
    confirm(&v, &of(&[], &[&first, &second]));
    let (o, ws) = (&v.owner, &v.ws);
    let shown = [
        format!("{:?}", v.svc.log(o, ws, None, None, None).unwrap()),
        format!("{:?}", v.svc.show_commit(o, ws, &first).unwrap()),
        format!("{:?}", v.svc.diff_commit(o, ws, &first).unwrap()),
        format!("{:?}", v.svc.blame(o, ws, &record).unwrap()),
        format!("{:?}", v.svc.history(o, ws, &record, true).unwrap()),
    ];
    for s in shown {
        assert!(!s.contains("zzshown") && s.contains("[redacted]"), "{s}");
    }
    v.store.close();
    let paths = VaultPaths::new(v.dir.path());
    memory_storage::compact(&paths, Default::default()).unwrap();
    for file in std::fs::read_dir(v.dir.path()).unwrap() {
        let file = file.unwrap().path();
        if file.is_file() && file.extension().is_none_or(|e| e != "lock") {
            let bytes = std::fs::read(&file).unwrap();
            let found = bytes.windows(7).any(|w| w == b"zzshown");
            assert!(!found, "{}", file.display());
        }
    }
}

#[test]
fn the_event_a_named_commit_came_from_is_a_candidate_and_is_left_alone() {
    let v = Vault::new();
    let (_, named) = write(&v, "x", "zzevent message", None);
    let session = (v
        .svc
        .create_session_for(&v.owner, &v.ws, None, "test", None))
    .unwrap()
    .id;
    let event = memory_core::EventInput {
        protocol: memory_core::event::PROTOCOL.into(),
        idempotency_key: "e1".into(),
        event_type: memory_core::event::EventType::UserMessageCaptured,
        session_id: Some(session),
        project_id: None,
        client_type: "test".into(),
        client_version: None,
        event_ts: None,
        source_kind: "test".into(),
        source_ref: "synthetic".into(),
        source_offset: None,
        privacy: None,
        payload: serde_json::json!({"text": "zzevent payload"}),
    };
    let event = (v.svc.submit_events(&v.owner, &v.ws, vec![event])).unwrap()[0]
        .event_id
        .clone();
    v.svc.process_pending(Some(&v.ws), 10).unwrap();
    // the link a processor records when an event produces a commit
    let link = format!(
        "UPDATE events SET processed_commit_seq = (SELECT seq FROM commits WHERE commit_id = '{named}') WHERE id = '{event}'"
    );
    assert_eq!(raw(&v, &link).unwrap(), 1);
    let done = confirm(&v, &of(&[], &[&named]));
    assert_eq!((done.events, done.candidate_events), (0, vec![event]));
    let db = v.dir.path().join("vault.db");
    assert_eq!(copies(&db, "zzevent"), ["events.payload_json"]);
}

/// An event of a commit can hold the digest of evidence content, which a short text can be guessed
/// from. The evidence belongs to the memory, which is not redacted, and keeps its own.
#[test]
fn a_named_commit_loses_the_digests_in_its_event_details() {
    let v = Vault::new();
    let (kept, _) = write(&v, "kept record", "first", None);
    let input = EvidenceInput {
        revision: None,
        kind: EvidenceKind::FileContent,
        reference: "report.txt".into(),
        digest_sha256: None,
        note: None,
        content: Some("zzshort".into()),
    };
    let w = (v.svc.add_evidence(&v.owner, &v.ws, &kept, input, None)).unwrap();
    let digest = w.value.digest_sha256.unwrap();
    let commit = w.commit.unwrap().commit_id;
    let db = v.dir.path().join("vault.db");
    let details = "commit_events.detail_json".to_string();
    assert!(copies(&db, &digest).contains(&details));
    confirm(&v, &of(&[], &[&commit]));
    assert_eq!(copies(&db, &digest), ["evidence.digest_sha256"]);
}

#[test]
fn quotations_left_by_an_earlier_redaction_can_be_named_alone() {
    let v = Vault::new();
    let (secret, _) = write(&v, "zzearlier", "first", None);
    let (_, quoting) = write(&v, "other", "copied from zzearlier", None);
    let first = confirm(&v, &of(&[&secret], &[]));
    assert_eq!(first.candidate_commits, std::slice::from_ref(&quoting));
    assert_eq!(message(&v, &quoting), "copied from zzearlier");
    // its titles are gone, and the marker that replaced them is not a title: nothing matches
    assert!(plan(&v, &of(&[&secret], &[])).candidate_commits.is_empty());

    let done = confirm(&v, &of(&[], &[&quoting]));
    assert!(done.memories.is_empty() && done.commits == 1);
    let db = v.dir.path().join("vault.db");
    assert_eq!(copies(&db, "zzearlier"), Vec::<String>::new());
}

#[test]
fn only_known_commit_identifiers_can_be_named_and_a_new_quotation_makes_a_plan_stale() {
    let v = Vault::new();
    let (secret, _) = write(&v, "zzstale", "first", None);
    let (_, own) = write(&v, "x", "plain", None);
    let absent = format!("cmt_{}", "0".repeat(32));
    for bad in ["1", "head", absent.as_str()] {
        let r = v.svc.redact(&v.owner, &v.ws, of(&[], &[bad]), None);
        assert!(matches!(r, Err(ServiceError::NotFound)), "{bad}: {r:?}");
    }
    let elsewhere = v.svc.redact(&v.owner, &v.other_ws, of(&[], &[&own]), None);
    assert!(matches!(elsewhere, Err(ServiceError::NotFound)));
    let agent = v.svc.redact(&v.agent, &v.ws, of(&[], &[&own]), None);
    assert!(matches!(agent, Err(ServiceError::Forbidden(_))));

    let r = of(&[&secret], &[]);
    let token = plan(&v, &r).token;
    // a tag does not move the commit head: the candidates themselves are covered by the token
    (v.svc
        .create_tag(&v.owner, &v.ws, "late", None, Some("zzstale".into())))
    .unwrap();
    let e = (v.svc.redact(&v.owner, &v.ws, r, Some(&token))).unwrap_err();
    assert_eq!(code(&e), "STALE_PLAN");
}

#[test]
fn an_interrupted_redaction_of_a_commit_leaves_all_or_nothing() {
    for fault in [Fault::DuringRedaction, Fault::BeforeRedactionCommit] {
        let v = Vault::new();
        let (_, quoting) = write(&v, "x", "zzfault", Some("k"));
        let r = of(&[], &[&quoting]);
        let token = plan(&v, &r).token;
        v.store.faults().set(Some(fault));
        assert!((v.svc.redact(&v.owner, &v.ws, r.clone(), Some(&token))).is_err());
        let db = v.dir.path().join("vault.db");
        assert!(!copies(&db, "zzfault").is_empty(), "{fault:?}");
        // the same confirmation is the same operation
        let (done, _) = (v.svc.redact(&v.owner, &v.ws, r.clone(), Some(&token))).unwrap();
        let (again, _) = (v.svc.redact(&v.owner, &v.ws, r.clone(), Some(&token))).unwrap();
        assert_eq!(done.redaction_id, again.redaction_id);
        assert_eq!(message(&v, &quoting), "[redacted]");
    }
}

#[test]
fn a_restored_backup_does_not_bring_a_named_message_back() {
    let v = Vault::new();
    let (_, quoting) = write(&v, "x", "zzbackup quoted", Some("k"));
    let paths = VaultPaths::new(v.dir.path());
    let backup = paths.backups().join("older.db");
    backup_database(&paths.db(), &backup, Duration::from_secs(5)).unwrap();
    // a commit the backup does not know is skipped
    let (_, later) = write(&v, "y", "zzbackup later", None);
    confirm(&v, &of(&[], &[&quoting, &later]));
    assert!(!copies(&backup, "zzbackup").is_empty());

    let target = tempfile::TempDir::new().unwrap();
    let request = RestoreRequest {
        backup: &backup,
        target: target.path(),
        live_vault: v.dir.path(),
        ledger: None,
    };
    let (_, protection) = restore_protected(&request, &InitOptions::default()).unwrap();
    assert_eq!(protection.applied_from_ledger, 1);
    let db = target.path().join("vault.db");
    assert_eq!(copies(&db, "zzbackup"), Vec::<String>::new());
}

#[test]
fn ledger_records_without_named_commits_keep_their_exact_form() {
    let empty = serde_json::to_string(&RedactionSpec::default()).unwrap();
    assert_eq!(
        empty,
        r#"{"sessions":[],"conversations":[],"memories":[],"events":[],"checkpoints":[],"tags":[]}"#
    );
    let v = Vault::new();
    let (secret, _) = write(&v, "zzplain", "first", None);
    let (_, quoting) = write(&v, "x", "zzplain quoted", None);
    let path = purge_ledger_path(v.dir.path());
    let id = ledger_status(v.dir.path()).unwrap().vault_id;
    let read = || -> Ledger { ledger::read_file(&path, &id).unwrap().unwrap() };
    confirm(&v, &of(&[&secret], &[]));
    assert!(!std::fs::read_to_string(&path).unwrap().contains("commits"));
    read();
    confirm(&v, &of(&[], &[&quoting]));
    let text = std::fs::read_to_string(&path).unwrap();
    assert!(text.contains(&format!(r#""commits":["{quoting}"]"#)));
    read();
    // a reader that does not know a field of the scope refuses the file: this is how a binary
    // older than `commits` answers, instead of leaving the obligation out
    let foreign = text.replace(r#""commits":["#, r#""unheard_of":["#);
    std::fs::write(&path, foreign).unwrap();
    assert!(ledger::read_file(&path, &id).is_err());
}

#[test]
fn a_quoting_branch_commit_is_counted_as_not_covered() {
    let v = Vault::new();
    let (secret, _) = write(&v, "zzbranch", "first", None);
    let b = v.svc.create_branch(&v.owner, &v.ws, "b").unwrap().id;
    for message in ["about zzbranch", "about nothing"] {
        let m = NewMemory {
            message: Some(message.into()),
            ..new("on a branch", "body")
        };
        (v.svc.branch_create_memory(&v.owner, &v.ws, &b, m, None)).unwrap();
    }
    let r = of(&[&secret], &[]);
    assert_eq!(plan(&v, &r).uncovered_branch_commits, 1);
    let done = confirm(&v, &r);
    assert_eq!(done.uncovered_branch_commits, 1);
    let db = v.dir.path().join("vault.db");
    assert_eq!(copies(&db, "zzbranch"), ["branch_commits.message"]);
}

/// The plan reads every message inside the writer: its cost on a long history, printed.
#[test]
#[ignore = "measurement"]
fn cost_of_a_plan_on_a_long_history() {
    let v = Vault::new();
    let (secret, _) = write(&v, TITLE, "first", None);
    for i in 0..3000 {
        write(
            &v,
            "filler",
            &format!("an ordinary commit message number {i}"),
            None,
        );
    }
    let r = of(&[&secret], &[]);
    let t = std::time::Instant::now();
    for _ in 0..10 {
        plan(&v, &r);
    }
    eprintln!("3001 commits: {:?} per plan", t.elapsed() / 10);
}
