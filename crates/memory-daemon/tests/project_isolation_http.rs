//! R-02, ADR-0066: an agent that the owner connected to ONE project must get nothing of
//! another project of the same workspace, and must change nothing there. Real daemon, real HTTP,
//! synthetic vault. Every record of the other project carries a unique string and is labelled
//! `trusted_agents`: the sharing label lets it leave the machine, it does not open a project.
//!
//! The probes run with exactly the server-side state that `kaiwen-memory connect --project A`
//! leaves behind. The four tests whose name starts with `other_project_` were written before the
//! boundary existed and failed then (22 of 25 reads, the context, 7 of 11 writes).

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

/// What `connect --project P` tells the service.
fn connect(owner: &Client, ws: &str, name: &str, project: &str) -> Client {
    connect_with(owner, ws, name, Some(json!(["general", project]))).0
}

/// `None`: as a program made before the field existed.
fn connect_with(owner: &Client, ws: &str, name: &str, projects: Option<Value>) -> (Client, String) {
    let made = ok(
        owner,
        "POST",
        "/v1/principals",
        Some(json!({"name": name, "kind": "agent"})),
    );
    let id = s(&made["principal"]["id"]);
    let w = format!("/v1/workspaces/{ws}");
    let mut binding = json!({"principal_id": id, "destination": "tool"});
    if let Some(p) = projects {
        binding["projects"] = p;
    }
    for (path, body) in [
        (
            format!("{w}/grants/{id}"),
            json!({"read": true, "write": true, "verify": false, "admin": false}),
        ),
        (
            format!("{w}/sharing/providers"),
            json!({"name": "tool", "level": "trusted"}),
        ),
        (format!("{w}/sharing/bindings"), binding),
        (
            format!("{w}/sharing/defaults"),
            json!({"principal_id": id, "privacy": "trusted_agents"}),
        ),
    ] {
        ok(owner, "PUT", &path, Some(body));
    }
    (Client::new(owner.addr, Some(s(&made["token"]))), id)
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
    let second = connect(&owner, &ws, "tool-of-beta", &b);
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
    let agent = connect(&owner, &ws, "tool-of-alpha", &a);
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
    assert_eq!(ask(&w.unlabelled), missing, "closed by its label too");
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

// --------------------------------------------------------------- what a scope means (ADR-0066)

/// The status and the error code.
fn code(c: &Client, m: &str, p: &str, b: Option<Value>) -> (u16, String) {
    let (status, j) = call(c, m, p, b);
    (status, s(&j["error"]["code"]))
}

/// The records of the vault this agent can list, by the names `world` gives them.
fn sees(w: &World, c: &Client) -> Vec<&'static str> {
    let (status, page) = call(
        c,
        "GET",
        &format!("{}/memories?limit=50&validity=any", w.base),
        None,
    );
    if status >= 300 {
        assert_eq!(
            (status, s(&page["error"]["code"]).as_str()),
            (409, "SHARING_POLICY_UNKNOWN")
        );
        return vec!["refused"];
    }
    let listed = page.to_string();
    let names = [
        (&w.own, "a"),
        (&w.general, "general"),
        (&w.other, "b"),
        (&w.other_two, "b two"),
        (&w.unlabelled, "unlabelled"),
    ];
    let mut out = Vec::new();
    for (id, name) in names {
        let (status, _) = call(c, "GET", &format!("{}/memories/{id}", w.base), None);
        assert_eq!(
            status == 200,
            listed.contains(id.as_str()),
            "{name}: list and get agree"
        );
        if status == 200 {
            out.push(name);
        }
    }
    out
}

fn bind(w: &World, c: &Client, id: &str, projects: Option<Value>) -> (u16, String) {
    let mut body = json!({"principal_id": id, "destination": "tool"});
    if let Some(p) = projects {
        body["projects"] = p;
    }
    code(
        c,
        "PUT",
        &format!("{}/sharing/bindings", w.base),
        Some(body),
    )
}

fn workspace(w: &World) -> String {
    w.base.rsplit('/').next().unwrap().to_string()
}

#[test]
fn what_each_form_of_the_scope_gives() {
    let w = world();
    let (tool, id) = connect_with(&w.owner, &workspace(&w), "forms", None);
    let show = || ok(&w.owner, "GET", &format!("{}/sharing", w.base), None);
    // never given: nothing at all, not even shared general records; the owner sees that it is so
    assert_eq!(sees(&w, &tool), ["refused"]);
    assert_eq!(show()["project_scopes"].get(&id), None);
    let open = |p: &str| {
        let body = json!({"client_type": "t", "project_id": p});
        code(&tool, "POST", &format!("{}/sessions", w.base), Some(body)).0
    };
    assert_eq!(open(&w.a), 400);
    let set = |projects: Option<Value>| assert_eq!(bind(&w, &w.owner, &id, projects).0, 200);
    for (projects, expected) in [
        (json!([w.a]), vec!["a"]),
        (json!(["general"]), vec!["general"]),
        (json!([w.a, "general"]), vec!["a", "general"]),
        (json!([w.a, w.b]), vec!["a", "b", "b two"]),
        (json!([w.a, w.a, w.a]), vec!["a"]),
        (json!(["*"]), vec!["a", "general", "b", "b two"]),
        (json!([]), vec![]),
    ] {
        set(Some(projects.clone()));
        assert_eq!(sees(&w, &tool), expected, "{projects}");
        // the same credential, and what an older program sends leaves it as it was
        set(None);
        assert_eq!(
            sees(&w, &tool),
            expected,
            "{projects}, then a request without the field"
        );
    }
    assert_eq!(show()["project_scopes"][&id], json!([]));
    // the list replaces: b is gone, a is new
    set(Some(json!([w.b])));
    set(Some(json!([w.a])));
    assert_eq!(sees(&w, &tool), ["a"]);
    // the destination is still a condition of its own
    let mut body = json!({"principal_id": id, "destination": "none"});
    ok(
        &w.owner,
        "PUT",
        &format!("{}/sharing/bindings", w.base),
        Some(body.clone()),
    );
    assert_eq!(sees(&w, &tool), ["refused"]);
    body["destination"] = json!("tool");
    ok(
        &w.owner,
        "PUT",
        &format!("{}/sharing/bindings", w.base),
        Some(body),
    );
    assert_eq!(sees(&w, &tool), ["a"]);
}

#[test]
fn a_scope_that_cannot_be_meant_changes_nothing() {
    let w = world();
    let (tool, id) = connect_with(&w.owner, &workspace(&w), "bad", Some(json!([w.a])));
    let far = s(&ok(
        &w.owner,
        "POST",
        "/v1/workspaces",
        Some(json!({"name": "far"})),
    )["id"]);
    let foreign = s(&ok(
        &w.owner,
        "POST",
        &format!("/v1/workspaces/{far}/projects"),
        Some(json!({"name": "far"})),
    )["id"]);
    let missing = format!("{}{}", &w.b[..w.b.len() - 32], "0".repeat(32));
    let shared = || ok(&w.owner, "GET", &format!("{}/sharing", w.base), None);
    let before = shared();
    let ask = |projects: Value| {
        let body = json!({"principal_id": id, "destination": "tool", "projects": projects});
        call(
            &w.owner,
            "PUT",
            &format!("{}/sharing/bindings", w.base),
            Some(body),
        )
    };
    let unknown = ask(json!([missing]));
    assert_eq!(unknown.0, 400);
    let (other, plain) = (
        ask(json!([w.a, foreign])),
        unknown.1["error"]["message"].clone(),
    );
    assert_eq!(
        (other.0, &other.1["error"]["message"]),
        (400, &plain),
        "like an unknown one"
    );
    for bad in [
        json!([""]),
        json!(["*", w.a]),
        json!(["*", "general"]),
        json!(["GENERAL"]),
        json!([w.own]),
        json!(["a,b"]),
        json!([format!("{},{}", w.a, w.b)]),
        json!("*"),
        json!([1]),
        Value::Array(vec![json!("general"); 201]),
    ] {
        assert_eq!(ask(bad.clone()).0, 400, "{bad}");
    }
    assert_eq!(
        shared(),
        before,
        "neither the scope nor the destination was written"
    );
    assert_eq!(sees(&w, &tool), ["a"]);
    // a person has no scope: the owner's own access cannot be cut by accident
    let me = s(&ok(&w.owner, "GET", "/v1/me", None)["id"]);
    let (status, _) = bind(&w, &w.owner, &me, Some(json!([])));
    assert!(status == 400 || sees(&w, &w.owner).len() == 5);
}

#[test]
fn an_agent_cannot_touch_its_own_scope() {
    let w = world();
    let before = ok(&w.owner, "GET", &format!("{}/sharing", w.base), None);
    let me = s(&ok(&w.agent, "GET", "/v1/me", None)["id"]);
    assert_eq!(
        bind(&w, &w.agent, &me, Some(json!(["*"]))),
        (403, "FORBIDDEN".into())
    );
    assert_eq!(
        code(&w.agent, "GET", &format!("{}/sharing", w.base), None).0,
        403
    );
    let grant = json!({"read": true, "write": true, "verify": true, "admin": true});
    let path = format!("{}/grants/{me}", w.base);
    assert_eq!(code(&w.agent, "PUT", &path, Some(grant)).0, 403);
    assert_eq!(
        ok(&w.owner, "GET", &format!("{}/sharing", w.base), None),
        before
    );
}

/// The same credential and the same session, before and after the owner takes the project away.
#[test]
fn taking_a_project_away_works_at_once_for_the_old_token_and_session() {
    let w = world();
    let me = s(&ok(&w.agent, "GET", "/v1/me", None)["id"]);
    let context = |session: &str| {
        let body = json!({"session_id": session, "query": "codec"});
        call(&w.agent, "POST", &format!("{}/context", w.base), Some(body))
    };
    let made = context(&w.session);
    assert_eq!(made.0, 201);
    let receipt = s(&made.1["receipt"]["context_id"]);
    assert!(!receipt.is_empty(), "{}", made.1);
    let used = format!("{}/context/{receipt}", w.base);
    ok(&w.agent, "GET", &used, None);
    let patch = |rev: u64| {
        let body = json!({"expected_revision": rev, "content": format!("codec own {rev}")});
        code(
            &w.agent,
            "PATCH",
            &format!("{}/memories/{}", w.base, w.own),
            Some(body),
        )
    };
    assert_eq!(patch(1).0, 200);
    assert_eq!(
        bind(&w, &w.owner, &me, Some(json!(["general", w.b]))).0,
        200
    );
    assert_eq!(patch(2).0, 404);
    assert_ne!(context(&w.session).0, 201);
    for path in [
        used.clone(),
        format!("{used}/replay"),
        format!("{}/sessions/{}", w.base, w.session),
        format!("{}/memories/{}", w.base, w.own),
    ] {
        assert_eq!(code(&w.agent, "GET", &path, None).0, 404, "{path}");
    }
    assert_eq!(sees(&w, &w.agent), ["general", "b", "b two"]);
}

/// Records without a project belong to every project: a limited agent reads them if they are shared
/// and its scope says so, and never changes them, directly or through a relation.
#[test]
fn general_records_are_for_reading() {
    let w = world();
    let g = &w.general;
    let mem = |tail: &str| format!("{}/memories/{g}{tail}", w.base);
    let state = || {
        [
            ok(&w.owner, "GET", &mem(""), None),
            ok(&w.owner, "GET", &mem("/evidence"), None),
            ok(&w.owner, "GET", &format!("{}/relations", w.base), None),
        ]
    };
    let before = state();
    let forbidden = (403, "FORBIDDEN".to_string());
    let link = |kind: &str, src: &str, dst: &str| {
        let body = json!({"kind": kind, "src": src, "dst": dst});
        code(
            &w.agent,
            "POST",
            &format!("{}/relations", w.base),
            Some(body),
        )
    };
    let one = json!({"expected_revision": 1, "content": "changed"});
    for (m, path, body) in [
        (
            "POST",
            format!("{}/memories", w.base),
            json!({"title": "for all"}),
        ),
        ("PATCH", mem(""), one),
        ("POST", mem("/archive"), json!({"expected_revision": 1})),
        (
            "POST",
            mem("/evidence"),
            json!({"kind": "test_result", "reference": "x"}),
        ),
    ] {
        assert_eq!(
            code(&w.agent, m, &path, Some(body)),
            forbidden,
            "{m} {path}"
        );
    }
    assert_eq!(link("related_to", &w.own, g), forbidden);
    assert_eq!(link("supersedes", &w.own, g), forbidden);
    assert_eq!(link("depends_on", g, &w.own), forbidden);
    assert_eq!(state(), before);
    // resting an own record on it changes nothing about it
    assert!(link("depends_on", &w.own, g).0 < 300);
    // not shared: closed, whatever the scope says
    let label = json!({"privacy": "local_only"});
    ok(
        &w.owner,
        "PUT",
        &format!("{}/sharing/memories/{g}", w.base),
        Some(label),
    );
    assert_eq!(code(&w.agent, "GET", &mem(""), None).0, 404);
}

/// Pages, cursors and totals of a small page size say nothing of what is left out.
#[test]
fn pages_do_not_tell_of_other_projects() {
    let w = world();
    let mut path = format!("{}/memories?limit=1", w.base);
    let mut sizes = Vec::new();
    loop {
        let page = ok(&w.agent, "GET", &path, None);
        sizes.push(page["items"].as_array().unwrap().len());
        match page["next_cursor"].as_str() {
            Some(c) => path = format!("{}/memories?limit=1&cursor={c}", w.base),
            None => break,
        }
    }
    assert_eq!(
        sizes,
        [1, 1],
        "own and general, no empty page for the three hidden records"
    );
    let body = json!({"query": "codec", "limit": 2});
    let found = ok(&w.agent, "POST", &format!("{}/search", w.base), Some(body));
    assert_eq!(found["items"].as_array().unwrap().len(), 2);
    assert!(found["next_cursor"].is_null(), "{found}");
    // a cursor that names a hidden commit is like any broken one
    let ask = |c: &str| {
        code(
            &w.agent,
            "GET",
            &format!("{}/commits?cursor={c}", w.base),
            None,
        )
    };
    assert_eq!(ask(&w.commit), ask("c_00000000000000000000000000000000"));
}
