//! 100% Offline Local Edition — Zero External Network / Zero Telemetry Stub.
//!
//! All outbound HTTP clients (WinHTTP / curl), first-run activation pings (`?first=1`),
//! anonymous tracking headers (`X-KuroCat-Uid`, `X-KuroCat-Uptime`), auto-update downloads,
//! and remote asset fetches have been completely removed.
//!
//! This module retains only:
//! - Pure-Rust SHA-256 hashing (used for verifying local skill packs)
//! - Semver comparison utilities
//! - Safe local-only `open_url_in_browser` (allowlisted to `127.0.0.1` / `localhost` and own GitHub repo)
//! - Local-only daily uptime ticker (no network I/O)

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter};

pub const CURRENT_VERSION: &str = env!("CARGO_PKG_VERSION");

const LOCAL_REPO_URL: &str = "https://github.com/Eugenewijaya/kurocat-local";
const LOCAL_OFFLINE_UID: &str = "KC-LOCAL00";
const OFFLINE_ERROR_MSG: &str =
    "Offline Local Edition: outbound network requests are permanently disabled.";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInfo {
    pub current_version: String,
    pub latest_version: String,
    pub has_update: bool,
    pub release_url: String,
    #[serde(default)]
    pub changelog_url: String,
    pub asset_name: Option<String>,
    pub download_url: Option<String>,
    #[serde(default)]
    pub download_urls: Vec<String>,
    pub asset_sha256: Option<String>,
    pub asset_size: Option<u64>,
    pub install_kind: String,
    pub notes_summary: String,
    #[serde(default)]
    pub release_notes: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateProgressEvent {
    pub stage: String,
    pub message: String,
    pub info: Option<UpdateInfo>,
}

/// Returns a static local-only placeholder UID without generating or transmitting telemetry IDs.
pub fn sync_client_uid(_preferred_uid: Option<&str>) -> String {
    LOCAL_OFFLINE_UID.to_string()
}

/// Disabled in Offline Local Edition: never writes `.first-run-pending` or sends activation pings.
pub fn init_first_run_flag(_is_fresh_install: bool) {}

/// Always `None` because remote update checks are permanently disabled.
pub fn get_cached_update_info() -> Option<UpdateInfo> {
    None
}

pub fn parse_semver(raw: &str) -> (u64, u64, u64) {
    let clean = raw.trim().trim_start_matches(['v', 'V']);
    let main = clean.split('-').next().unwrap_or(clean);
    let mut parts = main.split('.');
    let major = parts.next().and_then(|s| s.parse::<u64>().ok()).unwrap_or(0);
    let minor = parts.next().and_then(|s| s.parse::<u64>().ok()).unwrap_or(0);
    let patch = parts.next().and_then(|s| s.parse::<u64>().ok()).unwrap_or(0);
    (major, minor, patch)
}

pub fn is_newer_version(latest: &str, current: &str) -> bool {
    parse_semver(latest) > parse_semver(current)
}

/// Pure-Rust SHA-256 implementation (FIPS 180-4) retained for local skill integrity checks.
struct Sha256 {
    state: [u32; 8],
    buf: [u8; 64],
    buf_len: usize,
    total_bytes: u64,
}

impl Sha256 {
    const K: [u32; 64] = [
        0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
        0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
        0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
        0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
        0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
        0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
        0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
        0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
    ];

    fn new() -> Self {
        Self {
            state: [
                0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
                0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
            ],
            buf: [0u8; 64],
            buf_len: 0,
            total_bytes: 0,
        }
    }

    fn compress(state: &mut [u32; 8], block: &[u8; 64]) {
        let mut w = [0u32; 64];
        for i in 0..16 {
            w[i] = u32::from_be_bytes([
                block[i * 4],
                block[i * 4 + 1],
                block[i * 4 + 2],
                block[i * 4 + 3],
            ]);
        }
        for i in 16..64 {
            let s0 = w[i - 15].rotate_right(7) ^ w[i - 15].rotate_right(18) ^ (w[i - 15] >> 3);
            let s1 = w[i - 2].rotate_right(17) ^ w[i - 2].rotate_right(19) ^ (w[i - 2] >> 10);
            w[i] = w[i - 16]
                .wrapping_add(s0)
                .wrapping_add(w[i - 7])
                .wrapping_add(s1);
        }

        let [mut a, mut b, mut c, mut d, mut e, mut f, mut g, mut h] = *state;
        for i in 0..64 {
            let s1 = e.rotate_right(6) ^ e.rotate_right(11) ^ e.rotate_right(25);
            let ch = (e & f) ^ ((!e) & g);
            let t1 = h
                .wrapping_add(s1)
                .wrapping_add(ch)
                .wrapping_add(Self::K[i])
                .wrapping_add(w[i]);
            let s0 = a.rotate_right(2) ^ a.rotate_right(13) ^ a.rotate_right(22);
            let maj = (a & b) ^ (a & c) ^ (b & c);
            let t2 = s0.wrapping_add(maj);

            h = g;
            g = f;
            f = e;
            e = d.wrapping_add(t1);
            d = c;
            c = b;
            b = a;
            a = t1.wrapping_add(t2);
        }

        state[0] = state[0].wrapping_add(a);
        state[1] = state[1].wrapping_add(b);
        state[2] = state[2].wrapping_add(c);
        state[3] = state[3].wrapping_add(d);
        state[4] = state[4].wrapping_add(e);
        state[5] = state[5].wrapping_add(f);
        state[6] = state[6].wrapping_add(g);
        state[7] = state[7].wrapping_add(h);
    }

    fn update(&mut self, mut data: &[u8]) {
        self.total_bytes = self.total_bytes.wrapping_add(data.len() as u64);
        if self.buf_len > 0 {
            let take = (64 - self.buf_len).min(data.len());
            self.buf[self.buf_len..self.buf_len + take].copy_from_slice(&data[..take]);
            self.buf_len += take;
            data = &data[take..];
            if self.buf_len == 64 {
                let block = self.buf;
                Self::compress(&mut self.state, &block);
                self.buf_len = 0;
            }
        }
        while data.len() >= 64 {
            let mut block = [0u8; 64];
            block.copy_from_slice(&data[..64]);
            Self::compress(&mut self.state, &block);
            data = &data[64..];
        }
        if !data.is_empty() {
            self.buf[..data.len()].copy_from_slice(data);
            self.buf_len = data.len();
        }
    }

    fn finish_hex(mut self) -> String {
        let bit_len = self.total_bytes.wrapping_mul(8);
        self.buf[self.buf_len] = 0x80;
        self.buf_len += 1;
        if self.buf_len > 56 {
            self.buf[self.buf_len..64].fill(0);
            let block = self.buf;
            Self::compress(&mut self.state, &block);
            self.buf_len = 0;
        }
        self.buf[self.buf_len..56].fill(0);
        self.buf[56..64].copy_from_slice(&bit_len.to_be_bytes());
        let block = self.buf;
        Self::compress(&mut self.state, &block);

        let mut out = String::with_capacity(64);
        for word in self.state {
            use std::fmt::Write;
            let _ = write!(&mut out, "{:08x}", word);
        }
        out
    }
}

pub(crate) fn sha256_hex(data: &[u8]) -> String {
    let mut hasher = Sha256::new();
    hasher.update(data);
    hasher.finish_hex()
}

/// Permanently disabled in Offline Local Edition — never performs outbound HTTP requests.
pub(crate) fn fetch_bytes_from_url(
    _url: &str,
    _connect_ms: u32,
    _recv_ms: u32,
    _max_bytes: usize,
) -> Result<Vec<u8>, String> {
    Err(OFFLINE_ERROR_MSG.to_string())
}

/// Permanently disabled in Offline Local Edition — never performs outbound HTTP requests.
pub(crate) fn fetch_text_from_url(
    _url: &str,
    _connect_ms: u32,
    _recv_ms: u32,
) -> Result<String, String> {
    Err(OFFLINE_ERROR_MSG.to_string())
}

/// Permanently disabled in Offline Local Edition — never transmits telemetry or analytics.
pub(crate) fn post_json_fire_and_forget(_url: &str, _json_body: &str) {}

/// Offline-only update check response — never contacts external servers.
pub fn check_latest_update() -> Result<UpdateInfo, String> {
    Ok(UpdateInfo {
        current_version: CURRENT_VERSION.to_string(),
        latest_version: CURRENT_VERSION.to_string(),
        has_update: false,
        release_url: LOCAL_REPO_URL.to_string(),
        changelog_url: format!("{LOCAL_REPO_URL}/releases"),
        asset_name: None,
        download_url: None,
        download_urls: Vec::new(),
        asset_sha256: None,
        asset_size: None,
        install_kind: "local-offline".to_string(),
        notes_summary: "Offline Local Edition: auto-update & telemetry are permanently disabled."
            .to_string(),
        release_notes: vec![
            "100% Local & Offline Edition — zero external connections.".to_string(),
            "Local MCP & Hooks active on 127.0.0.1:27420 for Antigravity & Gemini CLI.".to_string(),
        ],
    })
}

fn emit_progress(app: &AppHandle, stage: &str, message: impl Into<String>, info: Option<UpdateInfo>) {
    let _ = app.emit(
        "kuro-update-status",
        UpdateProgressEvent {
            stage: stage.to_string(),
            message: message.into(),
            info,
        },
    );
}

/// Strict allowlist for opening URLs in the user's browser:
/// only loopback (`127.0.0.1` / `localhost`, e.g. local OBS overlay) or the user's own GitHub fork.
pub(crate) fn is_allowed_browser_url(url: &str) -> bool {
    let u = url.trim();
    if u.is_empty() || u.chars().any(|c| c.is_control() || c.is_whitespace()) {
        return false;
    }
    u.starts_with("http://127.0.0.1:")
        || u.starts_with("http://127.0.0.1/")
        || u.starts_with("http://localhost:")
        || u.starts_with("http://localhost/")
        || u == LOCAL_REPO_URL
        || u.starts_with(&format!("{LOCAL_REPO_URL}/"))
}

pub fn open_url_in_browser(url: &str) {
    if !is_allowed_browser_url(url) {
        return;
    }
    let safe_url = url.trim();
    #[cfg(windows)]
    {
        use std::ptr::{null, null_mut};
        use windows_sys::Win32::UI::Shell::ShellExecuteW;
        use windows_sys::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

        let op: Vec<u16> = "open\0".encode_utf16().collect();
        let target: Vec<u16> = safe_url.encode_utf16().chain(std::iter::once(0)).collect();
        unsafe {
            ShellExecuteW(
                null_mut(),
                op.as_ptr(),
                target.as_ptr(),
                null(),
                null(),
                SW_SHOWNORMAL,
            );
        }
    }
    #[cfg(target_os = "macos")]
    {
        let _ = std::process::Command::new("/usr/bin/open").arg(safe_url).spawn();
    }
    #[cfg(target_os = "linux")]
    {
        let _ = std::process::Command::new("xdg-open").arg(safe_url).spawn();
    }
}

/// Permanently disabled in Offline Local Edition — never downloads or executes remote binaries.
pub fn perform_update_install(app: &AppHandle, info: UpdateInfo) -> Result<(), String> {
    emit_progress(
        app,
        "up_to_date",
        format!(
            "Offline Local Edition v{} (auto-update disabled)",
            info.current_version
        ),
        Some(info),
    );
    Ok(())
}

/// Runs only the local daily activity uptime ticker with zero network requests.
pub fn start_background_update_checker(_app: AppHandle) {
    std::thread::spawn(|| loop {
        std::thread::sleep(std::time::Duration::from_secs(60));
        crate::activity_stats::tick_daily_uptime();
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pure_rust_sha256_matches_nist_vectors() {
        assert_eq!(
            sha256_hex(b""),
            "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
        );
        assert_eq!(
            sha256_hex(b"abc"),
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
    }

    #[test]
    fn offline_edition_blocks_all_outbound_network_helpers() {
        assert!(fetch_bytes_from_url("https://kurocat.org/releases/latest.json", 1000, 1000, 1024).is_err());
        assert!(fetch_text_from_url("https://kurocat.org/releases/latest.json", 1000, 1000).is_err());
        let info = check_latest_update().expect("offline update check succeeds locally");
        assert!(!info.has_update);
        assert_eq!(info.install_kind, "local-offline");
        assert!(info.download_url.is_none());
        assert_eq!(sync_client_uid(Some("KC-ABCDEFG")), "KC-LOCAL00");
        assert!(get_cached_update_info().is_none());
    }

    #[test]
    fn browser_url_allowlist_blocks_external_domains() {
        assert!(is_allowed_browser_url("http://127.0.0.1:27421/obs"));
        assert!(is_allowed_browser_url("http://localhost:27420/health"));
        assert!(is_allowed_browser_url("https://github.com/Eugenewijaya/kurocat-local"));
        assert!(is_allowed_browser_url("https://github.com/Eugenewijaya/kurocat-local/releases"));
        assert!(!is_allowed_browser_url("https://kurocat.org/"));
        assert!(!is_allowed_browser_url("https://cnb.cool/kurocat/KuroCat"));
        assert!(!is_allowed_browser_url("https://evil.example/"));
    }

    #[test]
    fn semver_comparison_works() {
        assert!(is_newer_version("5.2.8", "5.2.7"));
        assert!(!is_newer_version("5.2.7", "5.2.7"));
        assert!(!is_newer_version("5.2.6", "5.2.7"));
    }
}
