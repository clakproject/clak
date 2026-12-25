// For the build scripts of the crates that embed pages (clak-app, clak-daemon): `npm run build`
// makes them, not cargo.

/// Whether the pages in `dist`, a folder of `ui/`, are there; if not, the build stops and says
/// what to do. The crate is built again when they change.
pub fn built(dist: &str, page: &str) -> bool {
    let dist = std::path::Path::new("../../ui").join(dist);
    println!("cargo::rerun-if-changed={}", dist.display());
    let there = dist.join(page).is_file();
    if !there {
        println!(
            "cargo::error=the pages aren't built: run `npm ci` and `npm run build` in ui/ (docs/development.md)"
        );
    }
    there
}
