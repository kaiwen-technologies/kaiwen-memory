//! Takes the page off the window without stopping it, and hears about sleep and the screen lock.
//!
//! Windows only. Tauri offers neither, and hiding through WebView2 itself would also stop the page from drawing its
//! cover. The few system functions are declared here instead of adding a crate for them. On other systems nothing is
//! hidden here and the page has to notice by itself (docs/reports/M6-WP06K-WINDOW-PRIVACY.md).

#[cfg(windows)]
pub use windows::{close, install, open};

#[cfg(not(windows))]
pub fn install(_: &tauri::WebviewWindow) -> Result<(), Box<dyn std::error::Error>> {
    Ok(())
}
#[cfg(not(windows))]
pub fn close() {}
#[cfg(not(windows))]
pub fn open() {}

#[cfg(windows)]
#[allow(unsafe_code)]
mod windows {
    use crate::lifecycle::{Reason, over, set};
    use std::ffi::c_void;
    use std::ptr::null_mut;
    use std::sync::atomic::{AtomicPtr, Ordering::SeqCst};

    type Handle = *mut c_void;
    type Procedure = unsafe extern "system" fn(Handle, u32, usize, isize, usize, usize) -> isize;

    #[link(name = "user32")]
    unsafe extern "system" {
        fn FindWindowExW(
            parent: Handle,
            after: Handle,
            class: *const u16,
            title: *const u16,
        ) -> Handle;
        fn ShowWindow(window: Handle, command: i32) -> i32;
        fn RedrawWindow(window: Handle, area: *const c_void, region: Handle, flags: u32) -> i32;
        fn RegisterSuspendResumeNotification(recipient: Handle, flags: u32) -> Handle;
    }
    #[link(name = "comctl32")]
    unsafe extern "system" {
        fn SetWindowSubclass(window: Handle, procedure: Procedure, id: usize, data: usize) -> i32;
        fn RemoveWindowSubclass(window: Handle, procedure: Procedure, id: usize) -> i32;
        fn DefSubclassProc(window: Handle, message: u32, w: usize, l: isize) -> isize;
    }
    #[link(name = "wtsapi32")]
    unsafe extern "system" {
        fn WTSRegisterSessionNotification(window: Handle, flags: u32) -> i32;
        fn WTSUnRegisterSessionNotification(window: Handle) -> i32;
    }
    #[link(name = "dwmapi")]
    unsafe extern "system" {
        fn DwmFlush() -> i32;
    }

    const SW_HIDE: i32 = 0;
    const SW_SHOWNA: i32 = 8;
    /// Invalidate, erase, and do it now.
    const RDW_BACKGROUND: u32 = 0x0001 | 0x0004 | 0x0200;
    const WM_NCDESTROY: u32 = 0x0082;
    const WM_POWERBROADCAST: u32 = 0x0218;
    const WM_WTSSESSION_CHANGE: u32 = 0x02B1;
    const SUBCLASS: usize = 1;

    /// The child window that holds the whole page.
    static PAGE: AtomicPtr<c_void> = AtomicPtr::new(null_mut());
    static MAIN: AtomicPtr<c_void> = AtomicPtr::new(null_mut());

    #[derive(Debug, PartialEq, Eq)]
    enum Says {
        Begins,
        Over,
        /// Follows `Over` when a person woke the computer.
        OverAgain,
    }
    use Says::{Begins, Over, OverAgain};

    /// What a message of the system says. Everything else changes nothing.
    fn reason(message: u32, detail: usize) -> Option<(Reason, Says)> {
        match (message, detail) {
            (WM_POWERBROADCAST, 0x04) => Some((Reason::Asleep, Begins)),
            // the first one comes when no program was told before
            (WM_POWERBROADCAST, 0x06 | 0x12) => Some((Reason::Asleep, Over)),
            (WM_POWERBROADCAST, 0x07) => Some((Reason::Asleep, OverAgain)),
            (WM_WTSSESSION_CHANGE, 0x7) => Some((Reason::Locked, Begins)),
            (WM_WTSSESSION_CHANGE, 0x8) => Some((Reason::Locked, Over)),
            // another user, or the end of a remote session
            (WM_WTSSESSION_CHANGE, 0x2 | 0x4) => Some((Reason::Disconnected, Begins)),
            (WM_WTSSESSION_CHANGE, 0x1 | 0x3) => Some((Reason::Disconnected, Over)),
            _ => None,
        }
    }

    unsafe extern "system" fn listen(
        window: Handle,
        message: u32,
        w: usize,
        l: isize,
        _: usize,
        _: usize,
    ) -> isize {
        match reason(message, w) {
            Some((reason, Begins)) => set(reason, true),
            Some((reason, Over)) => over(reason),
            Some((reason, OverAgain)) => set(reason, false),
            None => {}
        }
        // SAFETY: called by the system for this window, on its thread
        unsafe {
            if message == WM_NCDESTROY {
                PAGE.store(null_mut(), SeqCst);
                WTSUnRegisterSessionNotification(window);
                RemoveWindowSubclass(window, listen, SUBCLASS);
            }
            DefSubclassProc(window, message, w, l)
        }
    }

    /// Fails, and with it the start of the program, when the system would not tell about sleep or the lock.
    pub fn install(window: &tauri::WebviewWindow) -> Result<(), Box<dyn std::error::Error>> {
        let main: Handle = window.hwnd()?.0;
        let class: Vec<u16> = "WRY_WEBVIEW\0".encode_utf16().collect();
        // SAFETY: `main` is the live window of this process and this is its thread; `class` ends with a zero
        unsafe {
            let page = FindWindowExW(main, null_mut(), class.as_ptr(), std::ptr::null());
            if page.is_null() {
                return Err("the page has no window of its own".into());
            }
            MAIN.store(main, SeqCst);
            PAGE.store(page, SeqCst);
            if SetWindowSubclass(main, listen, SUBCLASS, 0) == 0
                || WTSRegisterSessionNotification(main, 0) == 0
                || RegisterSuspendResumeNotification(main, 0).is_null()
            {
                return Err("sleep and screen lock cannot be watched".into());
            }
        }
        Ok(())
    }

    pub fn close() {
        let page = PAGE.load(SeqCst);
        if page.is_null() {
            return;
        }
        // SAFETY: the handle is cleared before its window is destroyed
        unsafe {
            ShowWindow(page, SW_HIDE);
            RedrawWindow(
                MAIN.load(SeqCst),
                std::ptr::null(),
                null_mut(),
                RDW_BACKGROUND,
            );
            // wait until the screen shows it: the computer may sleep right after this message. The first call can
            // still belong to a picture that was begun before
            DwmFlush();
            DwmFlush();
        }
    }

    pub fn open() {
        let page = PAGE.load(SeqCst);
        if !page.is_null() {
            // SAFETY: as above
            unsafe { ShowWindow(page, SW_SHOWNA) };
        }
    }

    #[cfg(test)]
    mod tests {
        use super::*;

        #[test]
        fn messages_of_the_system() {
            let power = |detail| reason(WM_POWERBROADCAST, detail);
            assert_eq!(power(0x04), Some((Reason::Asleep, Begins)));
            assert_eq!(power(0x12), Some((Reason::Asleep, Over)));
            assert_eq!(power(0x07), Some((Reason::Asleep, OverAgain)));
            assert_eq!(power(0x06), Some((Reason::Asleep, Over)));
            assert_eq!(power(0x0A), None, "battery");
            let session = |detail| reason(WM_WTSSESSION_CHANGE, detail);
            assert_eq!(session(0x7), Some((Reason::Locked, Begins)));
            assert_eq!(session(0x8), Some((Reason::Locked, Over)));
            assert_eq!(session(0x2), Some((Reason::Disconnected, Begins)));
            assert_eq!(session(0x3), Some((Reason::Disconnected, Over)));
            assert_eq!(session(0x5), None, "log on");
            assert_eq!(reason(0x0005, 0x7), None);
        }
    }
}
