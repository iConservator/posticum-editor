// Без цього рядка Windows відкриває поруч порожню консоль у релізній збірці.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    posticum_editor_lib::run()
}
