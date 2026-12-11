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
    chunkSizeWarningLimit: 1800,
    rollupOptions: {
      output: {
        manualChunks(id) {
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
          if (id.includes('/three/') || id.includes('/pixi.js/')) {
            return 'graphics-vendor';
          }
          return undefined;
        },
      },
    },
  },
});
