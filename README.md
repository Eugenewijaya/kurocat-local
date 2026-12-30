# KuroCat Local Edition (`Eugenewijaya/kurocat-local`)

**100% Open-Source · 100% Offline (Zero External Network) · Native Antigravity & Gemini CLI Companion (Windows 10/11 x64)**

🌐 **Landing Page (GitHub Pages)**: https://eugenewijaya.github.io/kurocat-local/

Fork independen berlisensi **MIT** dari kode sumber publik [qianyiai/KuroCat](https://github.com/qianyiai/KuroCat) (`v5.2.7`), yang sudah dibersihkan total dari telemetri, auto-updater eksternal, dan seluruh koneksi ke server pihak luar agar berjalan **100% di ekosistem lokal Anda** dengan inti Rust ultra-ringan (**< 10 MB** di Task Manager).

---

## Jaminan Keamanan & Isolasi Ekosistem Lokal

| Komponen | Upstream (`qianyiai/KuroCat`) | **KuroCat Local Edition (Repo Ini)** |
| :--- | :--- | :--- |
| **Source vs Binary** | Rilis `v5.2.8`–`v5.3.0` binary manual tidak sinkron dengan source publik | **100% transparan**: di-build otomatis oleh GitHub Actions langsung dari source di repo ini + `SHA256SUMS.txt` |
| **Koneksi Keluar / WinHTTP** | Menggunakan `WinHTTP` / `curl` ke `kurocat.org`, `cnb.cool`, `github.com` | **Dihapus total**: `Win32_Networking_WinHttp` dihapus dari `Cargo.toml` + dicek otomatis di CI (zero `winhttp.dll` import) |
| **Telemetri & Tracking** | Ping `?first=1`, `X-KuroCat-Uid`, `X-KuroCat-Uptime`, `POST /api/v1/adopts` | **Dihapus total** (nol ping keluar, nol ID pelacakan) |
| **Auto-Updater** | Unduh & jalankan installer dari `kurocat.org/releases/latest.json` | **Dinonaktifkan permanen** — tidak pernah mengunduh atau menjalankan file dari luar |
| **Marketplace / Cloud Plaza** | `wss://kurocat.org/ws/visit` & fetch katalog skin/skill remote | **Sengaja tanpa cloud market** — cukup **minta AI agent lokal (Antigravity / Gemini CLI)** via MCP untuk membuat & memasang skin/lagu sendiri |
| **WebView2 CSP** | `csp: null` | **Strict Offline CSP** di `tauri.conf.json` (hanya `self`, `ipc:`, `127.0.0.1:27420/27421`, `data:`, `blob:`) |
| **Pemindaian File Startup** | Membaca `~/.cursor/hooks.json` saat startup | **Dinonaktifkan** — tidak menyentuh konfigurasi aplikasi lain secara otomatis |
| **Jalur Komunikasi Aktif** | Loopback + server eksternal | **Hanya loopback lokal `127.0.0.1:27420`** (dengan proteksi CSRF `Origin` & DNS Rebinding `Host` `403 Forbidden`) |
| **Camera Face & Eye Tracking** | Tidak tersedia | **100% Offline & Opt-In** (OFF secara default) — MediaPipe FaceLandmarker WASM + model `.task` dibundel lokal, telemetri ODML dibuang saat build, video-only (`audio: false`, mikrofon selalu ditolak) |
| **Efisiensi Memori & RAM** | Ringan (Rust + V8 cap `40 MB`) | **Core Rust < 10 MB** + V8 cap **`40 MB`** (`--optimize-for-size`), lazy-load ML (**0 byte** saat OFF), zero-rAF saat hidden, & **instant working-set trim** 750 ms setelah kamera dimatikan |

---

## Tanpa Cloud Market / Plaza — Cukup Minta AI Agent Saja!

KuroCat Local sengaja **tidak menyediakan toko / Plaza online** agar tetap 100% terisolasi di ekosistem lokal Anda. Jika Anda ingin menambahkan karakter kustom, skin, aksesori, atau lagu piano seperti yang biasanya dicari di Plaza, cukup **minta AI agent (Antigravity / Gemini CLI)** langsung lewat 14 tool MCP lokal (`127.0.0.1:27420`):

- Contoh prompt: *"Pakai MCP kurocat: cek `get_cat_schema` lalu buatkan kucing kustom bertema Cyberpunk Ragdoll dengan kalung biru, dan pasang langsung pakai `upsert_cat` + `switch_cat`."*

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
- **Jaminan Privasi & Efisiensi Ketat**:
  - **OFF secara default** (strict opt-in). Saat OFF, engine MediaPipe tidak dimuat sama sekali (0 byte overhead RAM).
  - **Video-only (`audio: false`)**: permission gate native WebView2 di Rust selalu **menolak mikrofon** dan hanya mengizinkan kamera saat toggle aktif.
  - **100% On-Device & Zero Telemetry**: model `face_landmarker.task` (Apache-2.0) dan WASM dibundel lokal, dan plugin Vite fail-closed membuang logger ODML (`odml.pa.googleapis.com`) saat build.
  - **Auto-Pause, Instant LED Off, & Instant Memory Trim**: otomatis berhenti saat password privacy guard aktif, kucing disembunyikan, layar sleep, atau aplikasi ditutup; memanggil `trim_idle_memory` 750 ms setelah dimatikan agar RAM WebView2 langsung kembali rendah.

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

## Kontributor, Lisensi, & Atribusi

- **Eugene Wijaya ([@Eugenewijaya](https://github.com/Eugenewijaya))** — Maintainer *KuroCat Local Edition* (audit keamanan, isolasi 100% offline, integrasi Antigravity & Gemini CLI, Camera Face & Eye Tracking lokal, optimasi memori, dan GitHub Pages).
- **Kevin Hao & KuroCat Contributors ([qianyiai/KuroCat](https://github.com/qianyiai/KuroCat))** — Pencipta asli engine 3D/2D KuroCat, keyboard/mouse companion, password privacy guard, dan arsitektur Rust + Tauri (MIT License).
- **Google MediaPipe Team (`@mediapipe/tasks-vision`)** — Model on-device `face_landmarker.task` & runtime WASM XNNPACK (Apache-2.0 License, dengan telemetri ODML dihapus pada tahap build).

Dirilis di bawah [Lisensi MIT](./LICENSE).
