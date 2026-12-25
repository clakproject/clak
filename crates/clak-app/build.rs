#[path = "../../ui/built.rs"]
mod ui;

fn main() {
    // The app embeds its pages as `npm run build` leaves them.
    if ui::built("dist", "panel.html") {
        tauri_build::build()
    }
}
