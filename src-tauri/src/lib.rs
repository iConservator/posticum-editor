mod github;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_process::init());
    #[cfg(desktop)]
    let builder = builder.plugin(tauri_plugin_updater::Builder::new().build());
    builder
        .invoke_handler(tauri::generate_handler![
            github::config,
            github::device_start,
            github::device_poll,
            github::session,
            github::sign_out,
            github::api,
            github::api_raw,
        ])
        .run(tauri::generate_context!())
        .expect("не вдалося запустити Posticum Editor");
}
