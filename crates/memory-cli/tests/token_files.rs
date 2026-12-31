//! Where the CLI puts credentials (ADR-0059): the real binary, a real daemon, synthetic vaults.

use memory_storage::acl;
use serde_json::Value;
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::mpsc;
use tempfile::TempDir;

struct Out {
    code: i32,
    text: String,
    json: Value,
}

struct Vault {
    tmp: TempDir,
}

impl Vault {
    fn new() -> Self {
        let v = Vault {
            tmp: TempDir::new().unwrap(),
        };
        assert_eq!(v.run(&["init"]).code, 0);
        assert_eq!(v.run(&["start"]).code, 0);
        v
    }
    fn path(&self, name: &str) -> PathBuf {
        self.tmp.path().join(name)
    }
    fn command(&self, args: &[&str]) -> Command {
        let mut c = Command::new(env!("CARGO_BIN_EXE_kaiwen-memory"));
        c.args(args)
            .arg("--json")
            .arg("--dir")
            .arg(self.path("vault"))
            .env_remove("KAIWEN_MEMORY_TOKEN")
            .env_remove("KAIWEN_MEMORY_DIR")
            .stdin(Stdio::null());
        c
    }
    fn run(&self, args: &[&str]) -> Out {
        let o = self.command(args).output().unwrap();
        let stdout = String::from_utf8_lossy(&o.stdout).to_string();
        let text = format!("{stdout}{}", String::from_utf8_lossy(&o.stderr));
        // no test here asks for a token on the terminal
        assert!(!text.contains("kwn_"), "a token was printed by {args:?}");
        Out {
            code: o.status.code().unwrap_or(-1),
            json: serde_json::from_str(stdout.trim()).unwrap_or(Value::Null),
            text,
        }
    }
    fn create(&self, name: &str, file: &Path) -> Out {
        self.run(&[
            "principal",
            "create",
            name,
            "--kind",
            "user",
            "--token-out",
            file.to_str().unwrap(),
        ])
    }
    /// The daemon of this vault, while its runtime file is there.
    fn pid(&self) -> Option<String> {
        let text = std::fs::read_to_string(self.path("vault").join("runtime.json")).ok()?;
        let j: Value = serde_json::from_str(&text).ok()?;
        Some(j["pid"].as_u64()?.to_string())
    }
    fn works(&self, file: &Path) -> bool {
        self.run(&["workspace", "list", "--token-file", file.to_str().unwrap()])
            .code
            == 0
    }
    /// The error names a principal that was revoked: revoking it again finds nothing to do.
    fn names_a_revoked_principal(&self, o: &Out) {
        assert!(o.text.contains("was revoked"), "{}", o.text);
        let id = o
            .text
            .split_whitespace()
            .find(|w| w.starts_with("pr_"))
            .unwrap_or_else(|| panic!("{}", o.text));
        assert_eq!(self.run(&["principal", "revoke", id]).code, 1);
    }
}

impl Drop for Vault {
    fn drop(&mut self) {
        // a failed test may leave a daemon that accepts no token: end the one of this vault
        let pid = self.pid();
        if self.run(&["stop"]).code != 0
            && let Some(pid) = pid
        {
            end_process(&pid);
        }
    }
}

fn end_process(pid: &str) -> bool {
    #[cfg(windows)]
    let ended = Command::new(r"C:\Windows\System32\taskkill.exe")
        .args(["/F", "/PID", pid])
        .output();
    #[cfg(unix)]
    let ended = Command::new("/bin/kill").args(["-9", pid]).output();
    ended.is_ok_and(|o| o.status.success())
}

/// New files in this directory are open to every account.
fn open_to_all(dir: &Path) {
    std::fs::create_dir_all(dir).unwrap();
    #[cfg(windows)]
    assert!(
        Command::new(r"C:\Windows\System32\icacls.exe")
            .arg(dir)
            .args(["/grant", "*S-1-1-0:(OI)(CI)F"])
            .output()
            .unwrap()
            .status
            .success()
    );
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(dir, std::fs::Permissions::from_mode(0o777)).unwrap();
    }
}

fn private(file: &Path) {
    let st = acl::check_secret(file);
    assert!(st.restricted, "{}: {}", file.display(), st.detail);
}

fn files(dir: &Path) -> Vec<String> {
    let mut v: Vec<_> = std::fs::read_dir(dir)
        .unwrap()
        .map(|e| e.unwrap().file_name().to_string_lossy().into_owned())
        .collect();
    v.sort();
    v
}

#[test]
fn every_exported_token_is_private_also_in_a_shared_directory() {
    let v = Vault::new();
    let shared = v.path("shared");
    open_to_all(&shared);
    let (a, b) = (shared.join("a.token"), shared.join("b.token"));
    let o = v.create("bob", &a);
    assert_eq!(o.code, 0, "{}", o.text);
    private(&a);
    assert!(v.works(&a));
    let id = o.json["principal_id"].as_str().unwrap().to_string();
    let o = v.run(&[
        "token",
        "rotate",
        "--principal",
        &id,
        "--token-out",
        b.to_str().unwrap(),
    ]);
    assert_eq!(o.code, 0, "{}", o.text);
    private(&b);
    assert!(!v.works(&a) && v.works(&b));
    // rotating one's own token in place
    let o = v.run(&["token", "rotate", "--token-file", b.to_str().unwrap()]);
    assert_eq!(o.code, 0, "{}", o.text);
    private(&b);
    assert!(v.works(&b));
    assert_eq!(files(&shared), ["a.token", "b.token"]);
}

#[test]
fn a_destination_that_cannot_be_used_changes_nothing() {
    let v = Vault::new();
    let taken = v.path("taken.token");
    std::fs::write(&taken, "keep me").unwrap();
    for bad in [taken.clone(), v.path("missing").join("t"), v.path("vault")] {
        let o = v.create("never-made", &bad);
        assert_eq!(o.code, 1, "{}", o.text);
    }
    assert_eq!(std::fs::read_to_string(&taken).unwrap(), "keep me");
    let good = v.path("bob.token");
    let o = v.create("bob", &good);
    let id = o.json["principal_id"].as_str().unwrap().to_string();
    let o = v.run(&[
        "token",
        "rotate",
        "--principal",
        &id,
        "--token-out",
        v.path("missing").join("t").to_str().unwrap(),
    ]);
    assert_eq!(o.code, 1);
    assert!(v.works(&good), "a refused rotation keeps the old token");
    // a request that the daemon refuses leaves no file behind
    let o = v.run(&[
        "principal",
        "create",
        "x",
        "--kind",
        "robot",
        "--token-out",
        v.path("x.token").to_str().unwrap(),
    ]);
    assert_eq!(o.code, 1, "{}", o.text);
    assert!(!v.path("x.token").exists());
    // a name can be used once: it is still free, so nothing was ever created
    assert_eq!(v.create("never-made", &v.path("n.token")).code, 0);
    assert_eq!(v.create("never-made", &v.path("m.token")).code, 1);
    assert!(!v.path("m.token").exists());
}

#[test]
fn a_client_credential_is_never_put_over_another_one_and_can_be_renewed() {
    let v = Vault::new();
    let ws = v.run(&["workspace", "create", "w"]).json["id"]
        .as_str()
        .unwrap()
        .to_string();
    let project = v.path("project");
    std::fs::create_dir_all(&project).unwrap();
    let credentials = v.path("vault").join("credentials");
    let place = credentials.join("codex.token");
    let connect = || {
        v.run(&[
            "connect",
            "codex",
            "--workspace",
            &ws,
            "--project-dir",
            project.to_str().unwrap(),
            "--all-projects",
            "--plugin",
        ])
    };
    // something is in the way: nothing is made, and it stays
    std::fs::create_dir(&place).unwrap();
    assert_eq!(connect().code, 1);
    std::fs::remove_dir(&place).unwrap();
    // an interrupted `connect` left a live credential without a profile: it is named, not replaced
    assert_eq!(v.create("left-over", &place).code, 0);
    let o = connect();
    assert_eq!(o.code, 1);
    let id = o
        .text
        .split_whitespace()
        .find(|w| w.starts_with("pr_"))
        .unwrap_or_else(|| panic!("{}", o.text))
        .trim_end_matches('`')
        .to_string();
    assert!(v.works(&place));
    assert_eq!(v.run(&["principal", "revoke", &id]).code, 0);
    std::fs::remove_file(&place).unwrap();
    let o = connect();
    assert_eq!(o.code, 0, "{}", o.text);
    private(&place);
    let first = std::fs::read_to_string(&place).unwrap();
    let o = v.run(&["integration", "rotate", "codex"]);
    assert_eq!(o.code, 0, "{}", o.text);
    private(&place);
    let second = std::fs::read_to_string(&place).unwrap();
    assert!(first != second && v.works(&place));
    // disconnected and connected again: a new principal, although the old one keeps its name
    let path = project.to_str().unwrap();
    assert_eq!(
        v.run(&["disconnect", "codex", "--project-dir", path]).code,
        0
    );
    assert!(!place.exists());
    let o = connect();
    assert_eq!(o.code, 0, "{}", o.text);
    assert!(v.works(&place));
}

#[test]
fn a_failure_after_the_principal_was_made_ends_its_credential() {
    let v = Vault::new();
    let ws = v.run(&["workspace", "create", "w"]).json["id"]
        .as_str()
        .unwrap()
        .to_string();
    let project = v.path("project");
    std::fs::create_dir_all(&project).unwrap();
    // the daemon refuses the label, after the principal, its token and its grants exist
    let o = v.run(&[
        "connect",
        "codex",
        "--workspace",
        &ws,
        "--project-dir",
        project.to_str().unwrap(),
        "--all-projects",
        "--plugin",
        "--share-new",
        "no-such-label",
    ]);
    assert_eq!(o.code, 1, "{}", o.text);
    assert_eq!(files(&v.path("vault").join("credentials")), ["owner.token"]);
    v.names_a_revoked_principal(&o);
}

#[test]
fn the_owner_token_is_reset_in_place_and_stays_private() {
    let v = Vault::new();
    let file = v.path("vault").join("credentials").join("owner.token");
    let old = std::fs::read_to_string(&file).unwrap();
    // refused while the daemon runs: the token in force stays
    assert_eq!(v.run(&["token", "reset-owner"]).code, 1);
    assert_eq!(std::fs::read_to_string(&file).unwrap(), old);
    v.run(&["stop"]);
    let o = v.run(&["token", "reset-owner"]);
    assert_eq!(o.code, 0, "{}", o.text);
    private(&file);
    assert_ne!(std::fs::read_to_string(&file).unwrap(), old);
    v.run(&["start"]);
    assert!(v.works(&file));
    assert_eq!(files(file.parent().unwrap()), ["owner.token"]);
}

/// The file in use is held open without sharing, so the last step of a rotation fails after the
/// daemon already took the new token. The new one must be recoverable without being printed.
#[cfg(windows)]
#[test]
fn a_rotation_that_cannot_replace_the_file_says_where_the_new_token_is() {
    use std::os::windows::fs::OpenOptionsExt;
    let v = Vault::new();
    let file = v.path("bob.token");
    assert_eq!(v.create("bob", &file).code, 0);
    // others may read it, nobody may replace it
    let held = std::fs::OpenOptions::new()
        .read(true)
        .share_mode(1)
        .open(&file)
        .unwrap();
    let o = v.run(&["token", "rotate", "--token-file", file.to_str().unwrap()]);
    assert_eq!(o.code, 1);
    drop(held);
    let left = files(v.tmp.path())
        .into_iter()
        .find(|n| n.starts_with("bob.token.") && n.ends_with(".new"))
        .expect("the private copy is kept");
    assert!(o.text.contains(&left), "{}", o.text);
    private(&v.path(&left));
    assert!(v.works(&v.path(&left)) && !v.works(&file));
}

// ------------------------------------------------ interrupted between the daemon and the file

/// What happens to the answer of the daemon to a request that makes a token.
#[derive(Clone, Copy, PartialEq, Debug)]
enum Answer {
    Lost,
    CutOff,
    /// It never comes: the time to kill the program.
    Held,
}

/// Stands between the program and the real daemon. The daemon does the work; only the answer to a
/// request that makes a token is spoiled.
struct Between {
    runtime: PathBuf,
    before: String,
    held: mpsc::Receiver<()>,
}

impl Between {
    fn new(v: &Vault, answer: Answer) -> Self {
        let runtime = v.path("vault").join("runtime.json");
        let before = std::fs::read_to_string(&runtime).unwrap();
        let mut j: Value = serde_json::from_str(&before).unwrap();
        let daemon = j["address"].as_str().unwrap().to_string();
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let here = listener.local_addr().unwrap().to_string();
        j["address"] = Value::String(here.clone());
        std::fs::write(&runtime, j.to_string()).unwrap();
        let (tell, held) = mpsc::channel();
        std::thread::spawn(move || {
            for c in listener.incoming() {
                let mut c = c.unwrap();
                let request = read_request(&mut c).replace(&here, &daemon);
                let first = request.lines().next().unwrap_or("").to_string();
                let mut d = TcpStream::connect(&daemon).unwrap();
                d.write_all(request.as_bytes()).unwrap();
                let mut reply = Vec::new();
                d.read_to_end(&mut reply).unwrap();
                if first.contains("/rotate-token") || first.starts_with("POST /v1/principals HTTP")
                {
                    assert!(reply.starts_with(b"HTTP/1.1 20"), "the daemon did it");
                    match answer {
                        Answer::Lost => continue,
                        Answer::CutOff => reply.truncate(reply.len() - 5),
                        Answer::Held => {
                            tell.send(()).unwrap();
                            std::thread::sleep(std::time::Duration::from_secs(60));
                        }
                    }
                }
                let _ = c.write_all(&reply);
            }
        });
        Between {
            runtime,
            before,
            held,
        }
    }
    /// Talk to the daemon directly again.
    fn end(self) {
        std::fs::write(&self.runtime, &self.before).unwrap();
    }
}

fn read_request(c: &mut TcpStream) -> String {
    let mut buf = Vec::new();
    let mut byte = [0u8; 1];
    while !buf.ends_with(b"\r\n\r\n") && c.read(&mut byte).unwrap_or(0) == 1 {
        buf.push(byte[0]);
    }
    let head = String::from_utf8(buf).unwrap();
    let length = head
        .lines()
        .find_map(|l| l.strip_prefix("Content-Length: "))
        .map_or(0, |n| n.parse().unwrap());
    let mut body = vec![0; length];
    c.read_exact(&mut body).unwrap();
    head + &String::from_utf8(body).unwrap()
}

#[test]
fn a_lost_answer_is_not_success_and_the_way_back_works() {
    let v = Vault::new();
    for (i, answer) in [Answer::Lost, Answer::CutOff].into_iter().enumerate() {
        let file = v.path(&format!("bob{i}.token"));
        let o = v.create(&format!("bob{i}"), &file);
        let id = o.json["principal_id"].as_str().unwrap().to_string();
        let old = std::fs::read_to_string(&file).unwrap();

        let between = Between::new(&v, answer);
        let o = v.run(&["token", "rotate", "--token-file", file.to_str().unwrap()]);
        assert_eq!(o.code, 1, "{answer:?}: {}", o.text);
        assert!(o.text.contains("may have been rotated"), "{}", o.text);
        // a new principal whose token never arrived
        let lost = v.path("lost.token");
        let o = v.create(&format!("lost{i}"), &lost);
        assert_eq!(o.code, 1, "{answer:?}: {}", o.text);
        assert!(o.text.contains("may have been made"), "{}", o.text);
        assert!(!lost.exists());
        between.end();

        // the daemon did rotate: the old token is dead, its file is untouched, nothing is left over
        assert_eq!(std::fs::read_to_string(&file).unwrap(), old);
        let o = v.run(&["workspace", "list", "--token-file", file.to_str().unwrap()]);
        assert_eq!(o.code, 1);
        assert!(o.text.contains("--principal ID --token-out"), "{}", o.text);
        assert!(!files(v.tmp.path()).iter().any(|n| n.ends_with(".new")));
        // the way that the message gives
        let again = v.path(&format!("again{i}.token"));
        let again_s = again.to_str().unwrap();
        let o = v.run(&[
            "token",
            "rotate",
            "--principal",
            &id,
            "--token-out",
            again_s,
        ]);
        assert_eq!(o.code, 0, "{}", o.text);
        private(&again);
        assert!(v.works(&again));
    }
}

#[test]
fn a_rotation_of_the_owner_that_is_killed_can_be_repaired() {
    let v = Vault::new();
    let place = v.path("vault").join("credentials");
    let file = place.join("owner.token");
    let old = std::fs::read_to_string(&file).unwrap();
    let between = Between::new(&v, Answer::Held);
    let mut child = v
        .command(&["token", "rotate"])
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .unwrap();
    between
        .held
        .recv_timeout(std::time::Duration::from_secs(30))
        .unwrap();
    child.kill().unwrap();
    child.wait().unwrap();
    between.end();

    // the token in force is lost. What is left is the old file and an empty private one
    assert_eq!(std::fs::read_to_string(&file).unwrap(), old);
    assert!(!v.works(&file));
    let left: Vec<_> = files(&place)
        .into_iter()
        .filter(|n| n.ends_with(".new"))
        .collect();
    assert_eq!(left.len(), 1);
    private(&place.join(&left[0]));
    assert_eq!(std::fs::metadata(place.join(&left[0])).unwrap().len(), 0);

    // `stop` needs the token too: it names the process instead
    let pid = v.pid().unwrap();
    let o = v.run(&["stop"]);
    assert_eq!(o.code, 1);
    assert!(
        o.text.contains(&format!("end the process {pid}")) && o.text.contains("reset-owner"),
        "{}",
        o.text
    );
    assert!(end_process(&pid));
    let deadline = std::time::Instant::now() + std::time::Duration::from_secs(20);
    let o = loop {
        let o = v.run(&["token", "reset-owner"]);
        if o.code == 0 || std::time::Instant::now() > deadline {
            break o;
        }
        std::thread::sleep(std::time::Duration::from_millis(100));
    };
    assert_eq!(o.code, 0, "{}", o.text);
    private(&file);
    assert_eq!(v.run(&["start"]).code, 0);
    assert!(v.works(&file));
}

/// macOS: the directory hands an entry down that lets others read, whatever the mode says.
#[cfg(target_os = "macos")]
#[test]
fn mac_a_directory_that_lets_others_in_changes_nothing() {
    let chmod = |how: &[&str], p: &Path| {
        let o = Command::new("/bin/chmod")
            .args(how)
            .arg(p)
            .output()
            .unwrap();
        assert!(o.status.success());
    };
    let entry = "everyone allow read,search,file_inherit,directory_inherit";
    let v = Vault::new();
    let shared = v.path("shared");
    std::fs::create_dir(&shared).unwrap();
    let file = shared.join("bob.token");
    let o = v.create("bob", &file);
    assert_eq!(o.code, 0, "{}", o.text);
    let id = o.json["principal_id"].as_str().unwrap().to_string();
    chmod(&["+a", entry], &shared);
    let (new, new_s) = (shared.join("n.token"), shared.join("n.token"));
    let o = v.create("never-made", &new);
    assert!(o.code == 1 && o.text.contains("chmod -N"), "{}", o.text);
    let new_s = new_s.to_str().unwrap();
    let o = v.run(&["token", "rotate", "--principal", &id, "--token-out", new_s]);
    assert!(
        o.code == 1 && o.text.contains("nothing was rotated"),
        "{}",
        o.text
    );
    let o = v.run(&["token", "rotate", "--token-file", file.to_str().unwrap()]);
    assert!(
        o.code == 1 && o.text.contains("nothing was rotated"),
        "{}",
        o.text
    );
    assert!(v.works(&file), "the old token still works");
    assert_eq!(files(&shared), ["bob.token"]);
    // the name is still free: no principal was made
    assert_eq!(v.create("never-made", &v.path("n.token")).code, 0);

    // a new vault in such a place stops before there is a database, and works once it is repaired
    let place = v.path("open");
    std::fs::create_dir(&place).unwrap();
    chmod(&["+a", entry], &place);
    let dir = place.join("vault");
    let init = || {
        Command::new(env!("CARGO_BIN_EXE_kaiwen-memory"))
            .args(["init", "--dir"])
            .arg(&dir)
            .env_remove("KAIWEN_MEMORY_DIR")
            .output()
            .unwrap()
    };
    let o = init();
    let text = String::from_utf8_lossy(&o.stderr).to_string();
    assert!(!o.status.success() && text.contains("chmod -N"), "{text}");
    assert!(files(&dir.join("credentials")).is_empty());
    chmod(&["-R", "-N"], &place);
    assert!(init().status.success());
    private(&dir.join("credentials").join("owner.token"));
}
