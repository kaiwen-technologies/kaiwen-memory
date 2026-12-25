//! Tells the page when nobody can see the window.
//!
//! WebView2 does not: a page in a minimised window still counts as visible, so its content would be the first thing
//! on the screen when the window comes back. The page removes its content when it gets `hidden`.

use tauri::WebviewWindow;

/// Constant scripts without any data. The page's own code can send the same events; all they do is hide content or
/// ask for a new check.
const HIDDEN: &str = "window.dispatchEvent(new CustomEvent('kaiwen:window', { detail: 'hidden' }))";
const SHOWN: &str = "window.dispatchEvent(new CustomEvent('kaiwen:window', { detail: 'shown' }))";

/// What to tell the page, if anything changed. `told_hidden` is what it was told last.
fn message(told_hidden: bool, minimized: bool) -> Option<&'static str> {
    match (told_hidden, minimized) {
        (false, true) => Some(HIDDEN),
        (true, false) => Some(SHOWN),
        _ => None,
    }
}

/// Looks after every window event: which one reports minimising differs between the systems.
pub fn watch(window: &WebviewWindow) {
    let target = window.clone();
    let told_hidden = std::sync::atomic::AtomicBool::new(false);
    window.on_window_event(move |_| {
        use std::sync::atomic::Ordering::Relaxed;
        // unknown counts as minimised: hiding is the safe side
        let minimized = target.is_minimized().unwrap_or(true);
        if let Some(script) = message(told_hidden.load(Relaxed), minimized)
            && target.eval(script).is_ok()
        {
            told_hidden.store(minimized, Relaxed);
        }
    });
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
