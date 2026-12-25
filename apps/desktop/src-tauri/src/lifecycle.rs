//! Hides the content while nobody should see it, and shows it again only after the page drew its cover.
//!
//! The page cannot do this alone. It learns about sleep when it is over, and WebView2 does not tell it that the
//! window was minimised. The last picture would then be the first thing on the screen. So this process takes the page
//! off the window at once (`curtain`), while the page keeps drawing behind it:
//!
//! 1. A reason to hide appears: curtain closed, page told to cover its content.
//! 2. The last reason is gone: the page is told again and reports when the cover has been drawn. Then the curtain
//!    opens. No report, no opening.
//! 3. The page shows content only after a new successful check (packages/app/src/state/privacy-boundary.tsx).

use std::sync::OnceLock;
use std::sync::atomic::{AtomicBool, AtomicU8, AtomicU32, Ordering::SeqCst};
use std::sync::mpsc::{Receiver, RecvTimeoutError, Sender, channel};
use std::time::Duration;
use tauri::WebviewWindow;

/// Constant scripts without any data. The page's own code can do the same; all it causes is hidden content or a new
/// check. The attribute stays for code that is loaded after the event. `covered` follows two pictures later.
const COVER: &str = "(() => { const root = document.documentElement; const turn = {}; window.kaiwenCover = turn; root.dataset.window = 'hidden'; window.dispatchEvent(new CustomEvent('kaiwen:window', { detail: 'hidden' })); requestAnimationFrame(() => requestAnimationFrame(() => { if (window.kaiwenCover === turn) root.dataset.window = 'covered'; })); })()";
const DRAWN: &str = "document.documentElement.dataset.window === 'covered'";
const SHOWN: &str = "window.kaiwenCover = undefined; document.documentElement.dataset.window = 'shown'; window.dispatchEvent(new CustomEvent('kaiwen:window', { detail: 'shown' }))";

/// Pause between two questions whether the cover has been drawn.
const ASK_AGAIN: Duration = Duration::from_millis(25);

/// Why the content is hidden. Several can hold at once: a computer that wakes up is usually still locked.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(u8)]
#[cfg_attr(not(windows), allow(dead_code))]
pub enum Reason {
    Minimized = 1,
    Asleep = 2,
    Locked = 4,
    Disconnected = 8,
}

static REASONS: AtomicU8 = AtomicU8::new(0);
/// Grows with every closing, so that a late answer cannot open a curtain that was closed again.
static CLOSINGS: AtomicU32 = AtomicU32::new(0);
static CLOSED: AtomicBool = AtomicBool::new(false);
static WORKER: OnceLock<Sender<()>> = OnceLock::new();

fn with(reasons: u8, reason: Reason, holds: bool) -> u8 {
    if holds {
        reasons | reason as u8
    } else {
        reasons & !(reason as u8)
    }
}

/// Only called on the thread of the window. The curtain is closed when this returns.
pub fn set(reason: Reason, holds: bool) {
    let before = REASONS.load(SeqCst);
    let now = with(before, reason, holds);
    REASONS.store(now, SeqCst);
    if before == 0 && now != 0 {
        CLOSINGS.fetch_add(1, SeqCst);
        CLOSED.store(true, SeqCst);
        crate::curtain::close();
    }
    if (before == 0) != (now == 0) {
        wake();
    }
}

fn wake() {
    if let Some(worker) = WORKER.get() {
        let _ = worker.send(());
    }
}

/// A new page knows nothing yet, for example when the program was started minimised.
pub fn page_loaded() {
    wake();
}

pub fn watch(window: &WebviewWindow) -> Result<(), Box<dyn std::error::Error>> {
    let (sender, receiver) = channel();
    WORKER.set(sender).map_err(|_| "watched twice")?;
    let page = window.clone();
    std::thread::Builder::new()
        .name("curtain".into())
        .spawn(move || work(&page, &receiver))?;
    crate::curtain::install(window)?;
    // looks after every window event: which one reports minimising differs between the systems
    let target = window.clone();
    window.on_window_event(move |_| {
        // unknown counts as minimised: hiding is the safe side
        set(Reason::Minimized, target.is_minimized().unwrap_or(true));
    });
    Ok(())
}

/// The only place that talks to the page, so that the messages arrive in order.
fn work(page: &WebviewWindow, changes: &Receiver<()>) {
    while changes.recv().is_ok() {
        while CLOSED.load(SeqCst) {
            let closing = CLOSINGS.load(SeqCst);
            let _ = page.eval(COVER);
            if REASONS.load(SeqCst) != 0 {
                break; // the end of the last reason wakes this thread
            }
            if !open_when_drawn(page, changes, closing) {
                continue; // something changed: start again
            }
            let _ = page.eval(SHOWN);
        }
    }
}

/// False when a change came first.
fn open_when_drawn(page: &WebviewWindow, changes: &Receiver<()>, closing: u32) -> bool {
    loop {
        // the answer arrives on the thread of the window, like every change of the reasons
        let _ = page.eval_with_callback(DRAWN, move |answer| {
            if may_open(
                &answer,
                closing,
                CLOSINGS.load(SeqCst),
                REASONS.load(SeqCst),
            ) {
                crate::curtain::open();
                CLOSED.store(false, SeqCst);
            }
        });
        match changes.recv_timeout(ASK_AGAIN) {
            Ok(()) => return false,
            Err(RecvTimeoutError::Disconnected) => return false,
            Err(RecvTimeoutError::Timeout) if !CLOSED.load(SeqCst) => return true,
            Err(RecvTimeoutError::Timeout) => {}
        }
    }
}

fn may_open(answer: &str, asked_for: u32, closings: u32, reasons: u8) -> bool {
    answer == "true" && asked_for == closings && reasons == 0
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn waking_up_does_not_show_a_locked_or_minimised_window() {
        let mut reasons = with(0, Reason::Locked, true);
        reasons = with(reasons, Reason::Asleep, true);
        reasons = with(reasons, Reason::Asleep, false);
        assert_ne!(reasons, 0);
        reasons = with(reasons, Reason::Minimized, true);
        reasons = with(reasons, Reason::Locked, false);
        assert_ne!(reasons, 0);
        assert_eq!(with(reasons, Reason::Minimized, false), 0);
    }

    #[test]
    fn only_a_drawn_cover_of_this_closing_opens_the_curtain() {
        assert!(may_open("true", 3, 3, 0));
        for answer in ["false", "null", "", "\"true\"", "undefined"] {
            assert!(!may_open(answer, 3, 3, 0), "{answer}");
        }
        assert!(!may_open("true", 2, 3, 0), "closed again meanwhile");
        assert!(!may_open("true", 3, 3, Reason::Locked as u8));
    }
}
