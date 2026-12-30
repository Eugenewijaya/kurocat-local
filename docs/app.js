/**
 * KuroCat Local Edition — GitHub Pages Interactive Script
 * Implements Modern Web Guidance patterns:
 * - Responsive single-tree popover/inline navigation with ResizeObserver
 * - Copy buttons using Invoker Commands (`command="--copy"`) with click fallback & live-region status
 * - Interactive 6-expression preview explorer & ID/EN bilingual switch
 */

(() => {
  'use strict';

  // ---------------------------------------------------------------------------
  // 1. Copy Button (Invoker Commands + Progressive Fallback + VoiceOver dedup)
  // ---------------------------------------------------------------------------
  const copyTimers = new WeakMap();
  let lastAnnounced = '';

  function legacyCopy(text) {
    const previousFocus = document.activeElement;
    const field = Object.assign(document.createElement('textarea'), { value: text });
    field.setAttribute('readonly', '');
    field.style.cssText = 'position:fixed;inset-block-start:0;opacity:0';
    document.body.append(field);
    field.select();
    try {
      return document.execCommand('copy');
    } finally {
      field.remove();
      if (previousFocus && typeof previousFocus.focus === 'function') {
        previousFocus.focus({ preventScroll: true });
      }
    }
  }

  function reportCopy(button, ok) {
    const tip = button.nextElementSibling;
    clearTimeout(copyTimers.get(button));
    button.removeAttribute('data-copied');
    button.removeAttribute('data-failed');
    const isEn = document.documentElement.lang === 'en';
    let message = ok ? (isEn ? 'Copied' : 'Tersalin') : isEn ? 'Copy failed' : 'Gagal menyalin';
    if (message === lastAnnounced) message += '\u00A0';
    lastAnnounced = message;

    if (tip) tip.textContent = '';
    void button.offsetWidth;
    button.setAttribute(ok ? 'data-copied' : 'data-failed', '');
    if (tip) {
      requestAnimationFrame(() => {
        tip.textContent = message;
      });
    }
    copyTimers.set(
      button,
      setTimeout(() => {
        button.removeAttribute('data-copied');
        button.removeAttribute('data-failed');
        if (tip) tip.textContent = '';
      }, 2000),
    );
  }

  async function runCopy(button, target) {
    const text = target.matches('input, textarea') ? target.value : target.innerText.trim();
    if (!text) return;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      } else if (!legacyCopy(text)) {
        throw new Error('Clipboard unavailable');
      }
      reportCopy(button, true);
    } catch {
      try {
        if (legacyCopy(text)) {
          reportCopy(button, true);
          return;
        }
      } catch {
        // fall through
      }
      reportCopy(button, false);
    }
  }

  if ('CommandEvent' in window) {
    document.addEventListener(
      'command',
      (event) => {
        if (event.command === '--copy' && event.source && event.target) {
          void runCopy(event.source, event.target);
        }
      },
      true,
    );
  } else {
    document.addEventListener('click', (event) => {
      if (event.defaultPrevented) return;
      const button = event.target.closest('button[command="--copy"]');
      if (!button) return;
      const targetId = button.getAttribute('commandfor');
      const target = targetId ? document.getElementById(targetId) : null;
      if (target) void runCopy(button, target);
    });
  }

  // ---------------------------------------------------------------------------
  // 2. Responsive Navbar (single <nav> tree: inline when fits, popover when tight)
  // ---------------------------------------------------------------------------
  const header = document.getElementById('site-header');
  const headerInner = document.getElementById('header-inner');
  const siteMenu = document.getElementById('site-menu');

  if (header && headerInner && siteMenu) {
    let lastWidth = 0;

    function syncNavbarLayout(force = false) {
      const currentWidth = header.clientWidth;
      const wasWide = header.classList.contains('is-wide');
      if (!force && !wasWide && currentWidth <= lastWidth) {
        lastWidth = currentWidth;
        return;
      }
      lastWidth = currentWidth;

      const wasOpen = !wasWide && siteMenu.matches(':popover-open');
      header.classList.add('is-measuring');
      header.classList.add('is-wide');
      siteMenu.removeAttribute('popover');

      const fits = headerInner.scrollWidth <= headerInner.clientWidth + 1;

      if (!fits) {
        header.classList.remove('is-wide');
        siteMenu.setAttribute('popover', 'auto');
        if (wasOpen && typeof siteMenu.showPopover === 'function') {
          try {
            siteMenu.showPopover();
          } catch {
            // ignore
          }
        }
      }

      requestAnimationFrame(() => {
        header.classList.remove('is-measuring');
      });
    }

    // Close mobile popover when user clicks an anchor link
    siteMenu.addEventListener('click', (event) => {
      if (event.target.closest('a') && !header.classList.contains('is-wide')) {
        if (typeof siteMenu.hidePopover === 'function') {
          try {
            siteMenu.hidePopover();
          } catch {
            // ignore
          }
        }
      }
    });

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => syncNavbarLayout(false));
      ro.observe(header);
      ro.observe(siteMenu);
    }
    window.addEventListener('load', () => syncNavbarLayout(true));
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => syncNavbarLayout(true));
    }
    syncNavbarLayout(true);
  }

  // ---------------------------------------------------------------------------
  // 3. Interactive 6-Expression Explorer + Bilingual (ID / EN) Toggle
  // ---------------------------------------------------------------------------
  const EXPRESSIONS = {
    id: {
      happy:
        '<strong>Senyum (happy):</strong> Mata melengkung ceria ◠, pipi merona lembut, dan telinga terangkat mengikuti senyum pengguna.',
      angry:
        '<strong>Marah (angry):</strong> Alis menukik tajam, telinga miring gaya airplane, tanda 💢 muncul, dan mulut mendesis.',
      pout:
        '<strong>Cemberut / Kesal (pout):</strong> Mata menyipit cemberut dengan kepala sedikit miring — dibedakan akurat dari marah penuh.',
      cry:
        '<strong>Sedih / Nangis (cry):</strong> Telinga layu, getaran halus, dan animasi tetesan air mata berkilau di mode 3D maupun 2D.',
      surprised:
        '<strong>Kaget / Penasaran (surprised):</strong> Pupil &amp; mata membulat lebar disertai mulut terbuka membentuk huruf O.',
      sleepy:
        '<strong>Ngantuk (sleepy):</strong> Kelopak mata berat saat mata terpejam ≥ 450 ms atau menguap (kedipan normal 150 ms tidak memicu ngantuk).',
    },
    en: {
      happy:
        '<strong>Smile (happy):</strong> Joyful upturned ◠ eye arcs, warm rosy blush, and perky lifted ears mirroring your smile.',
      angry:
        '<strong>Angry (angry):</strong> Furrowed brows, flattened airplane ears, animated 💢 mark, and fierce little hiss.',
      pout:
        '<strong>Pout / Annoyed (pout):</strong> Grumpy narrowed eyes and subtle head tilt — cleanly separated from full anger.',
      cry:
        '<strong>Sad / Crying (cry):</strong> Droopy ears, gentle tremble, and shimmering animated teardrops in both 3D and 2D modes.',
      surprised:
        '<strong>Surprised (surprised):</strong> Wide dilated eyes, raised brows, and a surprised open O mouth.',
      sleepy:
        '<strong>Sleepy (sleepy):</strong> Heavy drowsy eyelids when eyes stay shut ≥ 450 ms or during a yawn (normal 150 ms blinks stay awake).',
    },
  };

  let currentLang = 'id';
  let activeExpr = 'happy';

  const exprButtons = document.querySelectorAll('.expr-btn');
  const exprDesc = document.getElementById('expr-desc');

  function renderExpressionDesc() {
    if (!exprDesc) return;
    const dict = EXPRESSIONS[currentLang] || EXPRESSIONS.id;
    exprDesc.innerHTML = dict[activeExpr] || dict.happy;
  }

  exprButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.getAttribute('data-expr');
      if (!key) return;
      activeExpr = key;
      exprButtons.forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
      renderExpressionDesc();
    });
  });

  const EN_STRINGS = {
    skip: 'Skip to main content',
    'nav.menu': 'Menu',
    'nav.diff': 'Diff',
    'nav.ai': 'MCP AI',
    'nav.face': 'Face Tracking',
    'nav.ram': '<10 MB RAM',
    'nav.contrib': 'Contributors',
    'nav.download': 'Download',
    'hero.eyebrow': 'WINDOWS 10/11 X64 · OPEN-SOURCE MIT · ZERO EXTERNAL NETWORK',
    'hero.title': 'A 100% offline desktop cat built for your local AI ecosystem.',
    'hero.lead':
      'An independent MIT fork of <strong>KuroCat (v5.2.7)</strong> stripped of telemetry, auto-updaters, and cloud marketplaces — featuring native <strong>Antigravity &amp; Gemini CLI</strong> MCP/Hooks, on-device <strong>Camera Face &amp; Eye Tracking</strong>, and an ultra-lean <strong>Rust</strong> core under <strong>10 MB</strong>.',
    'hero.install_label': '1-Click Install / Update (Windows PowerShell · SHA-256 Verified)',
    'hero.cta_release': 'Download Installer (.exe + SHA-256)',
    'hero.cta_source': 'Audit Source on GitHub',
    'metric.rust': 'Rust Core (Task Manager)',
    'metric.net': 'Telemetry & WinHTTP',
    'metric.mcp': 'Local Loopback MCP',
    'metric.tests': 'Windows CI Unit Tests',
    'lab.title': '6 On-Device Camera Expressions',
    'lab.meta': 'audio: false · 100% on-device',
    'expr.happy': 'Smile',
    'expr.angry': 'Angry',
    'expr.pout': 'Pout',
    'expr.cry': 'Cry',
    'expr.surprised': 'Surprised',
    'expr.sleepy': 'Sleepy',
    'diff.eyebrow': 'ARCHITECTURAL DIFF AUDIT',
    'diff.title': 'What makes KuroCat Local different from upstream?',
    'diff.lead':
      'Built transparently from the public MIT source of qianyiai/KuroCat (v5.2.7) with strict offline isolation, auditable CI builds, and local-only AI integration.',
    'diff.caption':
      'Technical comparison: Upstream qianyiai/KuroCat vs KuroCat Local Edition (Eugenewijaya/kurocat-local)',
    'diff.col_aspect': 'Aspect',
    'diff.col_upstream': 'Upstream (qianyiai/KuroCat)',
    'diff.col_local': 'KuroCat Local Edition (This Repo)',
    'diff.r1_k': 'Binary Transparency',
    'diff.r1_u': 'Manual v5.2.8–v5.3.0 release binaries diverge from the public main branch source.',
    'diff.r1_l':
      '<strong>100% reproducible GitHub Actions CI build</strong> directly from public source with <code>SHA256SUMS.txt</code>.',
    'diff.r2_k': 'Outbound Network & WinHTTP',
    'diff.r2_u': 'Uses <code>WinHTTP</code> / <code>curl</code> against <code>kurocat.org</code> and <code>cnb.cool</code>.',
    'diff.r2_l':
      '<code>Win32_Networking_WinHttp</code> <strong>removed from Cargo.toml</strong> + CI security gate: <strong>zero <code>winhttp.dll</code> references</strong>.',
    'diff.r3_k': 'Telemetry & Auto-Updater',
    'diff.r3_u': 'Sends <code>?first=1</code> pings, <code>X-KuroCat-Uid</code> headers, and downloads external installers.',
    'diff.r3_l':
      '<strong>Permanently removed</strong>. Zero tracking pings, zero telemetry IDs, and zero silent downloads.',
    'diff.r4_k': 'Cloud Marketplace / Plaza',
    'diff.r4_u': 'Fetches remote skins, skills, and multiplayer rooms from external cloud servers.',
    'diff.r4_l':
      '<strong>Intentionally no cloud market</strong> to stay 100% offline. Just <strong>ask your local AI agent via MCP</strong> to create or install custom skins &amp; songs.',
    'diff.r5_k': 'Local AI Integration',
    'diff.r5_u': 'Scans third-party config files (<code>~/.cursor/hooks.json</code>) on startup.',
    'diff.r5_l':
      'Auto-configures <strong>Antigravity</strong> &amp; <strong>Gemini CLI</strong> on <code>127.0.0.1:27420</code> with safe non-blocking hooks (zero startup file scanning).',
    'diff.r6_k': 'Camera Face & Eye Tracking',
    'diff.r6_u': 'Cursor gaze only; no webcam facial expression or eye direction tracking.',
    'diff.r6_l':
      '<strong>100% offline MediaPipe on-device</strong> (strict opt-in, OFF by default): eye gaze, blink, head pose, 6 expressions, with ODML telemetry stripped at build time.',
    'diff.r7_k': 'WebView2 CSP & Permissions',
    'diff.r7_u': '<code>csp: null</code> with unrestricted outbound WebView2 connections.',
    'diff.r7_l':
      '<strong>Strict Offline CSP</strong> + native Rust WebView2 gate: microphone <strong>always denied</strong>, camera allowed only when toggled ON.',
    'diff.r8_k': 'Memory Efficiency',
    'diff.r8_u': 'Lean Rust backend + 40 MB V8 cap + 90s periodic working-set trim.',
    'diff.r8_l':
      'Keeps <strong>&lt;10 MB Rust core</strong> &amp; <code>40 MB</code> V8 cap, zero-byte lazy-load ML when OFF, <strong>zero-rAF when hidden</strong>, and <strong>instant working-set trim</strong> on camera stop.',
    'ai.eyebrow': 'ZERO CLOUD MARKETPLACE · LOCAL MCP FIRST',
    'ai.title': 'No online Plaza or store — want a custom skin or song? Just ask your AI agent.',
    'ai.lead':
      'KuroCat Local deliberately removes remote marketplaces so nothing ever leaves your machine. Instead, Antigravity and Gemini CLI connect over 127.0.0.1:27420 so you install and customize everything locally.',
    'ai.figcap':
      '100% local loopback via 127.0.0.1:27420 with strict Origin CSRF and Host DNS-rebinding protection (403 Forbidden).',
    'ai.callout_title': 'Philosophy: Self-Installed Through Your Own AI Agent',
    'ai.callout_body':
      'Want a Plaza-style custom cat? No third-party store needed. Ask Antigravity or Gemini CLI to read get_cat_schema, craft your custom cat parameters locally, and apply them immediately via upsert_cat and switch_cat.',
    'ai.p1_title': '1. Create & install a custom cat skin (Plaza replacement)',
    'ai.p2_title': '2. Teach KuroCat a new local piano score',
    'ai.p3_title': '3. Reconnect Antigravity & Gemini CLI anytime',
    'ai.tools_label': '14 Local MCP Tools Included:',
    'face.eyebrow': 'ON-DEVICE ML · PRIVACY FIRST',
    'face.title': '100% local Camera Face & Eye Tracking.',
    'face.lead':
      'Mirrors your eye direction, live blinks, head pose, and 6 facial expressions using a locally bundled MediaPipe face_landmarker.task model — no internet, no cloud, and no microphone.',
    'face.c1_t': 'Mirror-Natural Eye Gaze & Blinks',
    'face.c1_b':
      'Fuses 52 ARKit blendshapes, iris landmarks (468..477), and a 4×4 head rotation matrix with hysteresis smoothing for fluid 3D and 2D animations.',
    'face.c2_t': 'MediaPipe Telemetry Stripped at Build',
    'face.c2_b':
      'A fail-closed Vite plugin strips the hidden ODML telemetry logger (odml.pa.googleapis.com) and CDN fallback during build. Headless offline Chromium audit confirms 0 external requests and 0 CSP violations.',
    'face.c3_t': 'Strict Opt-In & Instant Webcam LED Off',
    'face.c3_b':
      'OFF by default. A native Rust WebView2 permission gate permanently denies microphone access and stops every camera track immediately on toggle off, pet hide, display sleep, or quit.',
    'ram.eyebrow': 'RUST + TAURI V2 ARCHITECTURE',
    'ram.title': 'Under 10 MB in Rust, engineered against RAM spikes.',
    'ram.lead':
      'No Electron bloat. KuroCat Local runs on a native Rust core with aggressive memory caps so daily desktop usage stays remarkably fast and light.',
    'ram.b1_n': 'Main Rust Process (KuroCat.exe)',
    'ram.b1_d': 'Native Rust binary with zero WinHTTP, zero cloud polling threads, and no Node runtime.',
    'ram.b2_n': 'ML Overhead while Camera is OFF (Default)',
    'ram.b2_d': 'The vision_bundle chunk, 14 MB WASM, and 3.6 MB model are never loaded until opted in.',
    'ram.b3_n': 'Measured V8 JS Heap (Camera + MediaPipe ON)',
    'ram.b3_d': 'Locked to --max-old-space-size=40 --optimize-for-size (stress-tested across 80 consecutive frames).',
    'ram.a1_t': 'Instant OS Working-Set Trim on Camera Stop',
    'ram.a1_b':
      '750 ms after disabling Face Tracking, the frontend invokes Rust trim_idle_memory(force: true) to shed freed WebView2 working-set pages immediately instead of waiting 90 seconds.',
    'ram.a2_t': 'Zero-rAF When Hidden & Zero Per-Frame Sample Churn',
    'ram.a2_b':
      'A visibilitychange listener pauses requestAnimationFrame completely when occluded/hidden, while reusing the sample payload object to keep V8 GC quiet.',
    'ram.a3_t': '12 FPS XNNPACK CPU Inference (320×240)',
    'ram.a3_b':
      'Runs MediaPipe on delegate: "CPU" (~26 ms/frame) so it never allocates a competing WebGL context or eats GPU VRAM while gaming or coding.',
    'contrib.eyebrow': 'CONTRIBUTORS & OPEN-SOURCE ATTRIBUTION',
    'contrib.title': 'Built on open-source craftsmanship.',
    'contrib.lead':
      'KuroCat Local fully honors the upstream MIT license and credits the original authors and open-source foundations that make it possible.',
    'contrib.r1_role': 'MAINTAINER · LOCAL EDITION',
    'contrib.r1_desc':
      'Static & dynamic security audits, full WinHTTP/telemetry/cloud removal, native Antigravity & Gemini CLI integration (MCP + protojson hooks), 100% offline Camera Face & Eye Tracking, and V8/WebView2 memory optimization.',
    'contrib.r2_role': 'UPSTREAM CREATOR · ORIGINAL ENGINE',
    'contrib.r2_desc':
      'Original creator of KuroCat desktop pet: Three.js 3D/2D cat engine, keyboard & mouse companion, OS-level password privacy guard, desktop piano, and ultra-light Rust + Tauri architecture.',
    'contrib.r3_role': 'ON-DEVICE ML MODEL & RUNTIME',
    'contrib.r3_desc':
      'Apache-2.0 float16 face_landmarker.task (52 ARKit blendshapes + 478 iris landmarks) and XNNPACK WASM runtime bundled 100% locally with ODML telemetry removed at build time.',
    'contrib.r4_role': 'OPEN FOR PULL REQUESTS',
    'contrib.r4_title': 'Want to contribute?',
    'contrib.r4_desc':
      'All source code, offline audit scripts, and GitHub Actions workflows are open. Feel free to open an Issue or Pull Request for fixes, local skin presets, or memory improvements.',
    'footer.copy':
      'KuroCat Local Edition — MIT License. 100% open-source, 100% offline, running inside your local ecosystem.',
  };

  // Snapshot original Indonesian strings from DOM on load
  const ID_TEXT = new Map();
  const ID_HTML = new Map();
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    ID_TEXT.set(el, el.textContent);
  });
  document.querySelectorAll('[data-i18n-html]').forEach((el) => {
    ID_HTML.set(el, el.innerHTML);
  });

  const langToggle = document.getElementById('lang-toggle');
  if (langToggle) {
    langToggle.addEventListener('click', () => {
      currentLang = currentLang === 'id' ? 'en' : 'id';
      document.documentElement.lang = currentLang;
      langToggle.textContent = currentLang === 'id' ? 'EN' : 'ID';
      langToggle.setAttribute(
        'aria-label',
        currentLang === 'id' ? 'Switch language to English' : 'Ganti bahasa ke Indonesia',
      );

      document.querySelectorAll('[data-i18n]').forEach((el) => {
        const key = el.getAttribute('data-i18n');
        if (currentLang === 'en' && key && EN_STRINGS[key]) {
          el.textContent = EN_STRINGS[key];
        } else if (ID_TEXT.has(el)) {
          el.textContent = ID_TEXT.get(el);
        }
      });

      document.querySelectorAll('[data-i18n-html]').forEach((el) => {
        const key = el.getAttribute('data-i18n-html');
        if (currentLang === 'en' && key && EN_STRINGS[key]) {
          el.innerHTML = EN_STRINGS[key];
        } else if (ID_HTML.has(el)) {
          el.innerHTML = ID_HTML.get(el);
        }
      });

      // Update copy button labels
      document.querySelectorAll('.copy-button .icon-copy').forEach((span) => {
        span.textContent = currentLang === 'en' ? 'Copy' : 'Salin';
      });
      document.querySelectorAll('.copy-button .icon-check').forEach((span) => {
        span.textContent = currentLang === 'en' ? '✓ Copied' : '✓ Tersalin';
      });

      renderExpressionDesc();
    });
  }
})();
