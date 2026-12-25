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

use std::sync::atomic::{AtomicBool, AtomicU8, AtomicU32, Ordering::SeqCst};
use std::sync::mpsc::{Receiver, Sender, channel};
use std::sync::{Arc, OnceLock};
use std::time::Duration;
use tauri::window::Color;
use tauri::{Theme, WebviewWindow};

/// Constant scripts without any data. The page's own code can do the same; all it causes is hidden content or a new
/// check. The attribute stays for code that is loaded after the event. `covered` follows two pictures later.
const COVER: &str = "(() => { const root = document.documentElement; const turn = {}; window.kaiwenCover = turn; root.dataset.window = 'hidden'; window.dispatchEvent(new CustomEvent('kaiwen:window', { detail: 'hidden' })); requestAnimationFrame(() => requestAnimationFrame(() => { if (window.kaiwenCover === turn) root.dataset.window = 'covered'; })); })()";
const DRAWN: &str = "document.documentElement.dataset.window === 'covered'";
const SHOWN: &str = "window.kaiwenCover = undefined; document.documentElement.dataset.window = 'shown'; window.dispatchEvent(new CustomEvent('kaiwen:window', { detail: 'shown' }))";

/// The page knows its theme, also when it differs from the system's. Its background, `--background` in
/// packages/ui/src/styles/tokens.css, fills the window while the page is off it.
const DARK: &str = "document.documentElement.classList.contains('dark')";
const LIGHT_BACKGROUND: Color = Color(255, 255, 255, 255);
const DARK_BACKGROUND: Color = Color(10, 10, 10, 255);

/// Pause between two questions whether the cover has been drawn, and after a second without a picture.
const ASK_AGAIN: Duration = Duration::from_millis(25);
const ASK_SLOWLY: Duration = Duration::from_millis(250);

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

fn with(reasons: u8, reason: Reason, holds: bool) -> u8 {
    if holds {
        reasons | reason as u8
    } else {
        reasons & !(reason as u8)
    }
}

/// What this file needs from the window; the tests bring their own.
trait Page: Send + 'static {
    fn run(&self, script: &'static str);
    /// The answer arrives on the thread of the window, like every change of the reasons.
    fn ask(&self, script: &'static str, answer: impl Fn(String) + Send + 'static);
    /// Gives the empty window the background of the page.
    fn paint(&self);
}

impl Page for WebviewWindow {
    fn run(&self, script: &'static str) {
        let _ = self.eval(script);
    }
    fn ask(&self, script: &'static str, answer: impl Fn(String) + Send + 'static) {
        let _ = self.eval_with_callback(script, answer);
    }
    fn paint(&self) {
        let window = self.clone();
        self.ask(DARK, move |answer| match answer.as_str() {
            "true" => background(&window, true),
            "false" => background(&window, false),
            _ => {}
        });
    }
}

fn background(window: &WebviewWindow, dark: bool) {
    let color = if dark {
        DARK_BACKGROUND
    } else {
        LIGHT_BACKGROUND
    };
    let _ = window.set_background_color(Some(color));
}

struct Keeper {
    reasons: AtomicU8,
    /// Grows with every closing, so that a late answer cannot open a curtain that was closed again.
    closings: AtomicU32,
    closed: AtomicBool,
    worker: Sender<()>,
    close: fn(),
    open: fn(),
}

impl Keeper {
    fn new(close: fn(), open: fn()) -> (Arc<Self>, Receiver<()>) {
        let (worker, changes) = channel();
        let keeper = Self {
            reasons: AtomicU8::new(0),
            closings: AtomicU32::new(0),
            closed: AtomicBool::new(false),
            worker,
            close,
            open,
        };
        (Arc::new(keeper), changes)
    }

    /// The curtain is closed when this returns.
    fn set(&self, reason: Reason, holds: bool) {
        let before = self.reasons.load(SeqCst);
        let now = with(before, reason, holds);
        self.reasons.store(now, SeqCst);
        if before == 0 && now != 0 {
            self.closings.fetch_add(1, SeqCst);
            self.closed.store(true, SeqCst);
            (self.close)();
        }
        if (before == 0) != (now == 0) {
            self.wake();
        }
    }

    /// The system says that something is over. If it never said that it began, for example before a sudden sleep, the
    /// content is hidden now and waits for a new check.
    fn over(&self, reason: Reason) {
        if self.reasons.load(SeqCst) & reason as u8 == 0 {
            self.set(reason, true);
        }
        self.set(reason, false);
    }

    fn wake(&self) {
        let _ = self.worker.send(());
    }

    /// An answer to the question whether the cover has been drawn.
    fn answered(&self, answer: &str, asked_for: u32) {
        if answer == "true"
            && asked_for == self.closings.load(SeqCst)
            && self.reasons.load(SeqCst) == 0
            && self.closed.swap(false, SeqCst)
        {
            (self.open)();
        }
    }

    /// The only place that talks to the page, so that the messages arrive in order.
    fn work(self: &Arc<Self>, page: &impl Page, changes: &Receiver<()>) {
        let mut told_hidden = false;
        while changes.recv().is_ok() {
            while self.closed.load(SeqCst) {
                let closing = self.closings.load(SeqCst);
                page.run(COVER);
                page.paint();
                told_hidden = true;
                if self.reasons.load(SeqCst) != 0 {
                    break; // the end of the last reason wakes this thread
                }
                self.wait_until_drawn(page, changes, closing);
            }
            if told_hidden && !self.closed.load(SeqCst) {
                page.run(SHOWN);
                told_hidden = false;
            }
            page.paint();
        }
    }

    /// Returns when the curtain is open or something changed.
    fn wait_until_drawn(self: &Arc<Self>, page: &impl Page, changes: &Receiver<()>, closing: u32) {
        for turn in 0_u32.. {
            let keeper = Arc::clone(self);
            page.ask(DRAWN, move |answer| keeper.answered(&answer, closing));
            // a window behind another one may draw nothing for a long time
            let pause = if turn < 40 { ASK_AGAIN } else { ASK_SLOWLY };
            if changes.recv_timeout(pause).is_ok() || !self.closed.load(SeqCst) {
                return;
            }
        }
    }
}

static KEEPER: OnceLock<Arc<Keeper>> = OnceLock::new();

/// Only called on the thread of the window.
pub fn set(reason: Reason, holds: bool) {
    if let Some(keeper) = KEEPER.get() {
        keeper.set(reason, holds);
    }
}

/// The same for the end of something, which may be the first that is heard of it.
#[cfg_attr(not(windows), allow(dead_code))]
pub fn over(reason: Reason) {
    if let Some(keeper) = KEEPER.get() {
        keeper.over(reason);
    }
}

/// A new page knows nothing yet, for example when the program was started minimised.
pub fn page_loaded() {
    if let Some(keeper) = KEEPER.get() {
        keeper.wake();
    }
}

pub fn watch(window: &WebviewWindow) -> Result<(), Box<dyn std::error::Error>> {
    // until the page has loaded and can say it
    background(window, matches!(window.theme(), Ok(Theme::Dark)));
    let (keeper, changes) = Keeper::new(crate::curtain::close, crate::curtain::open);
    KEEPER
        .set(Arc::clone(&keeper))
        .map_err(|_| "watched twice")?;
    let page = window.clone();
    std::thread::Builder::new()
        .name("curtain".into())
        .spawn(move || keeper.work(&page, &changes))?;
    crate::curtain::install(window)?;
    // looks after every window event: which one reports minimising differs between the systems
    let target = window.clone();
    window.on_window_event(move |_| {
        // unknown counts as minimised: hiding is the safe side
        set(Reason::Minimized, target.is_minimized().unwrap_or(true));
    });
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Mutex;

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

    static LOG: Mutex<Vec<&str>> = Mutex::new(Vec::new());
    static DRAWS: AtomicBool = AtomicBool::new(false);
    fn log(what: &'static str) {
        LOG.lock().unwrap().push(what);
    }
    /// Waits for the last entry and returns everything since the last call.
    fn until(last: &str) -> Vec<&'static str> {
        for _ in 0..400 {
            let mut log = LOG.lock().unwrap();
            if log.last() == Some(&last) {
                return std::mem::take(&mut *log);
            }
            drop(log);
            std::thread::sleep(Duration::from_millis(5));
        }
        panic!("no {last} after {:?}", LOG.lock().unwrap());
    }

    struct Fake;
    impl Page for Fake {
        fn run(&self, script: &'static str) {
            log(if script == COVER { "cover" } else { "shown" });
        }
        fn ask(&self, script: &'static str, answer: impl Fn(String) + Send + 'static) {
            assert_eq!(script, DRAWN);
            answer(DRAWS.load(SeqCst).to_string());
        }
        fn paint(&self) {}
    }

    #[test]
    fn the_curtain_closes_first_and_opens_only_for_a_drawn_cover() {
        let (keeper, changes) = Keeper::new(|| log("close"), || log("open"));
        let worker = Arc::clone(&keeper);
        std::thread::spawn(move || worker.work(&Fake, &changes));

        keeper.set(Reason::Asleep, true);
        assert_eq!(until("cover"), ["close", "cover"]);
        keeper.set(Reason::Locked, true);
        keeper.set(Reason::Asleep, false);
        std::thread::sleep(Duration::from_millis(80));
        assert!(LOG.lock().unwrap().is_empty(), "awake but locked");

        keeper.set(Reason::Locked, false);
        assert_eq!(until("cover"), ["cover"]);
        std::thread::sleep(Duration::from_millis(80));
        assert!(LOG.lock().unwrap().is_empty(), "the page has not drawn yet");
        DRAWS.store(true, SeqCst);
        assert_eq!(until("shown"), ["open", "shown"]);

        // awake again without a word before: hidden now, and shown only like after every sleep
        keeper.over(Reason::Asleep);
        assert_eq!(until("shown"), ["close", "cover", "open", "shown"]);

        // a reason that did not hold, and a page that was loaded again
        keeper.set(Reason::Asleep, false);
        keeper.wake();
        std::thread::sleep(Duration::from_millis(80));
        assert!(LOG.lock().unwrap().is_empty());

        // an answer for an earlier closing, and one that is no answer
        DRAWS.store(false, SeqCst);
        keeper.set(Reason::Minimized, true);
        let old = keeper.closings.load(SeqCst);
        keeper.set(Reason::Minimized, false);
        keeper.set(Reason::Minimized, true);
        keeper.set(Reason::Minimized, false);
        keeper.answered("true", old);
        for answer in ["false", "null", "", "\"true\""] {
            keeper.answered(answer, old + 1);
        }
        assert!(keeper.closed.load(SeqCst));
        assert!(!LOG.lock().unwrap().contains(&"open"));
        DRAWS.store(true, SeqCst);
        assert_eq!(until("shown").last_chunk(), Some(&["open", "shown"]));
    }

    #[test]
    fn the_page_is_told_even_when_it_loads_again_while_the_curtain_opens() {
        struct Reloads(Arc<Keeper>, Arc<Mutex<Vec<bool>>>);
        impl Page for Reloads {
            fn run(&self, script: &'static str) {
                self.1.lock().unwrap().push(script == SHOWN);
            }
            fn ask(&self, _: &'static str, answer: impl Fn(String) + Send + 'static) {
                answer("true".into());
                self.0.wake();
            }
            fn paint(&self) {}
        }
        let (keeper, changes) = Keeper::new(|| (), || ());
        let told = Arc::new(Mutex::new(Vec::new()));
        let page = Reloads(Arc::clone(&keeper), Arc::clone(&told));
        let worker = Arc::clone(&keeper);
        std::thread::spawn(move || worker.work(&page, &changes));
        keeper.set(Reason::Minimized, true);
        keeper.set(Reason::Minimized, false);
        for _ in 0..200 {
            if told.lock().unwrap().last() == Some(&true) {
                return;
            }
            std::thread::sleep(Duration::from_millis(5));
        }
        panic!("the page was never told that it is shown");
    }
}
