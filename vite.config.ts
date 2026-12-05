import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [
    react({
      babel: {
        plugins: [['babel-plugin-react-compiler', { target: '19' }]],
      },
    }),
    tailwindcss(),
  ],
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
          if (id.includes('/features/react-lab/')) return 'feature-react-lab';
          if (id.includes('/components/games/') || id.includes('PokerTableStage') || id.includes('BlackjackStage') || id.includes('Pool8BallStage') || id.includes('HeadSoccerStage') || id.includes('PinturilloStage') || id.includes('PartyGamesStage') || id.includes('FutbolChapasStage') || id.includes('RoomBoardGamePanel')) {
            return 'feature-games';
          }
          if (id.includes('/components/music/')) return 'feature-music';
          if (id.includes('/components/cast/') || id.includes('/components/admin/') || id.includes('/components/elecciones/')) {
            return 'feature-secondary';
          }
          if (!id.includes('node_modules')) return undefined;
          if (id.includes('/three/') || id.includes('/@react-three/')) return 'vendor-3d';
          if (id.includes('/pixi.js/') || id.includes('/@pixi/')) return 'vendor-pixi';
          if (id.includes('/monaco-editor/') || id.includes('/@monaco-editor/')) return 'vendor-monaco';
          if (id.includes('/hls.js/') || id.includes('/shaka-player/') || id.includes('/mpegts.js/')) return 'vendor-hls';
          if (id.includes('/firebase/') || id.includes('/@firebase/')) return 'vendor-firebase';
          if (
            id.includes('/@base-ui/') ||
            id.includes('/@number-flow/') ||
            id.includes('/vaul/') ||
            id.includes('/sileo/') ||
            id.includes('/embla-carousel') ||
            id.includes('/nuqs/')
          ) {
            return 'vendor-2026-ui';
          }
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
          return 'vendor-misc';
        },
      },
    },
  },
});
