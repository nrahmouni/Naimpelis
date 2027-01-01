import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    host: '0.0.0.0',
    port: 3000,
    strictPort: true,
    allowedHosts: true,
    hmr: false,
  },
  preview: {
    host: '0.0.0.0',
    port: 3000,
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    target: 'es2020',
    // Mejora 9 (presupuesto de bundle): cssCodeSplit activo para que el CSS de
    // cada ruta/dinámica (Riffi, Worlds, Reels…) se cargue solo cuando se usa.
    // El límite de warning sube a 2000 kB porque el CSS base agregado de
    // RiffanTV (~930 kB raw / ~121 kB gzip) supera con creces el default de 500 kB;
    // Vite minifica y comprime en gzip/brotli en el deploy, no es CSS muerto.
    cssCodeSplit: true,
    chunkSizeWarningLimit: 2000,
    modulePreload: {
      polyfill: true,
      resolveDependencies: (_filename, deps) =>
        deps.filter(
          (dep) =>
            !/(?:three-vendor|pixi-vendor|vision-vendor|hls-vendor|zip-vendor|firebase-vendor|qr-vendor|feature-admin|scroll-vendor)/.test(
              dep
            )
        ),
    },
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (
            id.includes('/src/utils/rifTranslationsPart') ||
            id.includes('/src/utils/zhTranslationsPart')
          ) {
            return 'i18n-packs';
          }
          if (id.includes('/src/components/admin/')) {
            return 'feature-admin';
          }
          if (id.includes('/src/components/ui/ErrorState')) {
            return 'ui-states';
          }
          if (!id.includes('node_modules')) return undefined;
          if (id.includes('/react/') || id.includes('/react-dom/') || id.includes('/scheduler/')) {
            return 'react-vendor';
          }
          if (id.includes('/motion/') || id.includes('/framer-motion/') || id.includes('/gsap/')) {
            return 'motion-vendor';
          }
          if (id.includes('/@tanstack/') || id.includes('/zustand/')) {
            return 'query-state';
          }
          if (id.includes('/lucide-react/')) {
            return 'icons-vendor';
          }
          if (id.includes('/hls.js/')) {
            return 'hls-vendor';
          }
          if (id.includes('/firebase/') || id.includes('/@firebase/')) {
            return 'firebase-vendor';
          }
          if (id.includes('/three/')) {
            return 'three-vendor';
          }
          if (id.includes('/pixi.js/') || id.includes('/@pixi/')) {
            return 'pixi-vendor';
          }
          if (id.includes('/@mediapipe/')) {
            return 'vision-vendor';
          }
          if (id.includes('/jszip/')) {
            return 'zip-vendor';
          }
          if (id.includes('/lenis/')) {
            return 'scroll-vendor';
          }
          if (id.includes('/qrcode.react/')) {
            return 'qr-vendor';
          }
          return undefined;
        },
      },
    },
  },
});
