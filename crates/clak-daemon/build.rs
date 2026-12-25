#[path = "../../ui/built.rs"]
mod ui;

fn main() {
    // The page of `--web` (src/web.rs).
    ui::built("dist-daemon", "index.html");
}
