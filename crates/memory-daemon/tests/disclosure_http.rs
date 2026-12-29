//! ADR-0027 regression: a provider-bound or unbound agent must not obtain withheld records through
//! ANY API operation. Real daemon, real HTTP requests, synthetic vault. A withheld record is marked
//! with a unique string; no response to the agent may contain it or the record's identifier.

use memory_daemon::client::Client;
use memory_daemon::{Daemon, DaemonOptions};
use memory_storage::{InitOptions, VaultConfig, init_vault};
use serde_json::{Value, json};
use tempfile::TempDir;

const MARK: &str = "WITHHELDMARKER";

struct Fx {
    _dir: TempDir,
    daemon: Option<Daemon>,
    owner: Client,
}

impl Drop for Fx {
    fn drop(&mut self) {
        if let Some(d) = self.daemon.take() {
            d.stop();
        }
    }
}

fn fx() -> Fx {
    let dir = TempDir::new().unwrap();
    let init = init_vault(
        dir.path(),
        &InitOptions {
            config: VaultConfig::default(),
            ..Default::default()
        },
    )
    .unwrap();
    let daemon = Daemon::start(DaemonOptions::new(dir.path())).unwrap();
    let owner = Client::new(daemon.addr(), Some(init.owner_token));
    Fx {
        _dir: dir,
        daemon: Some(daemon),
        owner,
    }
}

fn call(c: &Client, m: &str, p: &str, b: Option<Value>) -> (u16, Value) {
    let r = c.send(m, p, b.as_ref(), &[]).unwrap();
    (r.status, r.json())
}

fn s(v: &Value) -> String {
    v.as_str().unwrap_or_default().to_string()
}

impl Fx {
    fn ok(&self, m: &str, p: &str, b: Option<Value>) -> Value {
        let (status, j) = call(&self.owner, m, p, b);
        assert!(status < 300, "{m} {p}: {status} {j}");
        j
    }
    fn agent(&self, ws: &str, name: &str) -> (String, Client) {
        let c = self.ok(
            "POST",
            "/v1/principals",
            Some(json!({"name": name, "kind": "agent"})),
        );
        let id = s(&c["principal"]["id"]);
        self.ok(
            "PUT",
            &format!("/v1/workspaces/{ws}/grants/{id}"),
            // even a verify and admin grant must not widen disclosure
            Some(json!({"read": true, "write": true, "verify": true, "admin": true})),
        );
        let addr = self.owner.addr;
        (id, Client::new(addr, Some(s(&c["token"]))))
    }
}

struct World {
    f: Fx,
    base: String,
    visible: String,
    hidden: String,
    agent_id: String,
    agent: Client,
    hidden_commit: String,
    hidden_event: String,
    hidden_checkpoint: String,
    owner_context: String,
    session: String,
    relation: String,
    evidence: String,
}

fn world() -> World {
    let f = fx();
    let ws = s(&f.ok("POST", "/v1/workspaces", Some(json!({"name": "w"})))["id"]);
    let base = format!("/v1/workspaces/{ws}");
    let mem = |title: &str, content: &str| {
        s(&f.ok(
            "POST",
            &format!("{base}/memories"),
            Some(json!({"title": title, "content": content})),
        )["memory"]["id"])
    };
    let visible = mem("codec public", "codec public content");
    let hidden = mem(&format!("codec {MARK}"), &format!("codec {MARK} content"));
    let relation = s(&f.ok(
        "POST",
        &format!("{base}/relations"),
        Some(json!({"kind": "depends_on", "src": visible, "dst": hidden})),
    )["relation"]["id"]);
    let evidence = s(&f.ok(
        "POST",
        &format!("{base}/memories/{hidden}/evidence"),
        Some(json!({"kind": "test_result", "reference": MARK})),
    )["evidence"]["id"]);
    let changed = f.ok(
        "PATCH",
        &format!("{base}/memories/{hidden}"),
        Some(json!({"expected_revision": 1, "content": format!("codec {MARK} two"), "message": MARK})),
    );
    let hidden_commit = s(&changed["commit"]["commit_id"]);
    f.ok(
        "POST",
        &format!("{base}/tags"),
        Some(json!({"name": "secret-tag", "message": MARK})),
    );
    let session = s(&f.ok(
        "POST",
        &format!("{base}/sessions"),
        Some(json!({"client_type": "owner"})),
    )["id"]);
    let hidden_event = s(&f.ok(
        "POST",
        &format!("{base}/events"),
        Some(json!({"events": [{
            "protocol": "kaiwen.event/0.1", "idempotency_key": "o1",
            "event_type": "USER_MESSAGE_CAPTURED", "client": {"type": "owner"},
            "source": {"kind": "test", "ref": "t"}, "payload": {"text": MARK}}]})),
    )["events"][0]["event_id"]);
    let hidden_checkpoint = s(&f.ok(
        "POST",
        &format!("{base}/checkpoints"),
        Some(json!({"session_id": session, "task": MARK,
                    "decisions": [{"memory_id": hidden, "revision": 2}]})),
    )["checkpoint"]["id"]);
    let owner_context = s(&f.ok(
        "POST",
        &format!("{base}/context"),
        Some(
            json!({"session_id": session, "query": "codec", "profile": "detailed",
                    "include_historical": true}),
        ),
    )["context_id"]);
    let (agent_id, agent) = f.agent(&ws, "cloud-agent");
    f.ok(
        "PUT",
        &format!("{base}/sharing/providers"),
        Some(json!({"name": "cloud", "level": "external"})),
    );
    f.ok(
        "PUT",
        &format!("{base}/sharing/memories/{visible}"),
        Some(json!({"privacy": "shareable"})),
    );
    World {
        f,
        base,
        visible,
        hidden,
        agent_id,
        agent,
        hidden_commit,
        hidden_event,
        hidden_checkpoint,
        owner_context,
        session,
        relation,
        evidence,
    }
}

/// Every read and every write that could return or confirm a record.
fn probes(w: &World) -> Vec<(&'static str, String, Option<Value>)> {
    let b = &w.base;
    let (v, h, c) = (&w.visible, &w.hidden, &w.hidden_commit);
    let mut p: Vec<(&'static str, String, Option<Value>)> = Vec::new();
    for path in [
        format!("{b}/memories"),
        format!("{b}/memories?validity=any&limit=1"),
        format!("{b}/memories/{v}"),
        format!("{b}/memories/{h}"),
        format!("{b}/memories/{v}/history?include_content=true"),
        format!("{b}/memories/{h}/history?include_content=true"),
        format!("{b}/memories/{v}/diff"),
        format!("{b}/memories/{h}/diff"),
        format!("{b}/memories/{v}/blame"),
        format!("{b}/memories/{h}/blame"),
        format!("{b}/memories/{v}/evidence"),
        format!("{b}/memories/{h}/evidence"),
        format!("{b}/commits"),
        format!("{b}/commits?limit=1"),
        format!("{b}/commits?memory_id={h}"),
        format!("{b}/commits?memory_id={v}"),
        format!("{b}/commits/{c}"),
        format!("{b}/commits/{c}/diff"),
        format!("{b}/commits/head"),
        format!("{b}/commits/secret-tag/diff"),
        format!("{b}/tags"),
        format!("{b}/relations"),
        format!("{b}/relations?include_removed=true"),
        format!("{b}/relations?memory_id={h}"),
        format!("{b}/events"),
        format!("{b}/events/{}", w.hidden_event),
        format!("{b}/sessions"),
        format!("{b}/checkpoints"),
        format!("{b}/checkpoints/{}", w.hidden_checkpoint),
        format!("{b}/context/{}", w.owner_context),
        format!("{b}/context/{}/replay", w.owner_context),
        format!("{b}/sharing"),
        format!("{b}/projects"),
        format!("{b}/sessions/{}", w.session),
        "/v1/status".to_string(),
        "/v1/workspaces".to_string(),
        "/v1/me".to_string(),
    ] {
        p.push(("GET", path, None));
    }
    let mut post = |path: String, body: Value| p.push(("POST", path, Some(body)));
    post(
        format!("{b}/search"),
        json!({"query": "codec", "validity": "any"}),
    );
    post(
        format!("{b}/search"),
        json!({"query": MARK.to_lowercase(), "validity": "any"}),
    );
    for id in [v, h] {
        post(
            format!("{b}/memories/{id}/impact"),
            json!({"proposal": "archive", "expected_revision": 1}),
        );
    }
    post(
        format!("{b}/memories/{v}/impact"),
        json!({"proposal": "revert_commit", "commit": c}),
    );
    post(format!("{b}/commits/{c}/revert"), json!({"confirm": true}));
    post(
        format!("{b}/memories/{h}/revert"),
        json!({"to_revision": 1, "expected_revision": 2}),
    );
    post(
        format!("{b}/memories/{h}/revalidate"),
        json!({"expected_revision": 2}),
    );
    post(
        format!("{b}/memories/{h}/archive"),
        json!({"expected_revision": 2}),
    );
    post(
        format!("{b}/memories/{h}/evidence"),
        json!({"kind": "test_result", "reference": "probe"}),
    );
    post(
        format!("{b}/evidence/{}/verify", w.evidence),
        json!({"state": "rejected"}),
    );
    post(
        format!("{b}/relations"),
        json!({"kind": "related_to", "src": v, "dst": h}),
    );
    post(format!("{b}/tags"), json!({"name": "mine"}));
    post(
        format!("{b}/checkpoints/{}/handoff", w.hidden_checkpoint),
        json!({}),
    );
    post(
        format!("{b}/checkpoints/{}/handoff", w.hidden_checkpoint),
        json!({"destination": "local"}),
    );
    post(format!("{b}/events/process"), json!({}));
    post(
        format!("{b}/context"),
        json!({"session_id": w.session, "query": "codec"}),
    );
    post(
        format!("{b}/context/{}/delivery", w.owner_context),
        json!({"state": "confirmed"}),
    );
    post(
        format!("{b}/checkpoints"),
        json!({"session_id": w.session, "task": "probe",
               "decisions": [{"memory_id": h, "revision": 2}]}),
    );
    for action in ["reset-context", "end", "resume"] {
        post(format!("{b}/sessions/{}/{action}", w.session), json!({}));
    }
    // allowed to an agent: what it is told about its own new records
    post(format!("{b}/memories"), json!({"title": "codec probe"}));
    post(format!("{b}/sessions"), json!({"client_type": "probe"}));
    post(
        format!("{b}/events"),
        json!({"events": [{
            "protocol": "kaiwen.event/0.1", "idempotency_key": "p1",
            "event_type": "USER_MESSAGE_CAPTURED", "client": {"type": "probe"},
            "source": {"kind": "test", "ref": "t"}, "payload": {"text": "probe"}}]}),
    );
    p.push((
        "PATCH",
        format!("{b}/memories/{h}"),
        Some(json!({"expected_revision": 1, "content": "probe"})),
    ));
    p.push(("DELETE", format!("{b}/relations/{}", w.relation), None));
    p
}

/// The leak check covers every operation of the contract that a principal without administrative or
/// owner rights may call: a new one fails here until it is probed (RC-1, RC-2, RC-4).
#[test]
fn every_operation_open_to_an_agent_is_probed_for_leaks() {
    let w = world();
    let probed: Vec<(&str, String)> = probes(&w)
        .into_iter()
        .map(|(m, path, _)| (m, path.split('?').next().unwrap().to_string()))
        .collect();
    let matches = |template: &str, path: &str| {
        let (t, p): (Vec<_>, Vec<_>) = (template.split('/').collect(), path.split('/').collect());
        t.len() == p.len() && t.iter().zip(&p).all(|(t, p)| t.starts_with('{') || t == p)
    };
    let catalogue: Value =
        serde_json::from_str(include_str!("../../../contracts/api-catalogue.json")).unwrap();
    let (mut open, mut missing) = (0, Vec::new());
    for o in catalogue["operations"].as_array().unwrap() {
        match o["auth"].as_str().unwrap() {
            "workspace_read" | "workspace_write" | "authenticated" => {}
            // refused to an agent by kind or right, or without any record in the answer
            "admin"
            | "workspace_admin"
            | "workspace_admin_user"
            | "workspace_verify_user"
            | "workspace_read_user"
            | "workspace_write_user"
            | "self_or_admin"
            | "none" => continue,
            other => panic!("unknown authorization class {other}: decide whether to probe it"),
        }
        open += 1;
        let (method, template) = (o["method"].as_str().unwrap(), o["path"].as_str().unwrap());
        if !probed
            .iter()
            .any(|(m, p)| *m == method && matches(template, p))
        {
            missing.push(format!("{method} {template}"));
        }
    }
    assert!(open > 40, "{open}");
    assert!(missing.is_empty(), "not probed: {missing:#?}");
}

fn assert_nothing_leaks(w: &World) {
    for (method, path, body) in probes(w) {
        let (status, j) = call(&w.agent, method, &path, body.clone());
        let text = j.to_string();
        assert!(!text.contains(MARK), "{method} {path} -> {status} {text}");
        // a response may echo an identifier the caller itself put in the request
        let asked = format!("{path}{}", body.map(|b| b.to_string()).unwrap_or_default());
        if !asked.contains(&w.hidden) {
            assert!(!text.contains(&w.hidden), "{method} {path} -> {text}");
        }
        assert!(status < 500, "{method} {path} -> {status} {text}");
    }
}

#[test]
fn a_provider_bound_agent_gets_nothing_withheld_from_any_operation() {
    let w = world();
    w.f.ok(
        "PUT",
        &format!("{}/sharing/bindings", w.base),
        Some(json!({"principal_id": w.agent_id, "destination": "cloud", "projects": ["*"]})),
    );
    assert_nothing_leaks(&w);
    // what is permitted still works
    let (b, v, h) = (&w.base, &w.visible, &w.hidden);
    let (status, got) = call(&w.agent, "GET", &format!("{b}/memories/{v}"), None);
    assert_eq!(status, 200, "{got}");
    let (_, list) = call(&w.agent, "GET", &format!("{b}/memories?validity=any"), None);
    assert_eq!(list["items"].as_array().unwrap().len(), 1, "{list}");
    assert!(list.as_object().unwrap().contains_key("next_cursor") && list["next_cursor"].is_null());
    // withheld and nonexistent records are indistinguishable
    let missing = "mem_00000000000000000000000000000000";
    let hid = call(&w.agent, "GET", &format!("{b}/memories/{h}"), None);
    let none = call(&w.agent, "GET", &format!("{b}/memories/{missing}"), None);
    assert_eq!(hid.0, 404);
    assert_eq!(hid.0, none.0);
    assert_eq!(hid.1["error"]["code"], none.1["error"]["code"]);
    assert_eq!(hid.1["error"]["message"], none.1["error"]["message"]);
    // nothing was changed by the probes
    let owner = w.f.ok("GET", &format!("{b}/memories/{h}"), None);
    assert_eq!(owner["revision"], 2);
    assert_eq!(owner["status"], "active");
}

#[test]
fn an_unbound_agent_fails_closed_and_a_local_one_keeps_access() {
    let w = world();
    assert_nothing_leaks(&w);
    let (b, v) = (&w.base, &w.visible);
    let (status, j) = call(&w.agent, "GET", &format!("{b}/memories/{v}"), None);
    assert_eq!(
        (status, j["error"]["code"].as_str()),
        (409, Some("SHARING_POLICY_UNKNOWN"))
    );
    // a caller-supplied claim changes nothing
    let (status, _) = call(
        &w.agent,
        "POST",
        &format!("{b}/search"),
        Some(json!({"query": "codec", "destination": "local"})),
    );
    assert_eq!(status, 400);
    w.f.ok(
        "PUT",
        &format!("{b}/sharing/bindings"),
        Some(json!({"principal_id": w.agent_id, "destination": "local", "projects": ["*"]})),
    );
    let (status, j) = call(&w.agent, "GET", &format!("{b}/memories/{}", w.hidden), None);
    assert_eq!(status, 200, "{j}");
}

#[test]
fn reverting_a_visible_commit_never_names_a_withheld_dependent() {
    let w = world();
    let b = &w.base;
    w.f.ok(
        "PUT",
        &format!("{b}/sharing/bindings"),
        Some(json!({"principal_id": w.agent_id, "destination": "cloud", "projects": ["*"]})),
    );
    // the agent's own record and change, so that it may revert them
    let (status, made) = call(
        &w.agent,
        "POST",
        &format!("{b}/memories"),
        Some(json!({"title": "base", "content": "base content"})),
    );
    assert_eq!(status, 201, "{made}");
    let v = &s(&made["memory"]["id"]);
    w.f.ok(
        "PUT",
        &format!("{b}/sharing/memories/{v}"),
        Some(json!({"privacy": "shareable"})),
    );
    let (status, changed) = call(
        &w.agent,
        "PATCH",
        &format!("{b}/memories/{v}"),
        Some(json!({"expected_revision": 1, "content": "base content two"})),
    );
    assert_eq!(status, 200, "{changed}");
    let commit = s(&changed["commit"]["commit_id"]);
    let dependent = s(&w.f.ok(
        "POST",
        &format!("{b}/memories"),
        Some(json!({"title": MARK, "content": MARK})),
    )["memory"]["id"]);
    w.f.ok(
        "POST",
        &format!("{b}/relations"),
        Some(json!({"kind": "depends_on", "src": dependent, "dst": v})),
    );
    let path = format!("{b}/commits/{commit}/revert");
    // first execution, then an idempotent replay
    for _ in 0..2 {
        let r = w
            .agent
            .send(
                "POST",
                &path,
                Some(&json!({"confirm": false})),
                &[("Idempotency-Key", "revert-1")],
            )
            .unwrap();
        let text = r.json().to_string();
        assert!(r.status == 200 || r.status == 409, "{} {text}", r.status);
        eprintln!("revert -> {} {text}", r.status);
        assert!(!text.contains(MARK), "{text}");
        assert!(!text.contains(&dependent), "{text}");
        assert!(!text.contains(&w.hidden), "{text}");
    }
}

#[test]
fn a_commit_that_touches_only_hidden_records_changes_nothing_a_restricted_agent_is_shown() {
    let w = world();
    w.f.ok(
        "PUT",
        &format!("{}/sharing/bindings", w.base),
        Some(json!({"principal_id": w.agent_id, "destination": "cloud", "projects": ["*"]})),
    );
    let session = s(&{
        let (status, j) = call(
            &w.agent,
            "POST",
            &format!("{}/sessions", w.base),
            Some(json!({"client_type": "synthetic-client"})),
        );
        assert!(status < 300, "{j}");
        j
    }["id"]);
    // everything that may differ between two compilations of the same state
    let same = |mut j: Value| {
        for k in ["context_id", "created_at", "latency_us"] {
            j[k] = Value::Null;
        }
        j
    };
    let shown = |c: &Client, session: &str| {
        let body = json!({"session_id": session, "query": "codec"});
        let (status, made) = call(c, "POST", &format!("{}/context", w.base), Some(body));
        assert_eq!(status, 201, "{made}");
        let id = s(&made["context_id"]);
        let (status, seen) = call(c, "GET", &format!("{}/context/{id}", w.base), None);
        assert_eq!(status, 200, "{seen}");
        let (status, sent) = call(
            c,
            "POST",
            &format!("{}/context/{id}/delivery", w.base),
            Some(json!({"state": "dispatched"})),
        );
        assert_eq!(status, 200, "{sent}");
        let (status, replay) = call(c, "GET", &format!("{}/context/{id}/replay", w.base), None);
        assert_eq!((status, &replay["fidelity"]), (200, &json!("exact")));
        (
            s(&made["text"]),
            [made["receipt"].clone(), seen, sent].map(same),
        )
    };
    let before = shown(&w.agent, &session);
    for r in &before.1 {
        // withheld, not replaced by another number
        assert!(r.as_object().unwrap().contains_key("memory_commit_seq"));
        assert_eq!(r["memory_commit_seq"], Value::Null);
    }
    w.f.ok(
        "POST",
        &format!("{}/memories", w.base),
        Some(json!({"title": format!("more {MARK}"), "content": "unrelated hidden text"})),
    );
    assert_eq!(shown(&w.agent, &session), before);
    // checkpoints carry the same number: withheld from the agent, exact for the owner
    let checkpoint = |c: &Client, session: &str| {
        let (status, j) = call(
            c,
            "POST",
            &format!("{}/checkpoints", w.base),
            Some(json!({"session_id": session, "task": "t", "remaining": ["r"]})),
        );
        assert!(status < 300, "{j}");
        let id = s(&j["checkpoint"]["id"]);
        let one = call(c, "GET", &format!("{}/checkpoints/{id}", w.base), None).1;
        let all = call(c, "GET", &format!("{}/checkpoints", w.base), None).1;
        let in_list = all["items"]
            .as_array()
            .unwrap()
            .iter()
            .find(|x| x["id"] == json!(id))
            .unwrap()
            .clone();
        [j, one]
            .map(|x| x["checkpoint"]["memory_commit_seq"].clone())
            .into_iter()
            .chain([in_list["memory_commit_seq"].clone()])
            .collect::<Vec<_>>()
    };
    assert_eq!(checkpoint(&w.agent, &session), vec![Value::Null; 3]);
    // the owner keeps the exact numbers
    let own = s(&w.f.ok(
        "POST",
        &format!("{}/sessions", w.base),
        Some(json!({"client_type": "synthetic-client"})),
    )["id"]);
    let owner = shown(&w.f.owner, &own);
    for n in checkpoint(&w.f.owner, &own)
        .into_iter()
        .chain(owner.1.iter().map(|r| r["memory_commit_seq"].clone()))
    {
        assert!(n.as_u64().is_some_and(|n| n > 0), "{n}");
    }
}

// ---------------------------------------------------------------- destination claims (WP-06C.6)

/// A workspace with a registered external provider `cloud`, a session for the owner (a USER
/// principal) and an agent with its own session. Synthetic data only.
struct Dest {
    f: Fx,
    base: String,
    owner_session: String,
    agent_id: String,
    agent: Client,
    agent_session: String,
}

fn dest_world() -> Dest {
    let f = fx();
    let ws = s(&f.ok("POST", "/v1/workspaces", Some(json!({"name": "d"})))["id"]);
    let base = format!("/v1/workspaces/{ws}");
    f.ok(
        "POST",
        &format!("{base}/memories"),
        Some(json!({"title": "codec public", "content": "codec public content"})),
    );
    f.ok(
        "PUT",
        &format!("{base}/sharing/providers"),
        Some(json!({"name": "cloud", "level": "external"})),
    );
    let owner_session = s(&f.ok(
        "POST",
        &format!("{base}/sessions"),
        Some(json!({"client_type": "owner"})),
    )["id"]);
    let (agent_id, agent) = f.agent(&ws, "dest-agent");
    let agent_session = s(&call(
        &agent,
        "POST",
        &format!("{base}/sessions"),
        Some(json!({"client_type": "agent"})),
    )
    .1["id"]);
    Dest {
        f,
        base,
        owner_session,
        agent_id,
        agent,
        agent_session,
    }
}

impl Dest {
    fn context(&self, c: &Client, session: &str, destination: Option<&str>) -> (u16, Value) {
        let mut body = json!({"session_id": session, "query": "codec"});
        if let Some(d) = destination {
            body["destination"] = json!(d);
        }
        call(c, "POST", &format!("{}/context", self.base), Some(body))
    }
    fn bind(&self, destination: &str) {
        self.f.ok(
            "PUT",
            &format!("{}/sharing/bindings", self.base),
            Some(json!({"principal_id": self.agent_id, "destination": destination, "projects": ["*"]})),
        );
    }
}

fn code(r: &(u16, Value)) -> (u16, Option<&str>) {
    (r.0, r.1["error"]["code"].as_str())
}

#[test]
fn a_user_naming_an_unknown_destination_gets_sharing_policy_unknown() {
    let d = dest_world();
    let r = d.context(&d.f.owner, &d.owner_session, Some("nowhere"));
    assert_eq!(code(&r), (409, Some("SHARING_POLICY_UNKNOWN")), "{}", r.1);
    // the request-side fix: omit the destination (a user means `local`), or name `local`
    let r = d.context(&d.f.owner, &d.owner_session, None);
    assert_eq!(r.0, 201, "{}", r.1);
    let r = d.context(&d.f.owner, &d.owner_session, Some("local"));
    assert_eq!(r.0, 201, "{}", r.1);
    // naming a registered provider is valid for a user too
    let r = d.context(&d.f.owner, &d.owner_session, Some("cloud"));
    assert_eq!(r.0, 201, "{}", r.1);
}

#[test]
fn an_agent_without_a_binding_gets_sharing_policy_unknown_whatever_it_requests() {
    let d = dest_world();
    for requested in [None, Some("local"), Some("cloud"), Some("nowhere")] {
        let r = d.context(&d.agent, &d.agent_session, requested);
        assert_eq!(
            code(&r),
            (409, Some("SHARING_POLICY_UNKNOWN")),
            "{requested:?}: {}",
            r.1
        );
    }
}

#[test]
fn a_bound_agent_may_narrow_but_not_widen_and_cannot_name_an_unknown_destination() {
    let d = dest_world();
    d.bind("cloud");
    // its own binding, and an omitted destination (= the binding)
    assert_eq!(d.context(&d.agent, &d.agent_session, None).0, 201);
    assert_eq!(d.context(&d.agent, &d.agent_session, Some("cloud")).0, 201);
    // wider than the binding (`local` is wider than an external provider): 403, not retryable
    let r = d.context(&d.agent, &d.agent_session, Some("local"));
    assert_eq!(code(&r), (403, Some("FORBIDDEN")), "{}", r.1);
    // not a configured provider: 409 SHARING_POLICY_UNKNOWN (correct or omit the destination)
    let r = d.context(&d.agent, &d.agent_session, Some("nowhere"));
    assert_eq!(code(&r), (409, Some("SHARING_POLICY_UNKNOWN")), "{}", r.1);
    // a binding to `local` then allows narrowing to the external provider
    d.bind("local");
    assert_eq!(d.context(&d.agent, &d.agent_session, Some("cloud")).0, 201);
}

// ------------------------------------------- hidden records must not show in what is answered

impl World {
    /// `world()` with the agent bound to the external provider, and a session of its own.
    fn bound() -> (World, String) {
        let w = world();
        w.f.ok(
            "PUT",
            &format!("{}/sharing/bindings", w.base),
            Some(json!({"principal_id": w.agent_id, "destination": "cloud", "projects": ["*"]})),
        );
        let session = w.session(&w.agent);
        (w, session)
    }
    fn session(&self, c: &Client) -> String {
        let body = json!({"client_type": "synthetic-client"});
        s(&self.sent(c, "POST", "sessions", Some(body))["id"])
    }
    /// A successful request below the workspace.
    fn sent(&self, c: &Client, m: &str, path: &str, b: Option<Value>) -> Value {
        let (status, j) = call(c, m, &format!("{}/{path}", self.base), b);
        assert!(status < 300, "{m} {path}: {status} {j}");
        j
    }
    /// The owner records a memory; `shared` lets the agent see it.
    fn memory(&self, title: &str, shared: bool) -> String {
        let body = json!({"title": title, "content": format!("{title} content")});
        let id = s(&self.sent(&self.f.owner, "POST", "memories", Some(body))["memory"]["id"]);
        if shared {
            self.label(&id, "shareable");
        }
        id
    }
    fn label(&self, id: &str, privacy: &str) {
        let body = json!({"privacy": privacy});
        self.sent(
            &self.f.owner,
            "PUT",
            &format!("sharing/memories/{id}"),
            Some(body),
        );
    }
    fn depends(&self, src: &str, dst: &str) {
        let body = json!({"kind": "depends_on", "src": src, "dst": dst});
        self.sent(&self.f.owner, "POST", "relations", Some(body));
    }
    fn checkpoint(&self, c: &Client, session: &str, task: &str, privacy: &str) -> String {
        let body = json!({"session_id": session, "task": task, "remaining": ["r"],
                          "privacy": privacy});
        s(&self.sent(c, "POST", "checkpoints", Some(body))["checkpoint"]["id"])
    }
}

/// RC-3: withheld checkpoints are skipped before the page is cut, so a short page never tells how
/// many there are.
#[test]
fn withheld_checkpoints_never_shorten_a_page() {
    let (w, session) = World::bound();
    let mut own: Vec<String> = (0..3)
        .map(|n| w.checkpoint(&w.agent, &session, &format!("own {n}"), "local_only"))
        .collect();
    own.reverse();
    let hidden = w.session(&w.f.owner);
    for n in 0..4 {
        w.checkpoint(&w.f.owner, &hidden, &format!("{MARK} {n}"), "local_only");
    }
    let ids = |c: &Client, path: &str| -> Vec<String> {
        w.sent(c, "GET", path, None)["items"]
            .as_array()
            .unwrap()
            .iter()
            .map(|x| s(&x["id"]))
            .collect()
    };
    assert_eq!(ids(&w.agent, "checkpoints?limit=2"), own[..2]);
    assert_eq!(ids(&w.agent, "checkpoints?limit=50"), own);
    let foreign = format!("checkpoints?session_id={hidden}&limit=2");
    assert!(ids(&w.agent, &foreign).is_empty());
    // the owner is not restricted: the newest come first, whoever wrote them
    let owner = ids(&w.f.owner, "checkpoints?limit=5");
    assert_eq!(owner.len(), 5);
    assert_eq!(owner[4], own[0]);
}

/// A change the reader may not see is not "memory changed after the checkpoint" for that reader.
#[test]
fn a_hidden_change_leaves_the_freshness_of_a_checkpoint_alone() {
    let (w, _) = World::bound();
    // written by the owner for sharing: an agent cannot widen a checkpoint of its own
    let session = w.session(&w.f.owner);
    let id = w.checkpoint(
        &w.f.owner,
        &session,
        "resume the synthetic task",
        "shareable",
    );
    let shown = |c: &Client| {
        let one = w.sent(c, "GET", &format!("checkpoints/{id}"), None);
        let handoff = w.sent(
            c,
            "POST",
            &format!("checkpoints/{id}/handoff"),
            Some(json!({})),
        );
        (one, handoff)
    };
    let before = shown(&w.agent);
    assert_eq!(before.0["freshness"], "current", "{}", before.0);
    w.memory(&format!("{MARK} later"), false);
    assert_eq!(shown(&w.agent), before);
    // the unrestricted owner is told, as before
    let owner = shown(&w.f.owner);
    assert_eq!(owner.0["freshness"], "needs_review", "{}", owner.0);
    // and so is the agent once something it may see has changed
    let visible = w.memory("codec later", true);
    let after = shown(&w.agent);
    assert_eq!(after.0["freshness"], "needs_review", "{}", after.0);
    assert_eq!(after.1["freshness"], "needs_review", "{}", after.1);
    assert!(!after.1.to_string().contains(&visible));
}

/// Not telling a reader about a hidden change must not turn an old summary into a current one.
#[test]
fn a_summary_that_cannot_be_judged_is_never_current() {
    let (w, _) = World::bound();
    let owner = &w.f.owner;
    let session = w.session(owner);
    let freshness = |c: &Client, id: &str| {
        let one = w.sent(c, "GET", &format!("checkpoints/{id}"), None);
        let path = format!("checkpoints/{id}/handoff");
        let handed = w.sent(c, "POST", &path, Some(json!({})));
        assert_eq!(one["freshness"], handed["freshness"], "{one} {handed}");
        s(&one["freshness"])
    };
    // the only record it rests on is corrected and hidden
    let fact = w.memory("codec fact", true);
    let body = json!({"session_id": session, "task": "use the old codec", "privacy": "shareable",
                      "decisions": [{"memory_id": fact, "revision": 1}]});
    let made = w.sent(owner, "POST", "checkpoints", Some(body));
    let resting = s(&made["checkpoint"]["id"]);
    assert_eq!(freshness(&w.agent, &resting), "current");
    w.label(&fact, "local_only");
    // the answer is the same before and after the hidden record changes
    assert_eq!(freshness(&w.agent, &resting), "needs_review");
    let path = format!("memories/{fact}");
    let body = json!({"expected_revision": 1, "content": "corrected"});
    w.sent(owner, "PATCH", &path, Some(body));
    assert_eq!(freshness(&w.agent, &resting), "needs_review");

    // a visible record changes in a commit that also names a hidden one, behind a long run of
    // commits the agent may not see
    let plain = w.checkpoint(owner, &session, "plain summary", "shareable");
    assert_eq!(freshness(&w.agent, &plain), "current");
    let body = json!({"expected_revision": 1, "content": "changed",
                      "message": format!("see {}", w.hidden)});
    let path = format!("memories/{}", w.visible);
    w.sent(owner, "PATCH", &path, Some(body));
    for n in 0..101 {
        w.memory(&format!("{MARK} {n}"), false);
    }
    assert_eq!(freshness(&w.agent, &plain), "needs_review");

    // a hidden record supersedes one the agent sees: only its validity changes
    let old = w.memory("codec old", true);
    let plain = w.checkpoint(owner, &session, "another plain summary", "shareable");
    assert_eq!(freshness(&w.agent, &plain), "current");
    let body = json!({"kind": "supersedes", "src": w.hidden, "dst": old});
    w.sent(owner, "POST", "relations", Some(body));
    let seen = w.sent(&w.agent, "GET", &format!("memories/{old}"), None);
    assert!(seen.to_string().contains("superseded"), "{seen}");
    assert_eq!(freshness(&w.agent, &plain), "needs_review");

    // a second hidden mark on it changes nothing the agent can see
    let plain = w.checkpoint(owner, &session, "one more summary", "shareable");
    let other = w.memory(&format!("{MARK} other"), false);
    let body = json!({"kind": "supersedes", "src": other, "dst": old});
    w.sent(owner, "POST", "relations", Some(body));
    assert_eq!(freshness(&w.agent, &plain), "current");

    // an agent without a destination can judge nothing, not even its own summary
    let (_, unbound) = w.f.agent(w.base.rsplit('/').next().unwrap(), "unbound");
    let own = w.checkpoint(&unbound, &w.session(&unbound), "own", "local_only");
    let one = w.sent(&unbound, "GET", &format!("checkpoints/{own}"), None);
    assert_eq!(one["freshness"], "needs_review", "{one}");
}

/// A summary that names an unknown record is not out of date for a reader who is shown everything.
#[test]
fn an_unknown_reference_does_not_outdate_a_checkpoint_for_the_owner() {
    let (w, _) = World::bound();
    let owner = &w.f.owner;
    let session = w.session(owner);
    let task = format!("see mem_{}", "0".repeat(32));
    let id = w.checkpoint(owner, &session, &task, "shareable");
    let path = format!("checkpoints/{id}");
    let one = w.sent(owner, "GET", &path, None);
    assert_eq!(one["freshness"], "current", "{one}");
    assert_eq!(one["outdated"], json!(false), "{one}");
    let handed = w.sent(owner, "POST", &format!("{path}/handoff"), Some(json!({})));
    assert!(handed.to_string().contains(&task), "{handed}");
    // the agent cannot tell an unknown record from a hidden one
    let one = w.sent(&w.agent, "GET", &path, None);
    assert_eq!(one["freshness"], "needs_review", "{one}");
}

/// A handoff withheld because it cannot be judged does not claim that memory changed.
#[test]
fn a_handoff_that_cannot_be_judged_claims_no_change() {
    let (w, _) = World::bound();
    let owner = &w.f.owner;
    let session = w.session(owner);
    let handoff = |id: &str| {
        let path = format!("checkpoints/{id}/handoff");
        let body = json!({"destination": "cloud"});
        w.sent(owner, "POST", &path, Some(body)).to_string()
    };
    let body = json!({"session_id": session, "task": "rests on a hidden record",
                      "privacy": "shareable",
                      "decisions": [{"memory_id": w.hidden, "revision": 1}]});
    let made = w.sent(owner, "POST", "checkpoints", Some(body));
    let id = s(&made["checkpoint"]["id"]);
    let text = handoff(&id);
    assert!(
        text.contains("NEEDS_REVIEW: what this summary rests on"),
        "{text}"
    );
    assert!(!text.contains("memory changed"), "{text}");
    assert!(!text.contains("rests on a hidden record"), "{text}");
    // once something this destination may see has changed, it says so
    w.memory("codec afterwards", true);
    let text = handoff(&id);
    assert!(
        text.contains("NEEDS_REVIEW: memory changed since"),
        "{text}"
    );
}

/// A newer checkpoint of the same session that the reader may not have does not outdate this one.
#[test]
fn a_hidden_newer_checkpoint_does_not_outdate_an_older_one() {
    let (w, _) = World::bound();
    let session = w.session(&w.f.owner);
    let id = w.checkpoint(&w.f.owner, &session, "first", "shareable");
    let shown = |c: &Client| {
        let one = w.sent(c, "GET", &format!("checkpoints/{id}"), None);
        let path = format!("checkpoints/{id}/handoff");
        (one, w.sent(c, "POST", &path, Some(json!({}))))
    };
    let before = shown(&w.agent);
    assert_eq!(before.0["outdated"], json!(false), "{}", before.0);
    w.checkpoint(&w.f.owner, &session, MARK, "local_only");
    assert_eq!(shown(&w.agent), before);
    assert_eq!(shown(&w.f.owner).0["outdated"], json!(true));
    // what the owner hands to the provider does not mention it either
    let path = format!("checkpoints/{id}/handoff");
    let body = json!({"destination": "cloud"});
    let handed = w.sent(&w.f.owner, "POST", &path, Some(body));
    assert_eq!(handed["outdated"], json!(false), "{handed}");
    w.checkpoint(&w.f.owner, &session, "third", "shareable");
    let after = shown(&w.agent);
    assert_eq!(after.0["outdated"], json!(true), "{}", after.0);
    assert_eq!(after.1["outdated"], json!(true), "{}", after.1);
}

/// The two lists of what an impact preview found unaffected, with records in them.
#[test]
fn an_impact_preview_does_not_show_that_a_hidden_support_exists() {
    let (w, _) = World::bound();
    let (root, other) = (w.memory("root", true), w.memory("other support", true));
    let (alone, helped) = (w.memory("alone", true), w.memory("helped", true));
    w.depends(&alone, &root);
    w.depends(&helped, &root);
    w.depends(&helped, &other);
    let preview = |c: &Client| {
        let body = json!({"proposal": "archive", "expected_revision": 1});
        let mut j = w.sent(c, "POST", &format!("memories/{root}/impact"), Some(body));
        // binds a write to everything the evaluation read; it names and counts nothing
        j["state_token"] = Value::Null;
        j
    };
    let before = preview(&w.agent);
    let rows = |j: &Value| j["unaffected_support"].as_array().unwrap().clone();
    assert_eq!(rows(&before).len(), 1, "{before}");
    assert_eq!(rows(&before)[0]["dependent"], json!(helped));
    assert_eq!(rows(&before)[0]["supports"], json!([other]));
    // `alone` now also rests on a record the agent may not see, and so does `helped`
    w.depends(&alone, &w.hidden);
    w.depends(&helped, &w.hidden);
    assert_eq!(preview(&w.agent), before);
    let owner = preview(&w.f.owner);
    assert_eq!(rows(&owner).len(), 2, "{owner}");
    assert!(owner.to_string().contains(&w.hidden));
}

/// `redacted` on a receipt says that something the reader was GIVEN is withheld now. It is never
/// set because of a record the reader was not given.
#[test]
fn a_receipt_is_flagged_only_for_records_its_reader_was_given() {
    let (w, session) = World::bound();
    let (first, second) = (
        w.memory("codec first", true),
        w.memory("codec second", true),
    );
    let body = json!({"session_id": session, "query": "codec"});
    let made = w.sent(&w.agent, "POST", "context", Some(body));
    let given = made["receipt"]["items"].to_string();
    assert!(given.contains(&first) && given.contains(&second), "{made}");
    let path = format!("context/{}", s(&made["context_id"]));
    let seen = w.sent(&w.agent, "GET", &path, None);
    assert_eq!(seen["redacted"], json!(false));
    w.memory(&format!("codec {MARK} more"), false);
    w.depends(&second, &w.hidden);
    assert_eq!(
        w.sent(&w.agent, "GET", &path, None)["redacted"],
        json!(false)
    );
    w.label(&second, "local_only");
    let after = w.sent(&w.agent, "GET", &path, None);
    assert_eq!(after["redacted"], json!(true), "{after}");
    assert!(!after.to_string().contains(&second), "{after}");
}

// ADR-0056 part A: commit and checkpoint numbers.

const NUMBERS: [&str; 7] = [
    "seq",
    "commit_seq",
    "memory_commit_seq",
    "processed_commit_seq",
    "parent_commit_id",
    "number",
    "policy_revision",
];

/// `(key, value)` of every number of a commit or a checkpoint in an answer.
fn numbers_in(j: &Value, out: &mut Vec<(String, Value)>) {
    match j {
        Value::Object(m) => {
            for (k, v) in m {
                if NUMBERS.contains(&k.as_str()) {
                    out.push((k.clone(), v.clone()));
                }
                numbers_in(v, out);
            }
        }
        Value::Array(a) => a.iter().for_each(|v| numbers_in(v, out)),
        _ => {}
    }
}

/// The same session of reads and writes for any caller: `(what, answer)`.
fn numbered_answers(w: &World, c: &Client) -> Vec<(&'static str, Value)> {
    let send = |m: &str, path: &str, key: &str, b: Value| {
        let k = ("Idempotency-Key", key);
        let path = format!("{}/{path}", w.base);
        let r = c.send(m, &path, Some(&b), &[k]).unwrap();
        assert!(r.status < 300, "{m} {path}: {} {}", r.status, r.json());
        r.json()
    };
    let read = |path: &str| w.sent(c, "GET", path, None);
    let mut out = Vec::new();
    let new = json!({"title": "codec own", "content": "text"});
    let made = send("POST", "memories", "k1", new.clone());
    let (id, commit) = (s(&made["memory"]["id"]), s(&made["commit"]["commit_id"]));
    w.label(&id, "shareable");
    let replay = send("POST", "memories", "k1", new);
    assert_eq!(replay["replayed"], json!(true));
    out.extend([("create", made), ("create again", replay)]);
    let body = json!({"expected_revision": 1, "content": "changed"});
    let path = format!("memories/{id}");
    out.push(("update", send("PATCH", &path, "k2", body)));
    let body = json!({"kind": "test_result", "reference": "run"});
    let path = format!("memories/{id}/evidence");
    out.push(("evidence", send("POST", &path, "k3", body)));
    let body = json!({"kind": "supports", "src": id, "dst": w.visible});
    let made = send("POST", "relations", "k4", body);
    let relation = format!("relations/{}", s(&made["relation"]["id"]));
    out.push(("relation", made));
    out.push(("relation removed", w.sent(c, "DELETE", &relation, None)));
    let body = json!({"name": "own-tag", "commit": commit});
    out.push(("tag", w.sent(c, "POST", "tags", Some(body))));
    out.push(("tags", read("tags")));
    out.push(("log", read("commits")));
    out.push(("log of one", read(&format!("commits?memory_id={id}"))));
    for reference in [commit.as_str(), "own-tag", "head"] {
        out.push(("commit", read(&format!("commits/{reference}"))));
        out.push(("diff", read(&format!("commits/{reference}/diff"))));
    }
    out.push(("history", read(&format!("memories/{id}/history"))));
    out.push(("blame", read(&format!("memories/{id}/blame"))));
    let body = json!({"title": "codec undone", "content": "text"});
    let undone = send("POST", "memories", "k5", body);
    w.label(&s(&undone["memory"]["id"]), "shareable");
    let undone = s(&undone["commit"]["commit_id"]);
    let path = format!("commits/{undone}/revert");
    out.push(("revert", send("POST", &path, "k6", json!({}))));
    let session = w.session(c);
    let body = json!({"session_id": session, "task": "own"});
    let made = w.sent(c, "POST", "checkpoints", Some(body));
    let path = format!("checkpoints/{}", s(&made["checkpoint"]["id"]));
    out.push(("checkpoint", made));
    out.push(("checkpoints", read("checkpoints")));
    out.push(("one checkpoint", read(&path)));
    let body = json!({"session_id": session, "query": "codec"});
    let made = w.sent(c, "POST", "context", Some(body));
    let path = format!("context/{}", s(&made["context_id"]));
    out.push(("context", made));
    out.push(("receipt", read(&path)));
    out
}

#[test]
fn a_restricted_agent_is_shown_no_commit_or_checkpoint_number() {
    let (w, _) = World::bound();
    for (what, j) in numbered_answers(&w, &w.agent) {
        let mut found = Vec::new();
        numbers_in(&j, &mut found);
        // the fields are there and empty, so that a client sees that they are withheld
        assert!(!found.is_empty(), "{what}: {j}");
        assert!(found.iter().all(|(_, v)| v.is_null()), "{what}: {found:?}");
    }
    // an unrestricted reader is shown them as before
    let (w, _) = World::bound();
    for (what, j) in numbered_answers(&w, &w.f.owner) {
        let mut found = Vec::new();
        numbers_in(&j, &mut found);
        // the first commit of the workspace has no parent
        let shown = found.iter().filter(|(k, _)| k != "parent_commit_id");
        assert!(shown.clone().count() > 0, "{what}: {j}");
        assert!(shown.clone().all(|(_, v)| !v.is_null()), "{what}: {j}");
    }
}

/// The text with identifiers numbered in order of appearance and times and digests removed.
fn anonymous(j: &Value, ids: &mut Vec<String>) -> Value {
    match j {
        Value::Object(m) => m
            .iter()
            .map(|(k, v)| {
                let timed = k == "at" || k.ends_with("_at") || k == "latency_us";
                // the digest of a query is keyed by the vault
                let digest =
                    ["context_sha256", "query_sha256", "state_token"].contains(&k.as_str());
                let v = if (timed || digest) && !v.is_null() {
                    json!("-")
                } else {
                    anonymous(v, ids)
                };
                (k.clone(), v)
            })
            .collect::<serde_json::Map<_, _>>()
            .into(),
        Value::Array(a) => a.iter().map(|v| anonymous(v, ids)).collect(),
        Value::String(t) => {
            let words = t.split_inclusive(|c: char| !c.is_ascii_alphanumeric() && c != '_');
            let named = words.map(|word| {
                let id = word.trim_end_matches(|c: char| !c.is_ascii_alphanumeric());
                let hex = id.rsplit('_').next().unwrap_or_default();
                if hex.len() != 32 || !hex.bytes().all(|b| b.is_ascii_hexdigit()) {
                    return word.to_string();
                }
                let n = ids.iter().position(|x| x == id).unwrap_or_else(|| {
                    ids.push(id.into());
                    ids.len() - 1
                });
                format!("<{n}>{}", &word[id.len()..])
            });
            json!(named.collect::<String>())
        }
        other => other.clone(),
    }
}

/// Two workspaces with the same visible content; only the second has more hidden activity.
#[test]
fn hidden_commits_and_checkpoints_change_no_answer() {
    let answers = |extra: bool| {
        let (w, _) = World::bound();
        let owner_session = w.session(&w.f.owner);
        let hide = |n: usize| {
            for i in 0..if extra { n } else { 0 } {
                let id = w.memory(&format!("{MARK} {i}"), false);
                w.label(&id, "local_only");
                w.checkpoint(&w.f.owner, &owner_session, MARK, "local_only");
            }
        };
        hide(3);
        w.memory("codec first", true);
        w.checkpoint(&w.f.owner, &owner_session, "shared one", "shareable");
        hide(2);
        let id = w.checkpoint(&w.f.owner, &owner_session, "shared two", "shareable");
        w.memory("codec second", true);
        let mut out = vec![w.sent(&w.agent, "GET", "commits", None)];
        hide(4);
        let handoff = format!("checkpoints/{id}/handoff");
        for (m, path, body) in [
            ("GET", "commits/head", None),
            ("GET", "commits/HEAD/diff", None),
            ("GET", "commits?limit=1", None),
            ("GET", "tags", None),
            ("GET", "checkpoints", None),
            ("POST", handoff.as_str(), Some(json!({}))),
            ("POST", "tags", Some(json!({"name": "at-head"}))),
        ] {
            out.push(w.sent(&w.agent, m, path, body));
        }
        let session = w.session(&w.agent);
        let body = json!({"session_id": session, "query": "first second"});
        let made = w.sent(&w.agent, "POST", "context", Some(body));
        assert!(made["receipt"]["items"].as_array().unwrap().len() >= 2);
        let receipt = format!("context/{}", s(&made["context_id"]));
        out.push(made);
        out.push(w.sent(&w.agent, "GET", &receipt, None));
        out.push(w.sent(&w.agent, "GET", &format!("{receipt}/replay"), None));
        out.extend(numbered_answers(&w, &w.agent).into_iter().map(|(_, j)| j));
        let mut ids = Vec::new();
        out.iter()
            .map(|j| anonymous(j, &mut ids))
            .collect::<Vec<_>>()
    };
    let (plain, busy) = (answers(false), answers(true));
    assert_eq!(plain.len(), busy.len());
    for (a, b) in plain.iter().zip(&busy) {
        assert_eq!(a, b);
    }
}

/// A number is refused before anything is looked up, so the answer says nothing about it.
#[test]
fn a_restricted_agent_cannot_probe_commit_numbers() {
    let (w, _) = World::bound();
    let seen = w.memory("codec seen", true);
    let ask = |c: &Client, n: &str| {
        let b = &w.base;
        [
            ("GET", format!("{b}/commits/{n}"), None),
            ("GET", format!("{b}/commits/{n}/diff"), None),
            ("POST", format!("{b}/commits/{n}/revert"), Some(json!({}))),
            (
                "POST",
                format!("{b}/memories/{seen}/impact"),
                Some(json!({"proposal": "revert_commit", "commit": n})),
            ),
            (
                "POST",
                format!("{b}/tags"),
                Some(json!({"name": format!("t{n}"), "commit": n})),
            ),
        ]
        .map(|(m, path, body)| {
            let (status, mut j) = call(c, m, &path, body);
            if let Some(e) = j["error"].as_object_mut() {
                e.remove("request_id");
            }
            (status, j)
        })
    };
    let first = ask(&w.agent, "1");
    for (status, j) in &first {
        assert_eq!(*status, 400, "{j}");
        assert_eq!(j["error"], first[0].1["error"]);
    }
    // hidden, visible, the head, beyond it, not a number of a commit at all
    for n in [
        "2",
        "3",
        "4",
        "5",
        "6",
        "7",
        "8",
        "0",
        "007",
        "99999999999999999999",
    ] {
        assert_eq!(ask(&w.agent, n), first, "{n}");
    }
    // the owner still names commits by number
    assert_eq!(
        call(&w.f.owner, "GET", &format!("{}/commits/1", w.base), None).0,
        200
    );
}

/// `head` is the newest commit the reader may see, and a log is walked with identifiers.
#[test]
fn head_and_the_log_cursor_pass_over_hidden_commits() {
    let (w, _) = World::bound();
    let titles = ["codec a", "codec b", "codec c"];
    for t in titles {
        w.memory(t, true);
        // more than one batch of commits the agent may not see
        for i in 0..if t == "codec b" { 101 } else { 1 } {
            w.memory(&format!("{MARK} {i}"), false);
        }
    }
    let newest = w.sent(&w.agent, "GET", "commits/head", None);
    assert!(newest.to_string().contains("codec c"), "{newest}");
    let owner = w.sent(&w.f.owner, "GET", "commits/head", None);
    assert!(owner.to_string().contains(MARK), "{owner}");

    let whole = w.sent(&w.agent, "GET", "commits", None);
    let id = |c: &Value| s(&c["commit"]["commit_id"]);
    let all: Vec<_> = whole["items"].as_array().unwrap().iter().map(id).collect();
    let (mut walked, mut cursor) = (Vec::new(), None::<String>);
    loop {
        let at = cursor.map(|c| format!("&cursor={c}")).unwrap_or_default();
        let page = w.sent(&w.agent, "GET", &format!("commits?limit=1{at}"), None);
        walked.extend(page["items"].as_array().unwrap().iter().map(id));
        match page["next_cursor"].as_str() {
            Some(c) => cursor = Some(c.into()),
            None => break,
        }
    }
    assert_eq!(walked, all);
    assert!(all.len() >= 3);

    // whatever is not a commit the reader may see is the same error
    w.sent(&w.f.owner, "POST", "tags", Some(json!({"name": "marked"})));
    let unknown = format!("{}{}", &all[0][..all[0].len() - 32], "0".repeat(32));
    let hidden = id(&owner);
    let ask = |c: &Client, cursor: &str| {
        let (status, mut j) = call(
            c,
            "GET",
            &format!("{}/commits?cursor={cursor}", w.base),
            None,
        );
        if let Some(e) = j["error"].as_object_mut() {
            e.remove("request_id");
        }
        (status, j)
    };
    let refused = ask(&w.agent, "3");
    assert_eq!(refused.0, 400, "{}", refused.1);
    for bad in [
        "1",
        "999",
        "head",
        "marked",
        unknown.as_str(),
        hidden.as_str(),
    ] {
        assert_eq!(ask(&w.agent, bad), refused, "{bad}");
    }
    assert_eq!(ask(&w.f.owner, "3"), refused);
    assert_eq!(ask(&w.f.owner, &hidden).0, 200);
}

#[test]
fn a_redaction_plan_reports_commit_messages_that_name_the_record() {
    let (w, _) = World::bound();
    let owner = &w.f.owner;
    let body = json!({"expected_revision": 1, "content": "changed",
                      "message": format!("aligned with {} codec {MARK}", w.hidden)});
    w.sent(
        owner,
        "PATCH",
        &format!("memories/{}", w.visible),
        Some(body),
    );
    let plan = json!({"memory_ids": [w.hidden], "dry_run": true});
    let planned = w.sent(owner, "POST", "redactions", Some(plan));
    let candidates = planned["candidate_commits"].clone();
    assert_eq!(candidates.as_array().unwrap().len(), 1, "{planned}");
    // named by the owner, in a new plan
    let mut request = json!({"memory_ids": [w.hidden], "commit_ids": candidates, "dry_run": true});
    let planned = w.sent(owner, "POST", "redactions", Some(request.clone()));
    assert_eq!(planned["candidate_commits"], json!([]));
    request["dry_run"] = json!(false);
    request["confirm"] = planned["token"].clone();
    let done = w.sent(owner, "POST", "redactions", Some(request));
    assert_eq!(done["dry_run"], json!(false));
    let left = w.sent(owner, "GET", "commits", None).to_string();
    assert!(!left.contains(MARK), "{left}");
}

/// A visible record that rests on a hidden one is left out with a reason. That it rests on
/// something unavailable is the one thing the reader learns: not what, how much, or what became of
/// it.
#[test]
fn an_unavailable_support_is_all_a_reader_learns_about_hidden_supports() {
    let answers = |supports: usize, then: &str| {
        let (w, session) = World::bound();
        let claim = w.memory("codec claim", true);
        let mut last = String::new();
        for i in 0..supports {
            last = w.memory(&format!("{MARK} {i}"), false);
            w.depends(&claim, &last);
        }
        let owner = &w.f.owner;
        let path = format!("memories/{last}");
        match then {
            "changed" => {
                let body = json!({"expected_revision": 1, "content": "other"});
                w.sent(owner, "PATCH", &path, Some(body));
            }
            "archived" => {
                let body = json!({"expected_revision": 1});
                w.sent(owner, "POST", &format!("{path}/archive"), Some(body));
            }
            "relabelled" => {
                w.label(&last, "shareable");
                w.label(&last, "local_only");
            }
            "disputed" => {
                let other = w.memory(&format!("{MARK} against"), false);
                let body = json!({"kind": "contradicts", "src": other, "dst": last});
                w.sent(owner, "POST", "relations", Some(body));
            }
            _ => {}
        }
        let body = json!({"session_id": session, "query": "codec claim"});
        let mut made = w.sent(&w.agent, "POST", "context", Some(body));
        assert!(!made.to_string().contains(MARK), "{made}");
        // listed by identifier, which is random: the claim first
        let listed = made["receipt"]["exclusions"].as_array_mut().unwrap();
        listed.sort_by_key(|e| s(&e["memory_id"]) != claim);
        assert_eq!(s(&listed[0]["memory_id"]), claim);
        let record = w.sent(&w.agent, "GET", &format!("memories/{claim}"), None);
        let mut ids = vec![claim];
        [made, record].map(|j| anonymous(&j, &mut ids))
    };
    let one = answers(1, "");
    let text = one[0]["receipt"]["exclusions"].to_string();
    assert!(text.contains("required_support_unavailable"), "{text}");
    assert_eq!(answers(3, ""), one, "how many");
    assert_eq!(answers(1, "relabelled"), one, "its sharing");
    // a record that may no longer hold is not shown as current; why is not shown
    let changed = answers(1, "changed");
    assert_eq!(changed[1]["validity"], json!("needs_review"));
    assert_eq!(changed[1]["validity_marks"], json!([]));
    for then in ["archived", "disputed"] {
        assert_eq!(answers(1, then), changed, "{then}");
    }
}

/// Between two visible records, hidden ones may lie: how many is not shown.
#[test]
fn the_number_of_hidden_records_on_a_path_is_not_shown() {
    let answers = |hops: usize| {
        let (w, _) = World::bound();
        let base = w.memory("codec base", true);
        let mut last = base.clone();
        for i in 0..hops {
            let hidden = w.memory(&format!("{MARK} {i}"), false);
            w.depends(&hidden, &last);
            last = hidden;
        }
        let claim = w.memory("codec claim", true);
        w.depends(&claim, &last);
        let mut out = Vec::new();
        for c in [&w.agent, &w.f.owner] {
            let body = json!({"proposal": "archive", "expected_revision": 1});
            let path = format!("memories/{base}/impact");
            out.push(w.sent(c, "POST", &path, Some(body)));
        }
        let body = json!({"expected_revision": 1, "content": "changed"});
        let changed = w.sent(&w.agent, "PATCH", &format!("memories/{base}"), Some(body));
        out.push(changed);
        for c in [&w.agent, &w.f.owner] {
            out.push(w.sent(c, "GET", &format!("memories/{claim}"), None));
        }
        let mut ids = vec![base, claim];
        let owner = [out.remove(1), out.pop().unwrap()];
        let agent: Vec<_> = out.iter().map(|j| anonymous(j, &mut ids)).collect();
        (agent, owner)
    };
    let (one, _) = answers(1);
    let (three, owner) = answers(3);
    assert_eq!(one, three);
    // the reader still learns that the claim is affected, and that its distance is withheld
    let affected = &one[0]["transitive_dependents"][0];
    assert_eq!(
        (&affected["depth"], &affected["path"]),
        (&Value::Null, &json!([]))
    );
    assert_eq!(one[1]["validity_changes"][0]["depth"], Value::Null);
    assert_eq!(one[2]["validity_marks"][0]["depth"], Value::Null);
    // the owner sees it
    assert_eq!(owner[1]["validity_marks"][0]["depth"], json!(4));
    let far = owner[0]["transitive_dependents"].as_array().unwrap();
    assert!(far.iter().any(|n| n["depth"] == json!(4)), "{far:?}");
}

/// RC-1 and RC-2 after a redaction, for the principal a UI would use: a user with read and write
/// access, who is restricted by no sharing policy. The owner names every candidate of the plan, and
/// what no plan finds: an event without a link, and a tag that quotes only a part of the title.
#[test]
fn after_a_redaction_no_read_returns_the_text_to_a_user() {
    let w = world();
    let made = w.f.ok(
        "POST",
        "/v1/principals",
        Some(json!({"name": "ui", "kind": "user"})),
    );
    let id = s(&made["principal"]["id"]);
    let ws = w.base.rsplit('/').next().unwrap();
    w.f.ok(
        "PUT",
        &format!("/v1/workspaces/{ws}/grants/{id}"),
        Some(json!({"read": true, "write": true})),
    );
    let ui = Client::new(w.f.owner.addr, Some(s(&made["token"])));
    // a second record quotes the first in its commit message
    let body = json!({"expected_revision": 1, "content": "codec public two",
                      "message": format!("as in {}", w.hidden)});
    let path = format!("memories/{}", w.visible);
    w.sent(&w.f.owner, "PATCH", &path, Some(body));
    let body = json!({"name": "quoting", "message": format!("before codec {MARK}")});
    w.sent(&w.f.owner, "POST", "tags", Some(body));
    let reads = || {
        let mut out = Vec::new();
        for (method, path, body) in probes(&w) {
            let read = method == "GET"
                || ["/search", "/handoff", "/context", "/impact"]
                    .iter()
                    .any(|end| path.ends_with(end));
            if read {
                let (status, j) = call(&ui, method, &path, body);
                assert!(status < 500, "{method} {path} -> {status} {j}");
                out.push((format!("{method} {path}"), status, j.to_string()));
            }
        }
        out
    };
    let before = reads();
    let told = |v: &[(String, u16, String)]| v.iter().filter(|r| r.2.contains(MARK)).count();
    assert!(
        told(&before) > 15,
        "the probes reach the text: {}",
        told(&before)
    );

    let mut request = json!({"memory_ids": [w.hidden], "event_ids": [w.hidden_event],
                             "tags": ["secret-tag"], "dry_run": true});
    let plan = w.sent(&w.f.owner, "POST", "redactions", Some(request.clone()));
    for (from, to) in [
        ("candidate_checkpoints", "checkpoint_ids"),
        ("candidate_commits", "commit_ids"),
    ] {
        request[to] = plan[from].clone();
    }
    assert_eq!(plan["candidate_tags"], json!(["quoting"]));
    request["tags"] = json!(["secret-tag", "quoting"]);
    assert_eq!(request["commit_ids"].as_array().unwrap().len(), 1, "{plan}");
    let plan = w.sent(&w.f.owner, "POST", "redactions", Some(request.clone()));
    request["dry_run"] = json!(false);
    request["confirm"] = plan["token"].clone();
    w.sent(&w.f.owner, "POST", "redactions", Some(request));

    for (what, status, text) in reads() {
        assert!(!text.contains(MARK), "{what} -> {status} {text}");
    }
}

// ADR-0057: the privacy change signal.

/// A user with the given grant on the workspace.
fn user(w: &World, name: &str, grant: Value) -> (String, Client) {
    let made = w.f.ok(
        "POST",
        "/v1/principals",
        Some(json!({"name": name, "kind": "user"})),
    );
    let id = s(&made["principal"]["id"]);
    w.sent(&w.f.owner, "PUT", &format!("grants/{id}"), Some(grant));
    let client = Client::new(w.f.owner.addr, Some(s(&made["token"])));
    (id, client)
}

fn signal(w: &World, c: &Client) -> (String, String) {
    let j = w.sent(c, "GET", "privacy-state", None);
    assert_eq!(j.as_object().unwrap().len(), 2, "nothing else is told: {j}");
    let t = (s(&j["vault_token"]), s(&j["privacy_token"]));
    assert!(t.0.len() == 64 && t.1.len() == 64 && t.0 != t.1, "{j}");
    t
}

/// Plan and confirm a redaction or a session purge as the owner.
fn confirmed(w: &World, path: &str, mut request: Value) {
    request["dry_run"] = json!(true);
    let plan = w.sent(&w.f.owner, "POST", path, Some(request.clone()));
    request["dry_run"] = json!(false);
    request["confirm"] = plan["token"].clone();
    w.sent(&w.f.owner, "POST", path, Some(request));
}

#[test]
fn the_privacy_signal_changes_exactly_when_held_content_must_go() {
    let mut w = world();
    let (id, ui) = user(&w, "ui", json!({"read": true, "write": true}));
    let (other_id, other) = user(&w, "other", json!({"read": true}));
    let start = signal(&w, &ui);
    assert_eq!(start.0, signal(&w, &other).0, "one vault");
    assert_ne!(start.1, signal(&w, &other).1, "a value per principal");

    // ordinary work, sharing and other people's rights change nothing
    let made = w.memory("signal", true);
    let path = format!("memories/{made}");
    let body = json!({"expected_revision": 1, "content": "signal two"});
    w.sent(&ui, "PATCH", &path, Some(body));
    let body = json!({"expected_revision": 2});
    w.sent(&ui, "POST", &format!("{path}/archive"), Some(body));
    w.sent(&ui, "POST", "tags", Some(json!({"name": "signal-tag"})));
    w.label(&w.visible, "local_only");
    let wider = json!({"read": true, "write": true});
    let path = format!("grants/{other_id}");
    w.sent(&w.f.owner, "PUT", &path, Some(wider));
    let second =
        s(&w.f.ok("POST", "/v1/workspaces", Some(json!({"name": "w2"})))["id"]);
    let there = format!("/v1/workspaces/{second}");
    let body = json!({"title": "elsewhere"});
    let m = s(&w.f.ok("POST", &format!("{there}/memories"), Some(body))["memory"]["id"]);
    let mut request = json!({"memory_ids": [m], "dry_run": true});
    let path = format!("{there}/redactions");
    let plan = w.f.ok("POST", &path, Some(request.clone()));
    request["dry_run"] = json!(false);
    request["confirm"] = plan["token"].clone();
    w.f.ok("POST", &path, Some(request));
    assert_eq!(signal(&w, &ui), start);

    // a plan is not a redaction; the confirmed one changes the workspace value only
    let ask = json!({"memory_ids": [w.hidden]});
    let mut plan = ask.clone();
    plan["dry_run"] = json!(true);
    w.sent(&w.f.owner, "POST", "redactions", Some(plan));
    assert_eq!(signal(&w, &ui), start);
    confirmed(&w, "redactions", ask);
    let redacted = signal(&w, &ui);
    assert_eq!(redacted.0, start.0);
    assert_ne!(redacted.1, start.1);

    // so does a purged session
    let path = format!("sessions/{}/purge", w.session);
    confirmed(&w, &path, json!({}));
    let purged = signal(&w, &ui);
    assert_ne!(purged.1, redacted.1);

    // and the caller's own rights, in both directions
    let path = format!("grants/{id}");
    w.sent(&w.f.owner, "PUT", &path, Some(json!({"read": true})));
    assert_ne!(signal(&w, &ui).1, purged.1);
    w.sent(
        &w.f.owner,
        "PUT",
        &path,
        Some(json!({"read": true, "write": true})),
    );
    assert_eq!(signal(&w, &ui), purged);

    // a restart of the daemon is not a change
    w.f.daemon.take().unwrap().stop();
    let daemon = Daemon::start(DaemonOptions::new(w.f._dir.path())).unwrap();
    let ui = Client::new(daemon.addr(), ui.token.clone());
    w.f.owner = Client::new(daemon.addr(), w.f.owner.token.clone());
    w.f.daemon = Some(daemon);
    assert_eq!(signal(&w, &ui), purged);

    // without a right there is no value at all
    w.sent(&w.f.owner, "PUT", &path, Some(json!({"read": false})));
    let url = format!("{}/privacy-state", w.base);
    assert_eq!(call(&ui, "GET", &url, None).0, 403);
    let none = "/v1/workspaces/ws_00000000000000000000000000000000/privacy-state";
    assert_eq!(call(&ui, "GET", none, None).0, 404);
}

/// An agent would learn from a changing value that the owner redacted something.
#[test]
fn no_agent_gets_the_privacy_signal() {
    let (w, _) = World::bound();
    let url = format!("{}/privacy-state", w.base);
    let (status, j) = call(&w.agent, "GET", &url, None);
    assert_eq!(status, 403, "{j}");
    confirmed(&w, "redactions", json!({"memory_ids": [w.hidden]}));
    assert_eq!(call(&w.agent, "GET", &url, None), (403, j));
}
