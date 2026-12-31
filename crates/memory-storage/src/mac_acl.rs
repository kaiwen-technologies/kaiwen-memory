//! macOS: a file has an access list besides its mode, and a directory can hand entries down to
//! every new file (`chmod +a "everyone allow read,file_inherit" DIR`). Mode 0600 does not take
//! them away, so the mode alone does not say that a file is private (ADR-0059).
//!
//! One of four modules of the workspace with `unsafe`: `std` cannot read an access list.
//!
//! Review notes:
//! * The list is read through the open handle, not by name.
//! * `acl_get_fd_np` gives memory that [`Acl`] owns and frees exactly once. An entry points into
//!   it and is used only while it lives.
//! * Constants and signatures are those of `sys/acl.h`. The functions are in libSystem, which every
//!   program on macOS uses; there is no new dependency.
//! * Everything that is not understood is refused.
#![allow(unsafe_code)]

use std::ffi::{c_int, c_void};
use std::fs::File;
use std::io::{Error, Result};
use std::os::fd::AsRawFd;
use std::ptr::null_mut;

unsafe extern "C" {
    fn acl_get_fd_np(fd: c_int, kind: c_int) -> *mut c_void;
    fn acl_get_entry(acl: *mut c_void, id: c_int, entry: *mut *mut c_void) -> c_int;
    fn acl_get_tag_type(entry: *mut c_void, tag: *mut c_int) -> c_int;
    fn acl_free(object: *mut c_void) -> c_int;
}

const ACL_TYPE_EXTENDED: c_int = 0x100;
const ACL_FIRST_ENTRY: c_int = 0;
const ACL_NEXT_ENTRY: c_int = -1;
const ACL_EXTENDED_DENY: c_int = 2;
/// The system allows this many entries.
const ACL_MAX_ENTRIES: usize = 128;
const ENOENT: i32 = 2;
const EINVAL: i32 = 22;

struct Acl(*mut c_void);

impl Drop for Acl {
    fn drop(&mut self) {
        // SAFETY: the pointer came from `acl_get_fd_np`; only this value owns it.
        unsafe { acl_free(self.0) };
    }
}

/// Refuse a file or directory whose access list lets anybody in. Entries that only deny are fine.
/// Nothing is changed: the list is the decision of whoever set it on the directory.
pub(crate) fn refuse_allow(f: &File) -> Result<()> {
    // SAFETY: the descriptor is open for as long as `f` is borrowed.
    let list = unsafe { acl_get_fd_np(f.as_raw_fd(), ACL_TYPE_EXTENDED) };
    if list.is_null() {
        let e = Error::last_os_error();
        // no list at all: the mode decides alone
        return if e.raw_os_error() == Some(ENOENT) {
            Ok(())
        } else {
            Err(Error::other(format!(
                "its access list cannot be read ({e})"
            )))
        };
    }
    let list = Acl(list);
    let mut which = ACL_FIRST_ENTRY;
    for _ in 0..=ACL_MAX_ENTRIES {
        let mut entry = null_mut();
        // SAFETY: `list` is alive; `entry` is a live local.
        if unsafe { acl_get_entry(list.0, which, &mut entry) } != 0 {
            let e = Error::last_os_error();
            // the documented answer when there is no further entry
            return if e.raw_os_error() == Some(EINVAL) {
                Ok(())
            } else {
                Err(e)
            };
        }
        let mut tag: c_int = 0;
        // SAFETY: `entry` lies in `list`, which is alive; `tag` is a live local.
        if unsafe { acl_get_tag_type(entry, &mut tag) } != 0 {
            return Err(Error::last_os_error());
        }
        if tag != ACL_EXTENDED_DENY {
            return Err(Error::other(
                "an access list, usually handed down by the directory, lets others in whatever the mode says. Remove it from the directory (`ls -led DIR` shows it, `chmod -N DIR` removes it) or choose another place",
            ));
        }
        which = ACL_NEXT_ENTRY;
    }
    Err(Error::other("its access list has too many entries"))
}
