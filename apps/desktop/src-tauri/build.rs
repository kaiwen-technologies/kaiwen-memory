fn main() {
    // No application command exists. `permissions/none.toml` makes Tauri refuse one that is added later, until a
    // permission and a capability allow it; the empty list alone would not (see the test in boundary.rs).
    let manifest = tauri_build::AppManifest::new().commands(&[]);
    let attributes = tauri_build::Attributes::new().app_manifest(manifest);
    if let Err(error) = tauri_build::try_build(attributes) {
        panic!("tauri-build failed: {error:#}");
    }
}
