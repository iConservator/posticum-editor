use std::{env, fs, path::Path};

/// Client ID і назва GitHub App вшиваються в програму під час збірки:
/// змінна середовища, інакше значення з ../posticum.config.json.
fn main() {
    let file = Path::new("../posticum.config.json");
    println!("cargo:rerun-if-changed={}", file.display());
    // Іконку вікна й файлу вшиває tauri_build і generate_context!, але самі вони зміну іконок не відстежують:
    // без цього рядка кешована збірка лишає стару іконку.
    println!("cargo:rerun-if-changed=icons");
    println!("cargo:rerun-if-env-changed=POSTICUM_GITHUB_CLIENT_ID");
    println!("cargo:rerun-if-env-changed=POSTICUM_GITHUB_APP_SLUG");

    let config: serde_json::Value = fs::read_to_string(file)
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default();
    let pick = |var: &str, key: &str| {
        env::var(var).ok().filter(|v| !v.is_empty()).or_else(|| config[key].as_str().map(str::trim).map(String::from)).unwrap_or_default()
    };
    println!("cargo:rustc-env=POSTICUM_GITHUB_CLIENT_ID={}", pick("POSTICUM_GITHUB_CLIENT_ID", "githubClientId"));
    println!("cargo:rustc-env=POSTICUM_GITHUB_APP_SLUG={}", pick("POSTICUM_GITHUB_APP_SLUG", "githubAppSlug"));

    tauri_build::build()
}
