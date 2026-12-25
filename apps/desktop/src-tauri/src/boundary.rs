//! Which pages the window may show.

use tauri::Url;

pub const MAIN_WINDOW: &str = "main";

/// Only the bundled interface. Every other address is refused: web pages, files, `data:` and the daemon.
pub fn is_bundled_page(url: &Url) -> bool {
    if !url.username().is_empty() || url.password().is_some() || url.port().is_some() {
        return false;
    }
    if cfg!(windows) {
        url.scheme() == "http" && url.host_str() == Some("tauri.localhost")
    } else {
        url.scheme() == "tauri" && url.host_str() == Some("localhost")
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tauri::utils::config::{CapabilityEntry, Csp, FrontendDist};

    fn allowed(url: &str) -> bool {
        is_bundled_page(&Url::parse(url).expect("a valid test address"))
    }

    #[test]
    fn the_bundled_interface_is_allowed() {
        let origin = if cfg!(windows) {
            "http://tauri.localhost"
        } else {
            "tauri://localhost"
        };
        for path in ["/", "/app", "/app/memories/1?x=1#y"] {
            assert!(allowed(&format!("{origin}{path}")), "{path}");
        }
    }

    #[test]
    fn every_other_address_is_refused() {
        for url in [
            "https://example.com/",
            "http://127.0.0.1:7077/v1/health",
            "http://localhost/",
            "http://ipc.localhost/",
            "https://tauri.localhost/",
            "http://tauri.localhost.example.com/",
            "http://tauri.localhost:8080/",
            "http://user@tauri.localhost/",
            "http://user:secret@tauri.localhost/",
            "tauri://localhost.example.com/",
            "tauri://localhost:1/",
            "tauri://user@localhost/",
            "file:///C:/Windows/win.ini",
            "data:text/html,x",
            "about:blank",
            "javascript:alert(1)",
        ] {
            assert!(!allowed(url), "{url}");
        }
    }

    /// Without a manifest for the program itself (`__app-acl__`), Tauri skips the permission check for its commands.
    #[test]
    fn a_command_added_later_needs_a_permission() {
        let manifests = include_str!(concat!(env!("OUT_DIR"), "/acl-manifests.json"));
        assert!(manifests.contains(r#""__app-acl__":"#));
        assert!(manifests.contains(r#""no-command""#));
        let capabilities = include_str!(concat!(env!("OUT_DIR"), "/capabilities.json"));
        assert!(
            capabilities.contains(r#""permissions":[]"#),
            "{capabilities}"
        );
    }

    /// The configuration as Tauri reads it, not as text.
    #[test]
    fn the_configuration_is_the_strict_one() {
        let context: tauri::Context<tauri::Wry> = tauri::generate_context!();
        let config = context.config();
        assert!(!config.app.with_global_tauri);
        assert!(!config.bundle.active);
        assert!(config.plugins.0.is_empty());
        assert_eq!(config.build.dev_url, None);
        assert!(matches!(
            config.build.frontend_dist,
            Some(FrontendDist::Directory(_))
        ));

        let [window] = config.app.windows.as_slice() else {
            panic!("exactly one window");
        };
        assert_eq!(window.label, MAIN_WINDOW);
        assert_eq!(window.url.to_string(), "app");
        assert!(!window.create, "main.rs builds it with the handlers");
        assert_eq!(window.devtools, Some(false));
        assert!(!window.browser_extensions_enabled);
        assert!(!window.browser_accelerator_keys);
        assert!(!window.general_autofill_enabled);
        // WebView2 sends the request of a page change although `on_navigation` cancels it, and the policy covers
        // neither `preconnect` nor WebRTC. So the browser resolves no host at all. The first flag repeats the default
        // of wry, which this setting replaces.
        assert_eq!(
            window.additional_browser_args.as_deref(),
            Some(concat!(
                "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection",
                r#" --host-resolver-rules="MAP * ~NOTFOUND""#,
                " --webrtc-ip-handling-policy=disable_non_proxied_udp"
            ))
        );

        let security = &config.app.security;
        // `freeze_prototype` stays off: the chart library assigns `valueOf` to its own objects, which a frozen
        // `Object.prototype` forbids, and the overview does not open.
        assert!(!security.freeze_prototype);
        assert!(!security.asset_protocol.enable);
        assert_eq!(security.dev_csp, None);
        assert!(matches!(
            security.capabilities.as_slice(),
            [CapabilityEntry::Reference(name)] if name == "main"
        ));
        let Some(Csp::DirectiveMap(csp)) = &security.csp else {
            panic!("a policy by directive");
        };
        let policy = Csp::DirectiveMap(csp.clone()).to_string();
        for forbidden in ["unsafe", "https:", "ws:", "wss:", "*", "127.0.0.1", "blob:"] {
            assert!(!policy.contains(forbidden), "{forbidden} in {policy}");
        }
        assert_eq!(csp.len(), 10);
    }
}
