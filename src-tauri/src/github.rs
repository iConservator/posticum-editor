//! Вхід через GitHub (Device Flow) і запити до API.
//!
//! Токен не потрапляє у вебвікно: він зберігається в сховищі ключів системи, а JavaScript
//! лише просить Rust виконати запит до api.github.com від імені користувача.

use serde::{Deserialize, Serialize};
use serde_json::Value;

/// Client ID GitHub App «Posticum». Публічний: Device Flow не потребує секрету.
/// Береться під час збірки з posticum.config.json або змінної POSTICUM_GITHUB_CLIENT_ID (див. build.rs).
const CLIENT_ID: &str = env!("POSTICUM_GITHUB_CLIENT_ID");
/// Коротка назва застосунку на github.com/apps/<назва>: туди веде кнопка «Підключити репозиторій».
fn app_slug() -> &'static str {
    match env!("POSTICUM_GITHUB_APP_SLUG") {
        "" => "posticum",
        v => v,
    }
}
const SERVICE: &str = "dev.posticum.editor";
const ACCOUNT: &str = "github";
const API: &str = "https://api.github.com";
const USER_AGENT: &str = concat!("Posticum-Editor/", env!("CARGO_PKG_VERSION"));

fn http() -> Result<reqwest::Client, String> {
    reqwest::Client::builder().user_agent(USER_AGENT).build().map_err(|e| e.to_string())
}

fn entry() -> Result<keyring::Entry, String> {
    keyring::Entry::new(SERVICE, ACCOUNT).map_err(|e| e.to_string())
}

#[derive(Serialize, Deserialize)]
struct Stored {
    token: String,
    login: String,
}

fn stored() -> Option<Stored> {
    let raw = entry().ok()?.get_password().ok()?;
    serde_json::from_str(&raw).ok()
}

#[derive(Serialize)]
pub struct Config {
    /// false: програму зібрано без Client ID, вхід неможливий.
    ready: bool,
    install_url: String,
}

#[tauri::command]
pub fn config() -> Config {
    Config { ready: !CLIENT_ID.is_empty(), install_url: format!("https://github.com/apps/{}/installations/new", app_slug()) }
}

#[derive(Serialize, Deserialize)]
pub struct DeviceCode {
    device_code: String,
    user_code: String,
    verification_uri: String,
    expires_in: u64,
    interval: u64,
}

/// Крок 1: GitHub видає код, який людина вводить на github.com/login/device.
#[tauri::command]
pub async fn device_start() -> Result<DeviceCode, String> {
    if CLIENT_ID.is_empty() {
        return Err("Програму зібрано без POSTICUM_GITHUB_CLIENT_ID".into());
    }
    let res = http()?
        .post("https://github.com/login/device/code")
        .header("accept", "application/json")
        .form(&[("client_id", CLIENT_ID)])
        .send()
        .await
        .map_err(|e| e.to_string())?;
    let status = res.status();
    let body: Value = res.json().await.map_err(|e| e.to_string())?;
    if !status.is_success() || body.get("error").is_some() {
        return Err(explain(&body, status));
    }
    serde_json::from_value(body).map_err(|e| e.to_string())
}

/// Зрозуміле пояснення помилки GitHub замість голого коду відповіді.
fn explain(body: &Value, status: reqwest::StatusCode) -> String {
    match body["error"].as_str() {
        Some("device_flow_disabled") => {
            "У GitHub App не ввімкнено Device Flow: Settings → Developer settings → GitHub Apps → ваш застосунок → General → «Enable Device Flow»".into()
        }
        Some("incorrect_client_credentials") | Some("unauthorized_client") => {
            "GitHub не знає такого Client ID. Перевірте githubClientId у posticum.config.json і перезберіть програму".into()
        }
        Some(code) => format!("GitHub: {}", body["error_description"].as_str().unwrap_or(code)),
        None => format!("GitHub відповів {status}"),
    }
}

#[derive(Serialize)]
#[serde(tag = "status", rename_all = "snake_case")]
pub enum Poll {
    Pending,
    SlowDown { interval: u64 },
    Done { login: String },
    Expired,
    Denied,
}

/// Крок 2: перевірка, чи людина вже підтвердила код. Викликається не частіше за interval.
#[tauri::command]
pub async fn device_poll(device_code: String) -> Result<Poll, String> {
    let res: Value = http()?
        .post("https://github.com/login/oauth/access_token")
        .header("accept", "application/json")
        .form(&[
            ("client_id", CLIENT_ID),
            ("device_code", device_code.as_str()),
            ("grant_type", "urn:ietf:params:oauth:grant-type:device_code"),
        ])
        .send()
        .await
        .map_err(|e| e.to_string())?
        .json()
        .await
        .map_err(|e| e.to_string())?;

    if let Some(token) = res["access_token"].as_str() {
        let user: Value = http()?
            .get(format!("{API}/user"))
            .bearer_auth(token)
            .header("accept", "application/vnd.github+json")
            .send()
            .await
            .map_err(|e| e.to_string())?
            .json()
            .await
            .map_err(|e| e.to_string())?;
        let login = user["login"].as_str().unwrap_or_default().to_string();
        let json = serde_json::to_string(&Stored { token: token.into(), login: login.clone() }).map_err(|e| e.to_string())?;
        entry()?.set_password(&json).map_err(|e| e.to_string())?;
        return Ok(Poll::Done { login });
    }
    match res["error"].as_str() {
        Some("authorization_pending") => Ok(Poll::Pending),
        Some("slow_down") => Ok(Poll::SlowDown { interval: res["interval"].as_u64().unwrap_or(10) }),
        Some("expired_token") => Ok(Poll::Expired),
        Some("access_denied") => Ok(Poll::Denied),
        Some(other) => Err(res["error_description"].as_str().unwrap_or(other).to_string()),
        None => Err("Незрозуміла відповідь GitHub".into()),
    }
}

/// Хто увійшов: логін або нічого.
#[tauri::command]
pub fn session() -> Option<String> {
    stored().map(|s| s.login)
}

#[tauri::command]
pub fn sign_out() -> Result<(), String> {
    match entry()?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(e.to_string()),
    }
}

/// Запит лише до api.github.com: шлях починається з «/», повну адресу передати не можна,
/// тож токен не піде на чужий сервер.
async fn request(method: &str, path: &str, body: Option<Value>, accept: &str) -> Result<reqwest::Response, String> {
    if !path.starts_with('/') || path.starts_with("//") {
        return Err("Шлях до API має починатися з /".into());
    }
    let s = stored().ok_or("Потрібно увійти через GitHub")?;
    let method = reqwest::Method::from_bytes(method.as_bytes()).map_err(|e| e.to_string())?;
    let mut req = http()?
        .request(method, format!("{API}{path}"))
        .bearer_auth(&s.token)
        .header("accept", accept)
        .header("x-github-api-version", "2022-11-28");
    if let Some(b) = body {
        req = req.json(&b);
    }
    let res = req.send().await.map_err(|e| e.to_string())?;
    if res.status() == reqwest::StatusCode::UNAUTHORIZED {
        let _ = sign_out();
        return Err("Сесія GitHub завершилася, увійдіть знову".into());
    }
    if !res.status().is_success() {
        let status = res.status();
        let text = res.text().await.unwrap_or_default();
        let message = serde_json::from_str::<Value>(&text)
            .ok()
            .and_then(|v| v["message"].as_str().map(String::from))
            .unwrap_or(text);
        return Err(format!("GitHub {status}: {message}"));
    }
    Ok(res)
}

#[tauri::command]
pub async fn api(method: String, path: String, body: Option<Value>) -> Result<Value, String> {
    let res = request(&method, &path, body, "application/vnd.github+json").await?;
    if res.status() == reqwest::StatusCode::NO_CONTENT {
        return Ok(Value::Null);
    }
    res.json().await.map_err(|e| e.to_string())
}

/// Сирі байти файлу (фото для перегляду), у тому числі з приватного репозиторію.
#[tauri::command]
pub async fn api_raw(path: String) -> Result<tauri::ipc::Response, String> {
    let res = request("GET", &path, None, "application/vnd.github.raw").await?;
    let bytes = res.bytes().await.map_err(|e| e.to_string())?;
    Ok(tauri::ipc::Response::new(bytes.to_vec()))
}
