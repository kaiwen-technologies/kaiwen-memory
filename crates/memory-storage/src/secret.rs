//! Files that hold a credential (ADR-0059).
//!
//! The rule: a secret is written only through a handle to a file that **this process created** and
//! whose rights were checked **on that handle** while the file was still empty. There is no moment
//! at which the secret is in a file that others may open.
//!
//! * Windows: `CreateFileW(CREATE_NEW)` with an explicit security descriptor (this user only, no
//!   inheritance) and no sharing, so nobody can open, rename or delete the file while it is written.
//! * Unix: `O_CREAT | O_EXCL` with mode 0600. macOS: also no access list that lets others in, see
//!   `mac_acl`; an account that opened the file while it was empty never sees a secret in it.
//! * Neither follows a link at the destination, and neither overwrites anything.
//! * A file system that ignores rights (FAT, some network shares) is refused, not trusted.
//!
//! [`SecretFile`] is made before the credential is issued, so that a destination that cannot be
//! used stops the operation while nothing has happened. Dropped without
//! [`SecretFile::publish`], it removes its file.
//!
//! Not covered: another process of the same user (see `acl`), and an account that may write to the
//! directory itself. The latter can remove or replace the finished file, but not read it.

use memory_core::StoreError;
use std::fs::File;
use std::io::Write;
use std::path::{Path, PathBuf};

/// A new, empty, private file that will hold one secret.
#[derive(Debug)]
pub struct SecretFile {
    file: Option<File>,
    path: PathBuf,
    /// For a replacement: the file this one takes the place of.
    dest: Option<PathBuf>,
    written: bool,
    keep: bool,
}

fn fail(what: &str, path: &Path, e: impl std::fmt::Display) -> StoreError {
    StoreError::Internal(format!("{what} {}: {e}", path.display()))
}

impl SecretFile {
    /// Reserve `path` itself. Fails if anything exists there, a dangling link included.
    pub fn create(path: &Path) -> Result<Self, StoreError> {
        Self::open(path, None)
    }

    /// Reserve a sibling of `dest` that takes its place in [`publish`](Self::publish).
    pub fn replacing(dest: &Path) -> Result<Self, StoreError> {
        let mut name = dest
            .file_name()
            .ok_or_else(|| fail("cannot replace", dest, "not a file name"))?
            .to_os_string();
        // a name of its own: two replacements at the same time never touch each other's file
        name.push(format!(".{}.new", memory_core::ids::new_id("w")));
        Self::open(&dest.with_file_name(name), Some(dest.to_path_buf()))
    }

    fn open(path: &Path, dest: Option<PathBuf>) -> Result<Self, StoreError> {
        let file = sys::create_private(path).map_err(|e| fail("cannot create", path, e))?;
        // from here on, an error removes the file (Drop)
        let s = Self {
            file: Some(file),
            path: path.to_path_buf(),
            dest,
            written: false,
            keep: false,
        };
        #[cfg(test)]
        if fault::hit(fault::Fault::Rights) {
            return Err(fail("cannot restrict", path, "injected"));
        }
        s.file
            .as_ref()
            .map_or(Ok(()), sys::check_private)
            .map_err(|e| fail("cannot restrict", path, e))?;
        Ok(s)
    }

    /// Write the secret and flush it to the disk. Errors never contain the secret.
    pub fn write(&mut self, secret: &str) -> Result<(), StoreError> {
        // an answer without a token must not take the place of a file that holds one
        if secret.is_empty() {
            return Err(fail("cannot write", &self.path, "there is no secret"));
        }
        let Some(f) = self.file.as_mut().filter(|_| !self.written) else {
            return Err(fail("cannot write", &self.path, "already written"));
        };
        #[cfg(test)]
        if fault::hit(fault::Fault::PartialWrite) {
            let _ = f.write_all(&secret.as_bytes()[..secret.len() / 2]);
            return Err(fail("cannot write", &self.path, "injected"));
        }
        f.write_all(secret.as_bytes())
            .and_then(|()| f.sync_all())
            .map_err(|e| fail("cannot write", &self.path, e))?;
        self.written = true;
        Ok(())
    }

    /// Keep the written file; a replacement takes the place of its destination in one step.
    ///
    /// If only that last step fails, the private sibling is **kept** and named in the error: it may
    /// hold the only copy of a credential that is already in force.
    pub fn publish(mut self) -> Result<(), StoreError> {
        if !self.written {
            return Err(fail("cannot keep", &self.path, "nothing was written"));
        }
        if let Some(f) = &self.file {
            sys::still_at(f, &self.path).map_err(|e| fail("cannot keep", &self.path, e))?;
        }
        self.keep = true;
        drop(self.file.take());
        if let Some(dest) = &self.dest {
            rename(&self.path, dest).map_err(|e| {
                StoreError::Internal(format!(
                    "cannot replace {}: {e}. The new secret is in {}",
                    dest.display(),
                    self.path.display()
                ))
            })?;
        }
        sys::sync_parent(&self.path);
        Ok(())
    }

    /// [`write`](Self::write) and [`publish`](Self::publish).
    pub fn store(mut self, secret: &str) -> Result<(), StoreError> {
        self.write(secret)?;
        self.publish()
    }
}

impl Drop for SecretFile {
    fn drop(&mut self) {
        if let Some(f) = self.file.take().filter(|_| !self.keep) {
            sys::remove(f, &self.path);
        }
    }
}

/// A scanner may hold the old file for a moment on Windows: a few bounded attempts.
fn rename(from: &Path, to: &Path) -> std::io::Result<()> {
    let mut r = std::fs::rename(from, to);
    for _ in 0..10 {
        match &r {
            Err(e)
                if cfg!(windows)
                    && e.kind() == std::io::ErrorKind::PermissionDenied
                    && !to.is_dir() =>
            {
                std::thread::sleep(std::time::Duration::from_millis(20));
                r = std::fs::rename(from, to);
            }
            _ => break,
        }
    }
    r
}

#[cfg(unix)]
mod sys {
    use std::fs::{File, OpenOptions, Permissions};
    use std::io::{Error, Result};
    use std::os::unix::fs::{MetadataExt, OpenOptionsExt, PermissionsExt};
    use std::path::Path;

    pub fn create_private(path: &Path) -> Result<File> {
        OpenOptions::new()
            .write(true)
            .create_new(true)
            .mode(0o600)
            .open(path)
    }

    pub fn check_private(f: &File) -> Result<()> {
        f.set_permissions(Permissions::from_mode(0o600))?;
        let mode = f.metadata()?.permissions().mode() & 0o777;
        if mode & 0o077 != 0 {
            return Err(Error::other(format!(
                "the file system does not keep the rights of a file (mode {mode:o})"
            )));
        }
        #[cfg(target_os = "macos")]
        crate::mac_acl::refuse_allow(f)?;
        Ok(())
    }

    /// The name still leads to this file (another account with rights on the directory could have
    /// moved it).
    pub fn still_at(f: &File, path: &Path) -> Result<()> {
        let (a, b) = (f.metadata()?, std::fs::symlink_metadata(path)?);
        if (a.dev(), a.ino()) != (b.dev(), b.ino()) {
            return Err(Error::other("the file was moved or replaced meanwhile"));
        }
        Ok(())
    }

    pub fn remove(f: File, path: &Path) {
        // never somebody else's file; without the name, the content still goes
        let _ = f.set_len(0);
        if still_at(&f, path).is_ok() {
            let _ = std::fs::remove_file(path);
        }
    }

    pub fn sync_parent(path: &Path) {
        let dir = path.parent().filter(|p| !p.as_os_str().is_empty());
        if let Ok(d) = File::open(dir.unwrap_or(Path::new("."))) {
            let _ = d.sync_all();
        }
    }
}

/// The Win32 calls that `std` does not offer: create a file with a security descriptor, read the
/// descriptor back, delete through the handle. One of four modules of the workspace with `unsafe`
/// (with `segment_map.rs` and `mac_acl.rs` here and `memory-cli/src/detach.rs`).
///
/// Review notes:
/// * Every string passed in is a NUL-terminated `Vec<u16>` that lives across the call; a path with
///   an inner NUL is refused before.
/// * Memory the system allocates (`LocalAlloc`) is owned by [`Local`] and freed exactly once.
/// * The file handle goes into a `std::fs::File` at once, which closes it; the token handle is
///   closed by `Token`.
/// * Constants and signatures are those of `fileapi.h`, `sddl.h`, `aclapi.h`, `winbase.h`.
#[cfg(windows)]
#[allow(unsafe_code)]
mod sys {
    use std::ffi::c_void;
    use std::fs::File;
    use std::io::{Error, Result};
    use std::os::windows::ffi::OsStrExt;
    use std::os::windows::io::{AsRawHandle, FromRawHandle};
    use std::path::Path;
    use std::ptr::null_mut;

    type Handle = *mut c_void;

    #[repr(C)]
    struct SecurityAttributes {
        length: u32,
        descriptor: *mut c_void,
        inherit: i32,
    }

    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn CreateFileW(
            name: *const u16,
            access: u32,
            share: u32,
            security: *const SecurityAttributes,
            disposition: u32,
            flags: u32,
            template: Handle,
        ) -> Handle;
        fn SetFileInformationByHandle(
            file: Handle,
            class: i32,
            info: *const c_void,
            size: u32,
        ) -> i32;
        fn GetCurrentProcess() -> Handle;
        fn CloseHandle(h: Handle) -> i32;
        fn LocalFree(p: *mut c_void) -> *mut c_void;
    }

    #[link(name = "advapi32")]
    unsafe extern "system" {
        fn OpenProcessToken(process: Handle, access: u32, token: *mut Handle) -> i32;
        fn GetTokenInformation(
            token: Handle,
            class: i32,
            info: *mut c_void,
            len: u32,
            needed: *mut u32,
        ) -> i32;
        fn ConvertSidToStringSidW(sid: *const c_void, out: *mut *mut u16) -> i32;
        fn ConvertStringSecurityDescriptorToSecurityDescriptorW(
            text: *const u16,
            revision: u32,
            out: *mut *mut c_void,
            size: *mut u32,
        ) -> i32;
        fn ConvertSecurityDescriptorToStringSecurityDescriptorW(
            descriptor: *const c_void,
            revision: u32,
            what: u32,
            out: *mut *mut u16,
            len: *mut u32,
        ) -> i32;
        fn GetSecurityInfo(
            handle: Handle,
            kind: i32,
            what: u32,
            owner: *mut *mut c_void,
            group: *mut *mut c_void,
            dacl: *mut *mut c_void,
            sacl: *mut *mut c_void,
            descriptor: *mut *mut c_void,
        ) -> u32;
    }

    const GENERIC_WRITE: u32 = 0x4000_0000;
    const DELETE: u32 = 0x0001_0000;
    const READ_CONTROL: u32 = 0x0002_0000;
    const CREATE_NEW: u32 = 1;
    const FILE_ATTRIBUTE_NORMAL: u32 = 0x80;
    const FILE_FLAG_OPEN_REPARSE_POINT: u32 = 0x0020_0000;
    const FILE_DISPOSITION_INFO: i32 = 4;
    const TOKEN_QUERY: u32 = 8;
    const TOKEN_USER: i32 = 1;
    const SE_FILE_OBJECT: i32 = 1;
    const DACL_SECURITY_INFORMATION: u32 = 4;
    const SDDL_REVISION_1: u32 = 1;

    /// Memory from `LocalAlloc`.
    struct Local(*mut c_void);
    impl Drop for Local {
        fn drop(&mut self) {
            // SAFETY: the pointer came from a call documented to return LocalAlloc memory; only
            // this value owns it.
            unsafe { LocalFree(self.0) };
        }
    }

    struct Token(Handle);
    impl Drop for Token {
        fn drop(&mut self) {
            // SAFETY: a handle opened by `OpenProcessToken`, closed once.
            unsafe { CloseHandle(self.0) };
        }
    }

    fn ok(r: i32) -> Result<()> {
        if r == 0 {
            Err(Error::last_os_error())
        } else {
            Ok(())
        }
    }

    fn wide(s: &str) -> Vec<u16> {
        s.encode_utf16().chain([0]).collect()
    }

    /// Take over a NUL-terminated string that the system allocated.
    fn take_string(p: *mut u16) -> String {
        let owned = Local(p.cast());
        let mut n = 0;
        // SAFETY: a successful conversion call returned a NUL-terminated string; the loop stops at
        // the NUL, and the slice covers what was just read.
        let s = unsafe {
            while *p.add(n) != 0 {
                n += 1;
            }
            String::from_utf16_lossy(std::slice::from_raw_parts(p, n))
        };
        drop(owned);
        s
    }

    /// The SID of the user this process runs as (not an environment variable).
    fn user_sid() -> Result<String> {
        let mut h: Handle = null_mut();
        // SAFETY: the pseudo handle needs no closing; `h` is a live local.
        ok(unsafe { OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &mut h) })?;
        let token = Token(h);
        // TOKEN_USER is a pointer to the SID, an attribute word and the SID itself (at most 68
        // bytes); `u64` keeps the alignment of the pointer
        let mut buf = [0u64; 32];
        let mut needed = 0;
        // SAFETY: the length is the size of `buf`; the call fails if it is too small.
        ok(unsafe {
            GetTokenInformation(
                token.0,
                TOKEN_USER,
                buf.as_mut_ptr().cast(),
                size_of_val(&buf) as u32,
                &mut needed,
            )
        })?;
        // SAFETY: on success the buffer starts with the pointer to the SID, which lies in `buf`.
        let sid = unsafe { *buf.as_ptr().cast::<*const c_void>() };
        let mut text: *mut u16 = null_mut();
        // SAFETY: `sid` is valid as above and `buf` is alive.
        ok(unsafe { ConvertSidToStringSidW(sid, &mut text) })?;
        Ok(take_string(text))
    }

    /// Full access for this user, nothing inherited, nobody else.
    fn descriptor() -> Result<Local> {
        let text = wide(&format!("D:P(A;;FA;;;{})", user_sid()?));
        let mut sd: *mut c_void = null_mut();
        // SAFETY: `text` is NUL-terminated and alive; the size is optional.
        ok(unsafe {
            ConvertStringSecurityDescriptorToSecurityDescriptorW(
                text.as_ptr(),
                SDDL_REVISION_1,
                &mut sd,
                null_mut(),
            )
        })?;
        Ok(Local(sd))
    }

    /// The access list as text; equal lists give equal text.
    fn dacl_text(sd: &Local) -> Result<String> {
        let mut text: *mut u16 = null_mut();
        // SAFETY: `sd` holds a valid descriptor; the length is optional.
        ok(unsafe {
            ConvertSecurityDescriptorToStringSecurityDescriptorW(
                sd.0,
                SDDL_REVISION_1,
                DACL_SECURITY_INFORMATION,
                &mut text,
                null_mut(),
            )
        })?;
        Ok(take_string(text))
    }

    /// An absolute, NUL-terminated name; a long one gets the prefix that lifts the 260 limit.
    fn name(path: &Path) -> Result<Vec<u16>> {
        let abs = std::path::absolute(path)?;
        let mut w: Vec<u16> = abs.as_os_str().encode_wide().collect();
        if w.contains(&0) {
            return Err(Error::other("the path contains a NUL character"));
        }
        let text = abs.to_string_lossy();
        if w.len() >= 248 && !text.starts_with(r"\\?\") && !text.starts_with(r"\\.\") {
            let (prefix, skip) = if text.starts_with(r"\\") {
                (r"\\?\UNC\", 2)
            } else {
                (r"\\?\", 0)
            };
            w = prefix
                .encode_utf16()
                .chain(w.into_iter().skip(skip))
                .collect();
        }
        w.push(0);
        Ok(w)
    }

    pub fn create_private(path: &Path) -> Result<File> {
        let name = name(path)?;
        let sd = descriptor()?;
        let attributes = SecurityAttributes {
            length: size_of::<SecurityAttributes>() as u32,
            descriptor: sd.0,
            inherit: 0,
        };
        // SAFETY: `name`, `attributes` and the descriptor it points to live across the call.
        let h = unsafe {
            CreateFileW(
                name.as_ptr(),
                GENERIC_WRITE | DELETE | READ_CONTROL,
                0,
                &attributes,
                CREATE_NEW,
                FILE_ATTRIBUTE_NORMAL | FILE_FLAG_OPEN_REPARSE_POINT,
                null_mut(),
            )
        };
        if h as isize == -1 {
            return Err(Error::last_os_error());
        }
        // SAFETY: a new handle that nothing else owns.
        Ok(unsafe { File::from_raw_handle(h) })
    }

    pub fn check_private(f: &File) -> Result<()> {
        let mut sd: *mut c_void = null_mut();
        // SAFETY: the handle is open with READ_CONTROL; the pointers that are not wanted may be
        // null; on success `sd` is LocalAlloc memory.
        let e = unsafe {
            GetSecurityInfo(
                f.as_raw_handle(),
                SE_FILE_OBJECT,
                DACL_SECURITY_INFORMATION,
                null_mut(),
                null_mut(),
                null_mut(),
                null_mut(),
                &mut sd,
            )
        };
        if e != 0 {
            return Err(Error::from_raw_os_error(e as i32));
        }
        if dacl_text(&Local(sd))? != dacl_text(&descriptor()?)? {
            return Err(Error::other(
                "the file system does not keep the rights of a file",
            ));
        }
        Ok(())
    }

    /// Nobody can rename or delete the file while this handle is open without sharing.
    pub fn still_at(_: &File, _: &Path) -> Result<()> {
        Ok(())
    }

    pub fn remove(f: File, _: &Path) {
        let _ = f.set_len(0);
        let delete = 1u8;
        // SAFETY: FILE_DISPOSITION_INFO is one BOOLEAN; the handle has the DELETE right. It
        // deletes this very file, whatever its name leads to.
        unsafe {
            SetFileInformationByHandle(
                f.as_raw_handle(),
                FILE_DISPOSITION_INFO,
                (&raw const delete).cast(),
                1,
            )
        };
    }

    pub fn sync_parent(_: &Path) {}
}

#[cfg(not(any(unix, windows)))]
mod sys {
    use std::fs::File;
    use std::io::{Error, Result};
    use std::path::Path;

    /// No known way to make a file private here: fail closed.
    pub fn create_private(_: &Path) -> Result<File> {
        Err(Error::other(
            "private files are not supported on this system",
        ))
    }
    pub fn check_private(_: &File) -> Result<()> {
        Err(Error::other(
            "private files are not supported on this system",
        ))
    }
    pub fn still_at(_: &File, _: &Path) -> Result<()> {
        Ok(())
    }
    pub fn remove(_: File, _: &Path) {}
    pub fn sync_parent(_: &Path) {}
}

#[cfg(test)]
pub(crate) mod fault {
    use std::cell::Cell;

    #[derive(Clone, Copy, PartialEq)]
    pub enum Fault {
        Rights,
        PartialWrite,
    }

    thread_local!(static NEXT: Cell<Option<Fault>> = const { Cell::new(None) });

    pub fn set(f: Fault) {
        NEXT.set(Some(f));
    }

    pub fn hit(f: Fault) -> bool {
        let hit = NEXT.get() == Some(f);
        if hit {
            NEXT.set(None);
        }
        hit
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::acl;
    use tempfile::TempDir;

    const SECRET: &str = "kwn_synthetic_secret_value";

    /// A directory whose new files are open to everybody.
    fn open_dir() -> TempDir {
        let d = TempDir::new().unwrap();
        #[cfg(windows)]
        {
            let o = std::process::Command::new(r"C:\Windows\System32\icacls.exe")
                .arg(d.path())
                .args(["/grant", "*S-1-1-0:(OI)(CI)F"])
                .output()
                .unwrap();
            assert!(o.status.success());
        }
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            std::fs::set_permissions(d.path(), std::fs::Permissions::from_mode(0o777)).unwrap();
        }
        // the directory really is open: an ordinary file there is not private
        #[cfg(windows)]
        {
            std::fs::write(d.path().join("plain"), "x").unwrap();
            assert!(!acl::check(&d.path().join("plain")).restricted);
            std::fs::remove_file(d.path().join("plain")).unwrap();
        }
        d
    }

    fn names(d: &Path) -> Vec<String> {
        let mut v: Vec<_> = std::fs::read_dir(d)
            .unwrap()
            .map(|e| e.unwrap().file_name().to_string_lossy().into_owned())
            .collect();
        v.sort();
        v
    }

    #[test]
    fn the_file_is_private_before_the_secret_is_in_it_also_in_an_open_directory() {
        let d = open_dir();
        let p = d.path().join("t.token");
        let mut s = SecretFile::create(&p).unwrap();
        // still empty, and already private
        assert_eq!(std::fs::metadata(&p).unwrap().len(), 0);
        let st = acl::check(&p);
        assert!(st.restricted, "{}", st.detail);
        // Windows: nobody opens, renames or deletes it while it is written, not even this user
        #[cfg(windows)]
        {
            assert!(std::fs::File::open(&p).is_err());
            assert!(std::fs::rename(&p, d.path().join("moved")).is_err());
            assert!(std::fs::remove_file(&p).is_err());
        }
        s.write(SECRET).unwrap();
        s.publish().unwrap();
        assert_eq!(std::fs::read_to_string(&p).unwrap(), SECRET);
        assert!(acl::check(&p).restricted);
        // the same for a replacement of a file that was open to others
        std::fs::remove_file(&p).unwrap();
        std::fs::write(&p, "old").unwrap();
        SecretFile::replacing(&p).unwrap().store(SECRET).unwrap();
        assert!(acl::check(&p).restricted, "{}", acl::check(&p).detail);
        assert_eq!(names(d.path()), ["t.token"]);
    }

    /// The check itself, on files that this module did not make.
    #[test]
    fn a_file_that_others_can_open_does_not_pass_the_check() {
        let d = open_dir();
        let p = d.path().join("plain");
        std::fs::write(&p, "x").unwrap();
        let f = std::fs::File::open(&p).unwrap();
        #[cfg(windows)]
        assert!(sys::check_private(&f).is_err());
        // a mode can be repaired on the handle, and is
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            f.set_permissions(std::fs::Permissions::from_mode(0o644))
                .unwrap();
            sys::check_private(&f).unwrap();
            assert!(acl::check(&p).restricted);
        }
        drop(f);
        let q = d.path().join("private");
        SecretFile::create(&q).unwrap().store(SECRET).unwrap();
        sys::check_private(&std::fs::File::open(&q).unwrap()).unwrap();
    }

    #[test]
    fn rights_that_cannot_be_set_leave_no_file_and_no_change() {
        let d = open_dir();
        let p = d.path().join("t.token");
        fault::set(fault::Fault::Rights);
        assert!(SecretFile::create(&p).is_err());
        assert!(names(d.path()).is_empty());
        std::fs::write(&p, "old").unwrap();
        fault::set(fault::Fault::Rights);
        assert!(SecretFile::replacing(&p).is_err());
        assert_eq!(std::fs::read_to_string(&p).unwrap(), "old");
        assert_eq!(names(d.path()), ["t.token"]);
    }

    #[test]
    fn a_partial_write_leaves_nothing_and_the_error_does_not_show_the_secret() {
        let d = TempDir::new().unwrap();
        let p = d.path().join("t.token");
        fault::set(fault::Fault::PartialWrite);
        let e = SecretFile::create(&p).unwrap().store(SECRET).unwrap_err();
        assert!(!format!("{e} {e:?}").contains(&SECRET[..12]));
        assert!(names(d.path()).is_empty());
        std::fs::write(&p, "old").unwrap();
        fault::set(fault::Fault::PartialWrite);
        assert!(SecretFile::replacing(&p).unwrap().store(SECRET).is_err());
        assert_eq!(std::fs::read_to_string(&p).unwrap(), "old");
        assert_eq!(names(d.path()), ["t.token"]);
    }

    #[test]
    fn an_abandoned_reservation_is_removed_and_nothing_unwritten_is_published() {
        let d = TempDir::new().unwrap();
        let p = d.path().join("t.token");
        drop(SecretFile::create(&p).unwrap());
        assert!(names(d.path()).is_empty());
        assert!(SecretFile::create(&p).unwrap().publish().is_err());
        assert!(names(d.path()).is_empty());
        let mut s = SecretFile::create(&p).unwrap();
        s.write(SECRET).unwrap();
        assert!(s.write("again").is_err());
        drop(s);
        assert!(names(d.path()).is_empty());
        // nothing to write: the file that is there stays
        std::fs::write(&p, "old").unwrap();
        assert!(SecretFile::replacing(&p).unwrap().store("").is_err());
        assert_eq!(std::fs::read_to_string(&p).unwrap(), "old");
        assert_eq!(names(d.path()), ["t.token"]);
    }

    #[test]
    fn an_existing_file_is_never_overwritten_and_only_one_of_many_creators_wins() {
        let d = TempDir::new().unwrap();
        let p = d.path().join("t.token");
        std::fs::write(&p, "old").unwrap();
        assert!(SecretFile::create(&p).is_err());
        assert_eq!(std::fs::read_to_string(&p).unwrap(), "old");

        let p = d.path().join("race.token");
        let gate = std::sync::Barrier::new(8);
        let wins: Vec<usize> = std::thread::scope(|s| {
            let hs: Vec<_> = (0..8)
                .map(|i| {
                    let (p, gate) = (&p, &gate);
                    s.spawn(move || {
                        gate.wait();
                        let f = SecretFile::create(p).ok()?;
                        f.store(&format!("secret-{i}")).unwrap();
                        Some(i)
                    })
                })
                .collect();
            hs.into_iter().filter_map(|h| h.join().unwrap()).collect()
        });
        assert_eq!(wins.len(), 1);
        assert_eq!(
            std::fs::read_to_string(&p).unwrap(),
            format!("secret-{}", wins[0])
        );
    }

    #[test]
    fn replacements_at_the_same_time_leave_one_whole_secret_and_no_other_file() {
        let d = TempDir::new().unwrap();
        let p = d.path().join("t.token");
        std::fs::write(&p, "old").unwrap();
        let gate = std::sync::Barrier::new(6);
        let all: Vec<_> = std::thread::scope(|s| {
            let hs: Vec<_> = (0..6)
                .map(|i| {
                    let (p, gate) = (&p, &gate);
                    s.spawn(move || {
                        let f = SecretFile::replacing(p).unwrap();
                        gate.wait();
                        f.store(&format!("secret-{i}"))
                    })
                })
                .collect();
            hs.into_iter().map(|h| h.join().unwrap()).collect()
        });
        assert!(all.iter().all(Result::is_ok), "{all:?}");
        let now = std::fs::read_to_string(&p).unwrap();
        assert!((0..6).any(|i| now == format!("secret-{i}")), "{now}");
        assert_eq!(names(d.path()), ["t.token"]);
    }

    #[test]
    fn a_failed_last_step_keeps_the_private_copy_and_names_it() {
        let d = TempDir::new().unwrap();
        let p = d.path().join("t.token");
        // a directory that is not empty can be replaced by no file
        std::fs::create_dir(&p).unwrap();
        std::fs::write(p.join("x"), "x").unwrap();
        let e = SecretFile::replacing(&p)
            .unwrap()
            .store(SECRET)
            .unwrap_err()
            .to_string();
        assert!(!e.contains(SECRET));
        let left = names(d.path())
            .into_iter()
            .find(|n| n.ends_with(".new"))
            .unwrap();
        assert!(e.contains(&left), "{e}");
        let left = d.path().join(left);
        assert_eq!(std::fs::read_to_string(&left).unwrap(), SECRET);
        assert!(acl::check(&left).restricted);
    }

    #[test]
    fn a_destination_that_cannot_be_created_is_an_error() {
        let d = TempDir::new().unwrap();
        assert!(SecretFile::create(&d.path().join("missing").join("t")).is_err());
        assert!(SecretFile::create(d.path()).is_err());
        assert!(SecretFile::replacing(Path::new("..")).is_err());
        // a device is not a private file
        #[cfg(windows)]
        assert!(SecretFile::create(Path::new("NUL")).is_err());
        #[cfg(unix)]
        assert!(SecretFile::create(Path::new("/dev/null")).is_err());
    }

    #[cfg(unix)]
    fn link(target: &Path, at: &Path) -> bool {
        std::os::unix::fs::symlink(target, at).unwrap();
        true
    }

    /// Says when this account may not make links (Windows without developer mode).
    #[cfg(windows)]
    fn link(target: &Path, at: &Path) -> bool {
        std::os::windows::fs::symlink_file(target, at)
            .inspect_err(|e| eprintln!("SKIPPED: no right to make symbolic links ({e})"))
            .is_ok()
    }

    #[test]
    fn a_link_at_the_destination_is_not_followed() {
        let d = TempDir::new().unwrap();
        let (target, p) = (d.path().join("victim"), d.path().join("t.token"));
        if !link(&target, &p) {
            return;
        }
        // dangling: creating "through" it would put the secret somewhere else
        assert!(SecretFile::create(&p).is_err());
        assert!(!target.exists());
        // a replacement takes the place of the link and leaves its target alone
        std::fs::write(&target, "victim").unwrap();
        SecretFile::replacing(&p).unwrap().store(SECRET).unwrap();
        assert_eq!(std::fs::read_to_string(&target).unwrap(), "victim");
        assert!(!std::fs::symlink_metadata(&p).unwrap().is_symlink());
        assert_eq!(std::fs::read_to_string(&p).unwrap(), SECRET);
    }

    /// Needs no privilege on Windows, unlike a symbolic link.
    #[cfg(windows)]
    #[test]
    fn a_junction_at_the_destination_is_not_followed() {
        let d = TempDir::new().unwrap();
        let (target, p) = (d.path().join("victim"), d.path().join("t.token"));
        std::fs::create_dir(&target).unwrap();
        let o = std::process::Command::new("cmd")
            .args(["/c", "mklink", "/J"])
            .arg(&p)
            .arg(&target)
            .output()
            .unwrap();
        assert!(o.status.success());
        assert!(SecretFile::create(&p).is_err());
        // a replacement takes the place of the junction itself
        SecretFile::replacing(&p).unwrap().store(SECRET).unwrap();
        assert!(names(&target).is_empty());
        assert_eq!(std::fs::read_to_string(&p).unwrap(), SECRET);
        assert!(acl::check(&p).restricted);
    }

    #[cfg(windows)]
    #[test]
    fn a_long_path_works() {
        let d = TempDir::new().unwrap();
        let dir = d.path().join("a".repeat(120)).join("b".repeat(120));
        std::fs::create_dir_all(&dir).unwrap();
        let p = dir.join("t.token");
        SecretFile::create(&p).unwrap().store(SECRET).unwrap();
        assert_eq!(std::fs::read_to_string(&p).unwrap(), SECRET);
    }

    #[cfg(target_os = "macos")]
    fn chmod(how: &[&str], path: &Path) {
        let o = std::process::Command::new("/bin/chmod")
            .args(how)
            .arg(path)
            .output()
            .unwrap();
        assert!(o.status.success(), "{}", String::from_utf8_lossy(&o.stderr));
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn mac_a_list_that_the_directory_hands_down_is_refused_before_the_secret_is_written() {
        use std::os::unix::fs::{OpenOptionsExt, PermissionsExt};
        for entry in [
            "everyone allow read,file_inherit",
            "everyone allow readattr,file_inherit",
            "everyone allow writesecurity,file_inherit,only_inherit",
            "user:nobody allow read,file_inherit",
        ] {
            let d = TempDir::new().unwrap();
            let p = d.path().join("t.token");
            std::fs::write(&p, "old").unwrap();
            chmod(&["+a", entry], d.path());
            // the danger is real: such a file has mode 0600 and still lets others in
            let plain = d.path().join("plain");
            let f = std::fs::OpenOptions::new()
                .write(true)
                .create_new(true)
                .mode(0o600)
                .open(&plain)
                .unwrap();
            assert_eq!(f.metadata().unwrap().permissions().mode() & 0o777, 0o600);
            assert!(crate::mac_acl::refuse_allow(&f).is_err(), "{entry}");
            assert!(acl::check(&plain).restricted && !acl::check_secret(&plain).restricted);
            std::fs::remove_file(&plain).unwrap();

            let e = SecretFile::create(&d.path().join("new")).unwrap_err();
            assert!(e.to_string().contains("chmod -N"), "{e}");
            assert!(SecretFile::replacing(&p).is_err());
            assert_eq!(std::fs::read_to_string(&p).unwrap(), "old");
            assert_eq!(names(d.path()), ["t.token"]);

            chmod(&["-N"], d.path());
            SecretFile::replacing(&p).unwrap().store(SECRET).unwrap();
            assert!(acl::check_secret(&p).restricted);
        }
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn mac_an_allowing_entry_is_found_behind_a_denying_one_and_denials_alone_are_fine() {
        let d = TempDir::new().unwrap();
        // not handed down, as on the folders of a home directory
        chmod(&["+a", "everyone deny delete"], d.path());
        chmod(&["+a", "everyone deny writeextattr,file_inherit"], d.path());
        let p = d.path().join("t.token");
        SecretFile::create(&p).unwrap().store(SECRET).unwrap();
        assert!(acl::check_secret(&p).restricted);
        // the mode of a new directory depends on the umask; the program makes it 0700
        acl::protect_secrets_dir(d.path()).unwrap();
        // entries that deny come first in a list
        for place in [p.as_path(), d.path()] {
            chmod(&["+a", "everyone allow read"], place);
            let status = acl::check_secret(place);
            assert!(!status.restricted && status.detail.contains("chmod -N"));
        }
        assert!(acl::protect_secrets_dir(d.path()).is_err());
        chmod(&["-N"], d.path());
    }

    #[cfg(unix)]
    #[test]
    fn a_file_moved_away_meanwhile_is_not_reported_as_written() {
        let d = TempDir::new().unwrap();
        let p = d.path().join("t.token");
        let mut s = SecretFile::create(&p).unwrap();
        s.write(SECRET).unwrap();
        std::fs::rename(&p, d.path().join("moved")).unwrap();
        std::fs::write(&p, "planted").unwrap();
        assert!(s.publish().is_err());
        assert_eq!(std::fs::read_to_string(&p).unwrap(), "planted");
        assert_eq!(std::fs::read_to_string(d.path().join("moved")).unwrap(), "");
    }
}
