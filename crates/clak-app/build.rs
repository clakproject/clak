fn main() {
    // The app embeds its pages as `npm run build` leaves them.
    println!("cargo::rerun-if-changed=../../ui/dist");
    if !std::path::Path::new("../../ui/dist/panel.html").is_file() {
        println!(
            "cargo::error=the app's pages aren't built: run `npm ci` and `npm run build` in ui/ (docs/development.md)"
        );
        return;
    }
    tauri_build::build()
}
