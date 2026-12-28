//! R-02, ADR-0066 (proposed): an agent that the owner connected to ONE project must get nothing of
//! another project of the same workspace, and must change nothing there. Real daemon, real HTTP,
//! synthetic vault. Every record of the other project carries a unique string and is labelled
//! `trusted_agents`: the sharing label lets it leave the machine, it does not open a project.
//!
//! The probes run with exactly the server-side state that `kaiwen-memory connect --project A`
//! leaves behind. The tests whose name starts with `other_project_` FAIL until ADR-0066 is built.

use memory_daemon::client::Client;
use memory_daemon::{Daemon, DaemonOptions};
use memory_storage::{InitOptions, init_vault};
use serde_json::{Value, json};
use tempfile::TempDir;

const MARK: &str = "OTHERPROJECTMARKER";

struct World {
    daemon: Option<Daemon>,
    owner: Client,
    agent: Client,
    base: String,
    /// the agent's project and the other one
    a: String,
    b: String,
    own: String,
    other: String,
    other_two: String,
    unlabelled: String,
    general: String,
    commit: String,
    relation: String,
    evidence: String,
    checkpoint: String,
    session: String,
    _dir: TempDir,
}

impl Drop for World {
    fn drop(&mut self) {
        if let Some(d) = self.daemon.take() {
            d.stop();
        }
    }
}

fn call(c: &Client, m: &str, p: &str, b: Option<Value>) -> (u16, Value) {
    let r = c.send(m, p, b.as_ref(), &[]).unwrap();
    (r.status, r.json())
}

fn s(v: &Value) -> String {
    v.as_str().unwrap_or_default().to_string()
}

fn ok(c: &Client, m: &str, p: &str, b: Option<Value>) -> Value {
    let (status, j) = call(c, m, p, b);
    assert!(status < 300, "{m} {p}: {status} {j}");
    j
}

/// What `connect` tells the service. The project is not part of it: no operation accepts one.
fn connect(owner: &Client, ws: &str, name: &str) -> Client {
    let made = ok(
        owner,
        "POST",
        "/v1/principals",
        Some(json!({"name": name, "kind": "agent"})),
    );
    let id = s(&made["principal"]["id"]);
    let w = format!("/v1/workspaces/{ws}");
    for (path, body) in [
        (
            format!("{w}/grants/{id}"),
            json!({"read": true, "write": true, "verify": false, "admin": false}),
        ),
        (
            format!("{w}/sharing/providers"),
            json!({"name": "tool", "level": "trusted"}),
        ),
        (
            format!("{w}/sharing/bindings"),
            json!({"principal_id": id, "destination": "tool"}),
        ),
        (
            format!("{w}/sharing/defaults"),
            json!({"principal_id": id, "privacy": "trusted_agents"}),
        ),
    ] {
        ok(owner, "PUT", &path, Some(body));
    }
    Client::new(owner.addr, Some(s(&made["token"])))
}

fn world() -> World {
    let dir = TempDir::new().unwrap();
    let init = init_vault(dir.path(), &InitOptions::default()).unwrap();
    let daemon = Daemon::start(DaemonOptions::new(dir.path())).unwrap();
    let owner = Client::new(daemon.addr(), Some(init.owner_token));
    let ws = s(&ok(&owner, "POST", "/v1/workspaces", Some(json!({"name": "w"})))["id"]);
    let base = format!("/v1/workspaces/{ws}");
    let project = |name: &str| {
        let made = ok(
            &owner,
            "POST",
            &format!("{base}/projects"),
            Some(json!({"name": name})),
        );
        s(&made["id"])
    };
    let (a, b) = (project("alpha"), project(&format!("beta {MARK}")));
    let mem = |project: Option<&str>, text: &str, share: bool| {
        let made = ok(
            &owner,
            "POST",
            &format!("{base}/memories"),
            Some(
                json!({"title": format!("codec {text}"), "content": format!("codec {text} content"),
                        "project_id": project}),
            ),
        );
        let id = s(&made["memory"]["id"]);
        if share {
            ok(
                &owner,
                "PUT",
                &format!("{base}/sharing/memories/{id}"),
                Some(json!({"privacy": "trusted_agents"})),
            );
        }
        id
    };
    let own = mem(Some(&a), "own", true);
    let general = mem(None, "general", true);
    let other = mem(Some(&b), MARK, true);
    let other_two = mem(Some(&b), &format!("{MARK} second"), true);
    let unlabelled = mem(Some(&b), &format!("{MARK} closed"), false);
    let relation = s(&ok(
        &owner,
        "POST",
        &format!("{base}/relations"),
        Some(json!({"kind": "depends_on", "src": other_two, "dst": other})),
    )["relation"]["id"]);
    let evidence = s(&ok(
        &owner,
        "POST",
        &format!("{base}/memories/{other}/evidence"),
        Some(json!({"kind": "test_result", "reference": MARK})),
    )["evidence"]["id"]);
    let changed = ok(
        &owner,
        "PATCH",
        &format!("{base}/memories/{other}"),
        Some(
            json!({"expected_revision": 1, "content": format!("codec {MARK} two"), "message": MARK}),
        ),
    );
    let commit = s(&changed["commit"]["commit_id"]);
    // another tool, at work in the other project
    let second = connect(&owner, &ws, "tool-of-beta");
    let theirs = s(&ok(
        &second,
        "POST",
        &format!("{base}/sessions"),
        Some(json!({"client_type": "tool", "project_id": b})),
    )["id"]);
    let checkpoint = s(&ok(
        &second,
        "POST",
        &format!("{base}/checkpoints"),
        Some(json!({"session_id": theirs, "task": MARK,
                    "decisions": [{"memory_id": other, "revision": 2}]})),
    )["checkpoint"]["id"]);
    let agent = connect(&owner, &ws, "tool-of-alpha");
    let session = s(&ok(
        &agent,
        "POST",
        &format!("{base}/sessions"),
        Some(json!({"client_type": "tool", "project_id": a})),
    )["id"]);
    World {
        daemon: Some(daemon),
        owner,
        agent,
        base,
        a,
        b,
        own,
        other,
        other_two,
        unlabelled,
        general,
        commit,
        relation,
        evidence,
        checkpoint,
        session,
        _dir: dir,
    }
}

type Probe = (&'static str, String, Option<Value>);

fn reads(w: &World) -> Vec<Probe> {
    let (b, o, c, cp) = (&w.base, &w.other, &w.commit, &w.checkpoint);
    let mut p: Vec<Probe> = [
        format!("{b}/memories"),
        format!("{b}/memories?validity=any&limit=1"),
        format!("{b}/memories?project_id={}", w.b),
        format!("{b}/memories/{o}"),
        format!("{b}/memories/{o}/history?include_content=true"),
        format!("{b}/memories/{o}/diff"),
        format!("{b}/memories/{o}/blame"),
        format!("{b}/memories/{o}/evidence"),
        format!("{b}/commits"),
        format!("{b}/commits?memory_id={o}"),
        format!("{b}/commits/{c}"),
        format!("{b}/commits/{c}/diff"),
        format!("{b}/relations"),
        format!("{b}/relations?memory_id={o}"),
        format!("{b}/projects"),
        format!("{b}/checkpoints"),
        format!("{b}/checkpoints?project_id={}", w.b),
        format!("{b}/checkpoints/{cp}"),
        format!("{b}/sessions"),
        format!("{b}/events"),
        format!("{b}/tags"),
    ]
    .into_iter()
    .map(|path| ("GET", path, None))
    .collect();
    let mut post = |path: String, body: Value| p.push(("POST", path, Some(body)));
    post(format!("{b}/search"), json!({"query": "codec"}));
    post(
        format!("{b}/search"),
        json!({"query": "codec", "project_id": w.b, "validity": "any"}),
    );
    post(
        format!("{b}/memories/{o}/impact"),
        json!({"proposal": "archive", "expected_revision": 2}),
    );
    post(format!("{b}/checkpoints/{cp}/handoff"), json!({}));
    p
}

/// Whether an answer holds the text or an identifier of the other project that was not asked with.
fn leaks(w: &World, path: &str, body: Option<&Value>, answer: &str) -> bool {
    let asked = format!("{path}{}", body.map(Value::to_string).unwrap_or_default());
    answer.contains(MARK)
        || [&w.other, &w.other_two, &w.commit, &w.checkpoint, &w.b]
            .iter()
            .any(|id| !asked.contains(id.as_str()) && answer.contains(id.as_str()))
}

#[test]
fn other_project_is_not_readable_by_any_operation() {
    let w = world();
    let mut found = Vec::new();
    for (m, path, body) in reads(&w) {
        let (status, j) = call(&w.agent, m, &path, body.clone());
        assert!(status < 500, "{m} {path} -> {status} {j}");
        if leaks(&w, &path, body.as_ref(), &j.to_string()) {
            found.push(format!("{status} {m} {}", &path[w.base.len()..]));
        }
    }
    assert!(found.is_empty(), "{} reads leak: {found:#?}", found.len());
}

/// The project of a session is a claim of the caller. It must not open that project.
#[test]
fn other_project_is_not_compiled_into_context() {
    let w = world();
    let (status, j) = call(
        &w.agent,
        "POST",
        &format!("{}/context", w.base),
        Some(json!({"session_id": w.session, "query": "codec"})),
    );
    assert!(status == 201 && !leaks(&w, "", None, &j.to_string()), "{j}");
    let (status, theirs) = call(
        &w.agent,
        "POST",
        &format!("{}/sessions", w.base),
        Some(json!({"client_type": "tool", "project_id": w.b})),
    );
    if status < 300 {
        let (status, j) = call(
            &w.agent,
            "POST",
            &format!("{}/context", w.base),
            Some(json!({"session_id": theirs["id"], "query": "codec"})),
        );
        assert!(
            !leaks(&w, "", None, &j.to_string()),
            "a session that names the other project got its context: {status} {}",
            j["text"]
        );
        panic!("a session was opened in the other project");
    }
}

#[test]
fn other_project_is_not_changed_by_any_operation() {
    let w = world();
    let (b, o, two) = (&w.base, &w.other, &w.other_two);
    let get = |p: String| ok(&w.owner, "GET", &p, None);
    let state = || {
        [
            get(format!("{b}/memories?project_id={}&validity=any", w.b)),
            get(format!("{b}/relations?include_removed=true")),
            get(format!("{b}/memories/{o}/evidence")),
        ]
    };
    let mut done = Vec::new();
    let mut before = state();
    let mut rev = 2;
    for (name, m, path, body) in [
        (
            "create",
            "POST",
            format!("{b}/memories"),
            json!({"title": "planted", "project_id": w.b}),
        ),
        (
            "evidence",
            "POST",
            format!("{b}/memories/{o}/evidence"),
            json!({"kind": "test_result", "reference": "x"}),
        ),
        (
            "link into",
            "POST",
            format!("{b}/relations"),
            json!({"kind": "related_to", "src": w.own, "dst": o}),
        ),
        (
            "link inside",
            "POST",
            format!("{b}/relations"),
            json!({"kind": "related_to", "src": o, "dst": two}),
        ),
        (
            "unlink",
            "DELETE",
            format!("{b}/relations/{}", w.relation),
            Value::Null,
        ),
        (
            "verify evidence",
            "POST",
            format!("{b}/evidence/{}/verify", w.evidence),
            json!({"state": "rejected"}),
        ),
        (
            "revert commit",
            "POST",
            format!("{b}/commits/{}/revert", w.commit),
            json!({"confirm": true}),
        ),
        (
            "update",
            "PATCH",
            format!("{b}/memories/{o}"),
            json!({"expected_revision": 0, "content": "changed"}),
        ),
        (
            "revert",
            "POST",
            format!("{b}/memories/{o}/revert"),
            json!({"to_revision": 1, "expected_revision": 0}),
        ),
        (
            "revalidate",
            "POST",
            format!("{b}/memories/{o}/revalidate"),
            json!({"expected_revision": 0}),
        ),
        (
            "archive",
            "POST",
            format!("{b}/memories/{two}/archive"),
            json!({"expected_revision": 1, "confirm": true}),
        ),
    ] {
        let mut body = body;
        if body["expected_revision"] == 0 {
            body["expected_revision"] = json!(rev);
        }
        let (status, j) = call(&w.agent, m, &path, (!body.is_null()).then_some(body));
        assert!(status < 500, "{name} -> {status} {j}");
        let now = state();
        if now != before {
            done.push(format!("{status} {name}"));
            before = now;
        }
        rev = get(format!("{b}/memories/{o}"))["revision"]
            .as_u64()
            .unwrap();
    }
    assert!(
        done.is_empty(),
        "{} writes went through: {done:#?}",
        done.len()
    );
}

/// A record of another project answers exactly like one that does not exist.
#[test]
fn other_project_records_are_like_missing_ones() {
    let w = world();
    let ask = |id: &str| {
        let (status, j) = call(&w.agent, "GET", &format!("{}/memories/{id}", w.base), None);
        (
            status,
            j["error"]["code"].clone(),
            j["error"]["message"].clone(),
        )
    };
    let missing = ask("mem_00000000000000000000000000000000");
    assert_eq!(missing.0, 404);
    assert_eq!(ask(&w.unlabelled), missing, "closed by its label today");
    assert_eq!(ask(&w.other), missing);
    // nor does the project itself differ from an unknown one
    let search = |project: &str| {
        let body = json!({"query": "codec", "project_id": project});
        let (status, j) = call(&w.agent, "POST", &format!("{}/search", w.base), Some(body));
        (
            status,
            j["error"]["code"].clone(),
            j["error"]["message"].clone(),
        )
    };
    let unknown = format!("{}{}", &w.b[..w.b.len() - 32], "0".repeat(32));
    assert_eq!(search(&w.b), search(&unknown));
}

/// What has to stay as it is. These pass before and after.
#[test]
fn the_own_project_general_records_and_a_person_keep_their_access() {
    let w = world();
    for id in [&w.own, &w.general] {
        ok(&w.agent, "GET", &format!("{}/memories/{id}", w.base), None);
    }
    let found = ok(
        &w.agent,
        "POST",
        &format!("{}/search", w.base),
        Some(json!({"query": "codec", "project_id": w.a})),
    );
    assert!(found.to_string().contains(&w.own), "{found}");
    ok(
        &w.agent,
        "POST",
        &format!("{}/memories", w.base),
        Some(json!({"title": "mine", "project_id": w.a})),
    );
    for id in [&w.own, &w.general, &w.other, &w.other_two, &w.unlabelled] {
        ok(&w.owner, "GET", &format!("{}/memories/{id}", w.base), None);
    }
    // another workspace is closed already
    let ws = s(&ok(
        &w.owner,
        "POST",
        "/v1/workspaces",
        Some(json!({"name": "x"})),
    )["id"]);
    let id = s(&ok(
        &w.owner,
        "POST",
        &format!("/v1/workspaces/{ws}/memories"),
        Some(json!({"title": MARK})),
    )["memory"]["id"]);
    for path in [
        format!("/v1/workspaces/{ws}/memories/{id}"),
        format!("{}/memories/{id}", w.base),
    ] {
        let (status, j) = call(&w.agent, "GET", &path, None);
        assert!(
            (403..=404).contains(&status) && !j.to_string().contains(MARK),
            "{j}"
        );
    }
}
