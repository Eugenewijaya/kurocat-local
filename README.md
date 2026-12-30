# KuroCat Local Edition (`Eugenewijaya/kurocat-local`)

**100% Open-Source · 100% Offline (Zero External Network) · Native Antigravity & Gemini CLI Companion (Windows 10/11 x64)**

Fork independen berlisensi **MIT** dari kode sumber publik [qianyiai/KuroCat](https://github.com/qianyiai/KuroCat) (`v5.2.7`), yang sudah dibersihkan total dari telemetri, auto-updater eksternal, dan seluruh koneksi ke server pihak luar agar berjalan **100% di ekosistem lokal Anda**.

---

## Jaminan Keamanan & Isolasi Ekosistem Lokal

| Komponen | Upstream (`qianyiai/KuroCat`) | **KuroCat Local Edition (Repo Ini)** |
| :--- | :--- | :--- |
| **Source vs Binary** | Rilis `v5.2.8`–`v5.3.0` binary manual tidak sinkron dengan source publik | **100% transparan**: di-build otomatis oleh GitHub Actions langsung dari source di repo ini + `SHA256SUMS.txt` |
| **Koneksi Keluar / WinHTTP** | Menggunakan `WinHTTP` / `curl` ke `kurocat.org`, `cnb.cool`, `github.com` | **Dihapus total**: `Win32_Networking_WinHttp` dihapus dari `Cargo.toml` + dicek otomatis di CI (zero `winhttp.dll` import) |
| **Telemetri & Tracking** | Ping `?first=1`, `X-KuroCat-Uid`, `X-KuroCat-Uptime`, `POST /api/v1/adopts` | **Dihapus total** (nol ping keluar, nol ID pelacakan) |
| **Auto-Updater** | Unduh & jalankan installer dari `kurocat.org/releases/latest.json` | **Dinonaktifkan permanen** — tidak pernah mengunduh atau menjalankan file dari luar |
| **WebSocket Multiplayer & Plaza Cloud** | `wss://kurocat.org/ws/visit` & fetch aset remote | **Dinonaktifkan permanen** di kode Rust & TypeScript |
| **WebView2 CSP** | `csp: null` | **Strict Offline CSP** di `tauri.conf.json` (hanya `self`, `ipc:`, `127.0.0.1:27420/27421`, `data:`, `blob:`) |
| **Pemindaian File Startup** | Membaca `~/.cursor/hooks.json` saat startup | **Dinonaktifkan** — tidak menyentuh konfigurasi aplikasi lain secara otomatis |
| **Jalur Komunikasi Aktif** | Loopback + server eksternal | **Hanya loopback lokal `127.0.0.1:27420`** (dengan proteksi CSRF `Origin` & DNS Rebinding `Host` `403 Forbidden`) |

---

## Instalasi / Reinstall 1-Klik (Windows 10/11 x64)

Jalankan perintah berikut di **PowerShell** (akan mengunduh installer **hanya** dari GitHub Releases repo ini, memverifikasi **SHA-256**, melakukan reinstall bersih, lalu otomatis menghubungkan **Antigravity** & **Gemini CLI**):

```powershell
irm https://raw.githubusercontent.com/Eugenewijaya/kurocat-local/main/setup/install-windows.ps1 | iex
```

### Hanya Hubungkan / Perbarui Konfigurasi AI (Tanpa Reinstall)
Jika KuroCat sudah terpasang dan Anda hanya ingin mengatur koneksi **Antigravity** (`~/.gemini/config/mcp_config.json` & `hooks.json`) + **Gemini CLI** (`~/.gemini/settings.json`):

```powershell
irm https://raw.githubusercontent.com/Eugenewijaya/kurocat-local/main/setup/setup-ai-connect.ps1 | iex
```

### Cabut Koneksi AI Secara Bersih
Menghapus entri `kurocat` dari konfigurasi Antigravity & Gemini CLI (tetap menyimpan semua server MCP dan hook Anda yang lain + membuat backup `.bak`):

```powershell
irm https://raw.githubusercontent.com/Eugenewijaya/kurocat-local/main/setup/uninstall-ai-connect.ps1 | iex
```

---

## Detail Integrasi Antigravity & Gemini CLI

1. **Antigravity (`~/.gemini/config/`)**
   - **`mcp_config.json`**: Mendaftarkan server MCP `kurocat` via Stdio lokal (`KuroCat.exe --mcp`, dengan dukungan Streamable HTTP lokal `http://127.0.0.1:27420/mcp`).
   - **`hooks.json`**: Mendaftarkan grup `kurocat-companion` hanya pada event non-blocking (`SessionStart`, `PreInvocation`, `PostToolUse`, `Stop`) yang mengembalikan `{}` (protojson valid). Sengaja **tidak** memasang `PreToolUse` agar prompt persetujuan keamanan Antigravity tidak pernah terganggu.
2. **Gemini CLI (`~/.gemini/settings.json`)**
   - Mendaftarkan `mcpServers.kurocat` dan lifecycle hooks (`BeforeAgent`, `BeforeTool`, `AfterTool`, `AfterAgent`, `Notification`, `SessionEnd`) dengan `--hook --source GeminiCLI`.
3. **14 Tool MCP Lokal yang Tersedia**:
   `list_cats`, `get_cat_schema`, `upsert_cat`, `patch_cat`, `switch_cat`, `delete_cat`, `get_settings`, `update_settings`, `set_agent_status`, `trigger_action`, `get_piano_score_schema`, `learn_piano_song`, `list_piano_songs`, `delete_piano_song`.

---

## Build Sendiri dari Source (Opsional)

Prasyarat: Windows 10/11, Node.js 22+, Rust (`cargo`), Visual Studio C++ Build Tools.

```powershell
git clone https://github.com/Eugenewijaya/kurocat-local.git
cd kurocat-local
npm ci
npm run build
cargo test --manifest-path src-tauri/Cargo.toml
npx tauri build --bundles nsis
```

## Lisensi & Atribusi

Dirilis di bawah [Lisensi MIT](./LICENSE). Berdasarkan kode sumber terbuka [qianyiai/KuroCat](https://github.com/qianyiai/KuroCat) oleh Kevin Hao & KuroCat Contributors (MIT License).
