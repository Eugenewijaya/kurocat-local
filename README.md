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
| **Camera Face & Eye Tracking** | Tidak tersedia | **100% Offline & Opt-In** (OFF secara default) — MediaPipe FaceLandmarker WASM + model `.task` dibundel lokal, video-only (`audio: false`, mikrofon selalu ditolak), frame hanya di RAM |

---

## Fitur Baru: Camera Face & Eye Tracking (100% Offline / Lokal)

Aktifkan secara opsional lewat **Klik kanan kucing → Appearance → Camera Face & Eye Tracking (Local)** atau dari **System Tray → Appearance → Camera Face & Eye Tracking (100% Local)**.

- **Arah Mata & Pose Kepala Real-time**: Pupil mata, kedipan (*blink*), serta arah toleh/miring kepala kucing (mode **3D** & **2D**) mengikuti mata dan kepala Anda lewat webcam.
- **Deteksi Ekspresi Wajah Lokal (MediaPipe 52 ARKit Blendshapes + Iris Landmarks)**:
  - 😊 **Senyum / Happy** — mata melengkung senang `◠`, pipi merona, telinga terangkat.
  - 😠 **Marah / Angry** — alis menukik, telinga *airplane*, tanda `💢`, mulut mendesis.
  - 😤 **Cemberut / Kesal (Pout)** — tatapan cemberut menggemaskan + kepala sedikit miring.
  - 😢 **Sedih / Nangis (Cry)** — telinga layu, getaran halus, animasi tetesan air mata berkilau.
  - 😮 **Kaget / Penasaran (Surprised)** — mata membulat lebar + mulut terbuka `O`.
  - 😴 **Ngantuk (Sleepy)** — kelopak mata berat saat mata terpejam >= 450ms atau menguap (kedipan normal 150ms tidak memicu ngantuk).
- **Jaminan Privasi Ketat**:
  - **OFF secara default** (strict opt-in). Saat OFF, engine MediaPipe tidak dimuat sama sekali.
  - **Video-only (`audio: false`)**: permission gate native WebView2 di Rust selalu **menolak mikrofon** dan hanya mengizinkan kamera saat toggle aktif.
  - **100% On-Device**: model `face_landmarker.task` (Apache-2.0) dan WASM dibundel di dalam aplikasi — nol request ke internet/CDN.
  - **Auto-Pause & Instant LED Off**: otomatis berhenti saat password privacy guard aktif, kucing disembunyikan, layar sleep, atau aplikasi ditutup.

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
node scripts/test-face-tracking.mjs
cargo test --manifest-path src-tauri/Cargo.toml
npx tauri build --bundles nsis
```

## Lisensi & Atribusi

Dirilis di bawah [Lisensi MIT](./LICENSE). Berdasarkan kode sumber terbuka [qianyiai/KuroCat](https://github.com/qianyiai/KuroCat) oleh Kevin Hao & KuroCat Contributors (MIT License). Model lokal MediaPipe Face Landmarker (`@mediapipe/tasks-vision`) berlisensi Apache-2.0 dari Google.
