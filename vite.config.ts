import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  let appletConfig: Record<string, unknown> = {};
  try {
    const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      appletConfig = JSON.parse(fs.readFileSync(cfgPath, 'utf-8'));
    }
  } catch {}

  return {
    plugins: [react(), tailwindcss()],
    define: {
      __FIREBASE_APPLET_CONFIG__: JSON.stringify(appletConfig),
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    build: {
      target: 'es2020',
      cssMinify: true,
      minify: 'esbuild' as const,
      rollupOptions: {
        input: {
          main: path.resolve(__dirname, 'index.html'),
          beta: path.resolve(__dirname, 'beta.html'),
        },
        output: {
          manualChunks(id) {
            if (!id.includes('node_modules')) return undefined;
            if (id.includes('/react/') || id.includes('/react-dom/') || id.includes('/scheduler/')) {
              return 'vendor';
            }
            if (id.includes('/@firebase/firestore/') || id.includes('/firebase/firestore/')) {
              return 'firebase-firestore';
            }
            if (id.includes('/firebase/') || id.includes('/@firebase/')) {
              return 'firebase-core';
            }
            if (id.includes('/lucide-react/')) {
              return 'icons';
            }
            if (id.includes('/@noble/post-quantum/')) {
              return 'pqc-pq';
            }
            if (id.includes('/@noble/hashes/')) {
              return 'pqc-hash';
            }
            if (id.includes('/qrcode/') || id.includes('/jsqr/')) {
              return 'qr';
            }
            return undefined;
          },
        },
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modifyâfile watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
