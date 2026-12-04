// Zoro Player - desktop entry point. All the logic lives in lib.rs so the same code
// can also be built as an Android library (tauri::mobile_entry_point).
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    zoro_player_lib::run()
}
