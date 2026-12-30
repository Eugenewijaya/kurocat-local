import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';

/**
 * Strips MediaPipe Tasks Vision's built-in ODML usage telemetry flusher
 * (`https://odml.pa.googleapis.com/v1/log`) and gstatic CDN fallback URL so the
 * production bundle makes ZERO external network requests or telemetry timers.
 */
function stripMediaPipeTelemetryPlugin(): Plugin {
  const ODML_CLASS_RE =
    /class\{constructor\([^)]*\)\{this\.j=\[\],this\.o=new [A-Za-z0-9_$]+,this\.i=[^}]*setInterval\(\(\)=>\{this\.flush\(\)\},6e4\)\}close\(\)\{[^}]*this\.flush\(\)\}flush\([^)]*\)\{[\s\S]*?https:\/\/odml\.pa\.googleapis\.com\/v1\/log[\s\S]*?net-send-failed",[^)]*\)\}\)\}\}\}/;
  const GSTATIC_RE = /"https:\/\/www\.gstatic\.com\/mediapipe\/tasks-\{task\}\/[^"]+"/g;

  return {
    name: 'kurocat-strip-mediapipe-telemetry',
    enforce: 'pre',
    transform(code, id) {
      if (!id.replace(/\\/g, '/').includes('@mediapipe/tasks-vision/vision_bundle')) {
        return null;
      }
      let out = code;
      if (out.includes('odml.pa.googleapis.com')) {
        if (!ODML_CLASS_RE.test(out)) {
          throw new Error(
            '[kurocat-offline-guard] Found odml.pa.googleapis.com in @mediapipe/tasks-vision, but telemetry class pattern did not match. Refusing to ship telemetry!',
          );
        }
        out = out.replace(
          ODML_CLASS_RE,
          'class{constructor(){this.j=[];this.error=Error("offline-disabled")}close(){this.j=[]}flush(t){this.j=[];t?.()}}',
        );
      }
      out = out.replace(GSTATIC_RE, '"/models/mediapipe"');
      if (out.includes('odml.pa.googleapis.com') || out.includes('gstatic.com/mediapipe')) {
        throw new Error(
          '[kurocat-offline-guard] External Google URL remained in @mediapipe/tasks-vision after transform!',
        );
      }
      return { code: out, map: null };
    },
  };
}

export default defineConfig({
  clearScreen: false,
  plugins: [stripMediaPipeTelemetryPlugin()],
  assetsInclude: ['**/*.glb'],
  build: {
    // Ensure compatibility with macOS 10.15 Catalina WKWebView (Safari 13-15) and Win7 WebView2 109
    target: ['safari13', 'chrome90'],
    // Keep binary audio/webp/json assets as clean files instead of +33% Base64 data URIs in JS chunks
    assetsInlineLimit: 0,
    rollupOptions: {
      input: {
        main: path.resolve(__dirname, 'index.html'),
        menu: path.resolve(__dirname, 'menu.html'),
        wardrobe: path.resolve(__dirname, 'wardrobe.html'),
        obs: path.resolve(__dirname, 'obs.html'),
        skillHost: path.resolve(__dirname, 'skill-host.html'),
        aquarium: path.resolve(__dirname, 'aquarium.html'),
        pianoMenu: path.resolve(__dirname, 'piano-menu.html'),
        visitGuest: path.resolve(__dirname, 'visit-guest.html'),
      },
    },
  },
  server: {
    port: 1420,
    strictPort: true,
    watch: {
      ignored: [
        '**/src-tauri/**',
        '**/.worktrees/**',
        '**/dist/**',
        '**/dist-web/**',
        '**/android/**',
        '**/website/**',
        '**/docs/**',
      ],
    },
  },
});
