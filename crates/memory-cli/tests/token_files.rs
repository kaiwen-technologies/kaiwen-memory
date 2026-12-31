//! Where the CLI puts credentials (ADR-0059): the real binary, a real daemon, synthetic vaults.

use memory_storage::acl;
use serde_json::Value;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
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
    fn run(&self, args: &[&str]) -> Out {
        let o = Command::new(env!("CARGO_BIN_EXE_kaiwen-memory"))
            .args(args)
            .arg("--json")
            .arg("--dir")
            .arg(self.path("vault"))
            .env_remove("KAIWEN_MEMORY_TOKEN")
            .env_remove("KAIWEN_MEMORY_DIR")
            .stdin(Stdio::null())
            .output()
            .unwrap();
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
        let _ = self.run(&["stop"]);
    }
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
    let st = acl::check(file);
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
