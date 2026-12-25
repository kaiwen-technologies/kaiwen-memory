//! Tells the page when nobody can see the window.
//!
//! WebView2 does not: a page in a minimised window still counts as visible, so its content would be the first thing
//! on the screen when the window comes back. The page removes its content when it gets `hidden`.

use std::sync::atomic::{AtomicBool, Ordering::Relaxed};
use tauri::WebviewWindow;

/// Constant scripts without any data. The page's own code can do the same; all it causes is hidden content or a new
/// check. The attribute stays for code that is loaded after the event.
const HIDDEN: &str = "document.documentElement.dataset.window = 'hidden'; window.dispatchEvent(new CustomEvent('kaiwen:window', { detail: 'hidden' }))";
const SHOWN: &str = "document.documentElement.dataset.window = 'shown'; window.dispatchEvent(new CustomEvent('kaiwen:window', { detail: 'shown' }))";

/// What the page was told last. Only the thread of the window events writes it.
static TOLD_HIDDEN: AtomicBool = AtomicBool::new(false);

/// What to tell the page, if anything changed.
fn message(told_hidden: bool, minimized: bool) -> Option<&'static str> {
    match (told_hidden, minimized) {
        (false, true) => Some(HIDDEN),
        (true, false) => Some(SHOWN),
        _ => None,
    }
}

fn tell(window: &WebviewWindow) {
    // unknown counts as minimised: hiding is the safe side
    let minimized = window.is_minimized().unwrap_or(true);
    if let Some(script) = message(TOLD_HIDDEN.load(Relaxed), minimized)
        && window.eval(script).is_ok()
    {
        TOLD_HIDDEN.store(minimized, Relaxed);
    }
}

/// A new page knows nothing yet, for example when the program was started minimised.
pub fn page_loaded(window: &WebviewWindow) {
    TOLD_HIDDEN.store(false, Relaxed);
    tell(window);
}

/// Looks after every window event: which one reports minimising differs between the systems.
pub fn watch(window: &WebviewWindow) {
    let target = window.clone();
    window.on_window_event(move |_| tell(&target));
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_page_is_told_about_changes_only() {
        assert_eq!(message(false, false), None);
        assert_eq!(message(false, true), Some(HIDDEN));
        assert_eq!(message(true, true), None);
        assert_eq!(message(true, false), Some(SHOWN));
    }
}
