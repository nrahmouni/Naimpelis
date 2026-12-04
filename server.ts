import express from 'express';
import { createServer } from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import compression from 'compression';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const httpServer = createServer(app);
const PORT = Number(process.env.PORT) || 3000;

app.use(compression());
app.use(express.json());

// API health endpoint
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, uptime: Math.round(process.uptime()) });
});

// IPTV & Catalog mock endpoints
app.get('/api/catalog/tdt', (_req, res) => {
  res.json({
    success: true,
    channels: [
      { id: 'dazn-laliga', name: 'DAZN LaLiga', category: 'dazn', quality: '1080p HD', channels: [{ id: 'tr1', label: 'Principal', sourceUrl: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8', resolverType: 'tdt_hls' }] },
      { id: 'tdt-antena3', name: 'Antena 3', category: 'generalistas', quality: '1080p HD', channels: [{ id: 'tr2', label: 'Principal', sourceUrl: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8', resolverType: 'tdt_hls' }] }
    ]
  });
});

// Mount SPA static files or Vite dev middleware
if (process.env.NODE_ENV === 'production') {
  const distPath = path.resolve(__dirname, 'dist');
  app.use(express.static(distPath));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(distPath, 'index.html'));
  });
} else {
  // In development, mount Vite middleware if available or serve dist
  const distPath = path.resolve(__dirname, 'dist');
  app.use(express.static(distPath));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(distPath, 'index.html'));
  });
}

httpServer.listen(PORT, '0.0.0.0', () => {
  console.log(`Riffan TV Server running on port ${PORT}`);
});
