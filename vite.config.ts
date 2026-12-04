import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 3000,
    host: '0.0.0.0',
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      output: {
        manualChunks(id: string) {
          if (id.includes('/components/studio/')) return 'feature-studio';
          if (!id.includes('node_modules')) return undefined;
          if (id.includes('/three/') || id.includes('/@react-three/')) return 'vendor-3d';
          if (id.includes('/pixi.js/') || id.includes('/@pixi/')) return 'vendor-pixi';
          if (id.includes('/monaco-editor/') || id.includes('/@monaco-editor/')) return 'vendor-monaco';
          if (id.includes('/hls.js/')) return 'vendor-hls';
          if (id.includes('/firebase/') || id.includes('/@firebase/')) return 'vendor-firebase';
          if (id.includes('/motion/') || id.includes('/framer-motion/') || id.includes('/gsap/')) {
            return 'vendor-motion';
          }
          if (id.includes('/lucide-react/')) return 'vendor-icons';
          if (
            id.includes('/react/') ||
            id.includes('/react-dom/') ||
            id.includes('/scheduler/') ||
            id.includes('/zustand/') ||
            id.includes('/@tanstack/')
          ) {
            return 'vendor-react';
          }
          return undefined;
        },
      },
    },
  },
});
