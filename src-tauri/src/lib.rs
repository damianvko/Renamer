mod renamer;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            renamer::scan_folder,
            renamer::preview_batch,
            renamer::read_image,
            renamer::copy_batch
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
