import type express from 'express';
import { SPANISH_TDT_CHANNELS } from '../data/catalogDataBundle.ts';

interface ElectionTvDeskChannel {
  channelId: string;
  name: string;
  network: string;
  role: string;
  hasLiveFeed: boolean;
}

const ELECTION_DESK_SPEC: Array<{
  channelId: string;
  fallbackName: string;
  network: string;
  role: string;
}> = [
  { channelId: 'tdt-lasexta', fallbackName: 'laSexta HD', network: 'Atresmedia', role: 'Especial Al Rojo Vivo · Pactómetro 29N' },
  { channelId: 'tdt-la1', fallbackName: 'La 1 UHD', network: 'RTVE', role: 'Especial Informativo & Sondeo RTVE' },
  { channelId: 'tdt-antena3', fallbackName: 'Antena 3 HD', network: 'Atresmedia', role: 'Avance Informativo y Análisis' },
  { channelId: 'tdt-24h', fallbackName: 'Canal 24 Horas', network: 'RTVE', role: 'Escrutinio minuto a minuto 24h' },
  { channelId: 'tdt-3cat', fallbackName: 'TV3 / 324', network: '3Cat', role: 'Cobertura Catalunya y escaños' },
];

export function registerEleccionesRoutes(app: express.Express): void {
  app.get('/api/elecciones/summary', (_req, res) => {
    const channelById = new Map(SPANISH_TDT_CHANNELS.map((ch) => [ch.id, ch]));
    const tvDesk: ElectionTvDeskChannel[] = ELECTION_DESK_SPEC.map((spec) => {
      const found = channelById.get(spec.channelId);
      return {
        channelId: spec.channelId,
        name: found?.name || spec.fallbackName,
        network: spec.network,
        role: spec.role,
        hasLiveFeed: Boolean(found && found.channels && found.channels.length > 0),
      };
    });

    res.json({
      success: true,
      event: 'Especial 29N · Escrutinio y Pactómetro',
      totalSeats: 350,
      majoritySeats: 176,
      updatedAt: new Date().toISOString(),
      tvDesk,
    });
  });
}
