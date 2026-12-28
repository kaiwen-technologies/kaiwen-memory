//! The desktop shell on synthetic data (WP-06K step K3).
//!
//! One window shows the bundled interface. This process exposes no command, opens no connection and reads no
//! vault, token or user file. Connecting to a daemon is step K4 and needs the human security review (K2) first.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod boundary;
mod curtain;
mod lifecycle;

use tauri::webview::{NewWindowResponse, PermissionResponse, WebviewWindowBuilder};

fn main() {
    let result = tauri::Builder::default()
        .setup(|app| {
            let config = app
                .config()
                .app
                .windows
                .iter()
                .find(|window| window.label == boundary::MAIN_WINDOW)
                .cloned()
                .ok_or("the main window is not configured")?;
            let window = WebviewWindowBuilder::from_config(app, &config)?
                .on_navigation(boundary::is_bundled_page)
                .on_new_window(|_, _| NewWindowResponse::Deny)
                .on_download(|_, _| false)
                .on_permission_request(|_, _| PermissionResponse::Deny)
                .on_page_load(|_, _| lifecycle::page_loaded())
                .build()?;
            lifecycle::watch(&window)?;
            Ok(())
        })
        .run(tauri::generate_context!());
    if let Err(error) = result {
        eprintln!("Kaiwen Memory could not start: {error}");
        std::process::exit(1);
    }
}
