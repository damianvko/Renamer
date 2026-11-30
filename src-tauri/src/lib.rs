mod renamer;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(renamer::ThumbnailCache::default())
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            #[cfg(desktop)]
            app.handle()
                .plugin(tauri_plugin_window_state::Builder::default().build())?;

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            renamer::scan_folder,
            renamer::preview_batch,
            renamer::read_image,
            renamer::read_thumbnail,
            renamer::copy_batch,
            renamer::find_temporary_folders,
            renamer::open_output_folder
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
