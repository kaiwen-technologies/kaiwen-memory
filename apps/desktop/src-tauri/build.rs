fn main() {
    // No application command exists. The empty list keeps it that way in the permission files: a command added
    // later is refused until it is listed here and allowed in a capability.
    let manifest = tauri_build::AppManifest::new().commands(&[]);
    let attributes = tauri_build::Attributes::new().app_manifest(manifest);
    if let Err(error) = tauri_build::try_build(attributes) {
        panic!("tauri-build failed: {error:#}");
    }
}
