import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        selfDestroying: false,
        registerType: 'autoUpdate',
        includeAssets: [
          'favicon.ico',
          'favicon-16x16.png',
          'favicon-32x32.png',
          'icon.svg',
          'apple-touch-icon.png',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
          'logo-mark.png',
          'logo-mark-light.png',
          'logo-monochrome.png',
          'music-icon.svg',
          'music-apple-touch-icon.png',
          'music-pwa-192x192.png',
          'music-pwa-512x512.png',
          'music-pwa-maskable-512x512.png',
          'music-manifest.webmanifest',
        ],
        manifest: {
          id: '/',
          name: 'RiffanTV — Cine, Directos y Sala Privada',
          short_name: 'RiffanTV',
          description:
            'RiffanTV (RTV): tu plataforma multiplataforma en directo para ver películas, series, anime, fútbol y TV con amigos en tiempo real.',
          theme_color: '#000000',
          background_color: '#000000',
          display: 'standalone',
          orientation: 'any',
          start_url: '/',
          scope: '/',
          categories: ['entertainment', 'music', 'video', 'social'],
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
          shortcuts: [
            {
              name: 'Riffan Music',
              short_name: 'Music',
              description: 'Riffan Music Hi-Fi, letras en vivo y radios 24/7',
              url: '/musica',
              icons: [{ src: '/music-pwa-192x192.png', sizes: '192x192' }],
            },
            {
              name: 'Music Radios 24/7',
              short_name: 'Radios',
              description: 'Emisoras de radio 24/7 en directo',
              url: '/musica?view=radios',
              icons: [{ src: '/music-pwa-192x192.png', sizes: '192x192' }],
            },
            {
              name: 'Fútbol en Directo',
              short_name: 'Fútbol',
              description: 'Partidos en directo, horarios y señales',
              url: '/?tab=futbol',
              icons: [{ src: '/pwa-192x192.png', sizes: '192x192' }],
            },
            {
              name: 'RiffanTV Directos',
              short_name: 'TV',
              description: 'Emisión y canales de TV en modo 10-foot',
              url: '/tv',
              icons: [{ src: '/pwa-192x192.png', sizes: '192x192' }],
            },
          ],
        },
        workbox: {
          cacheId: 'riffantv-studio-v2',
          skipWaiting: true,
          clientsClaim: true,
          cleanupOutdatedCaches: true,
          maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
          globIgnores: ['**/tv-receiver.html', '**/tv/**', '**/*.apk', '**/assets/aistudio/**'],
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [
            /^\/api\//,
            /^\/ws/,
            /^\/tv(\/|$)/,
            /^\/vendor\//,
            /^\/assets\//,
            /^\/src\//,
            /^\/\.well-known\//,
            /^\/music-manifest\.webmanifest$/i,
            /\.(?:js|mjs|cjs|css|ts|tsx|map|wasm|apk)(\?|$)/i,
          ],
          runtimeCaching: [
            {
              urlPattern: /^\/api\/kids\/catalog(\?.*)?$/i,
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'kids-catalog-cache',
                expiration: {
                  maxEntries: 30,
                  maxAgeSeconds: 60 * 60 * 24 * 7,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^\/api\/(?:sports|catalog)\/football-board(\?.*)?$/i,
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'football-board-swr-cache',
                expiration: {
                  maxEntries: 24,
                  maxAgeSeconds: 60 * 10,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^\/api\/catalog\/(?:tdt|movies|series|anime|catala|providers\/featured)(\?.*)?$/i,
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'riffan-catalog-swr-cache',
                expiration: {
                  maxEntries: 40,
                  maxAgeSeconds: 60 * 15,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/image\.tmdb\.org\/t\/p\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'tmdb-images-cache',
                expiration: {
                  maxEntries: 250,
                  maxAgeSeconds: 60 * 60 * 24 * 14,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/images\.fotmob\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'fotmob-assets-cache',
                expiration: {
                  maxEntries: 200,
                  maxAgeSeconds: 60 * 60 * 24 * 7,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^\/(?:assets\/games|draco|vendor)\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'riffan-game-engines-cache',
                expiration: {
                  maxEntries: 120,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: false,
          type: 'module',
        },
      }),
    ],
    build: {
      target: ['es2018', 'chrome69'],
      minify: 'esbuild',
      cssCodeSplit: true,
      cssMinify: true,
      sourcemap: false,
      reportCompressedSize: false,
      assetsInlineLimit: 4096,
      chunkSizeWarningLimit: 900,
      rollupOptions: {
        treeshake: true,
        output: {
          manualChunks(id) {
            if (id.includes('node_modules/react/') || id.includes('node_modules/react-dom/')) {
              return 'vendor-react';
            }
            if (id.includes('node_modules/hls.js/')) {
              return 'vendor-media';
            }
            if (id.includes('node_modules/lucide-react/')) {
              return 'vendor-icons';
            }
          },
        },
      },
    },
    optimizeDeps: {
      include: [
        'react',
        'react-dom',
        'react-dom/client',
        'react/jsx-runtime',
        'react/jsx-dev-runtime',
        'hls.js',
        'lucide-react',
      ],
    },
    resolve: {
      dedupe: ['react', 'react-dom', 'react/jsx-runtime', 'react/jsx-dev-runtime'],
      alias: {
        '@': import.meta.dirname,
      },
    },
    server: {
      host: '0.0.0.0',
      port: 3000,
      allowedHosts: true,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
