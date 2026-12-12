import type { ImportedTrackInput, MusicTrack } from '../types/music';

export interface ParsedMusicImportResult {
  format: 'csv' | 'json' | 'm3u' | 'text';
  playlistTitle: string;
  tracks: ImportedTrackInput[];
  topArtists: string[];
  topGenres: string[];
}

function escapeCsvCell(val: string): string {
  const s = String(val ?? '');
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function buildExportifyCsvFromTracks(tracks: MusicTrack[]): string {
  const header = [
    'Track URI',
    'Track Name',
    'Artist Name(s)',
    'Album Name',
    'Duration (ms)',
    'ISRC',
  ].join(',');
  const rows = tracks.map((t) =>
    [
      escapeCsvCell(t.spotifyId ? `spotify:track:${t.spotifyId}` : t.id),
      escapeCsvCell(t.title),
      escapeCsvCell(t.artist?.name || ''),
      escapeCsvCell(t.album?.title || ''),
      String(Math.max(0, Math.round((t.durationSec || 0) * 1000))),
      escapeCsvCell(t.isrc || ''),
    ].join(',')
  );
  return [header, ...rows].join('\n');
}

export function buildM3u8FromTracks(tracks: MusicTrack[], playlistName = 'Riffan Music'): string {
  const lines = ['#EXTM3U', `#PLAYLIST:${playlistName}`];
  for (const t of tracks) {
    const dur = Math.max(-1, Math.round(t.durationSec || 0));
    lines.push(`#EXTINF:${dur},${t.artist?.name || 'Artist'} - ${t.title}`);
    lines.push(t.streamUrl || t.previewUrl || `riffan://track/${encodeURIComponent(t.id)}`);
  }
  return lines.join('\n');
}

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

export function parseMusicImportText(
  rawText: string,
  fallbackTitle = 'Playlist importada'
): ParsedMusicImportResult {
  const trimmed = String(rawText || '').trim();
  const empty: ParsedMusicImportResult = {
    format: 'text',
    playlistTitle: fallbackTitle,
    tracks: [],
    topArtists: [],
    topGenres: [],
  };
  if (!trimmed) return empty;

  const tracks: ImportedTrackInput[] = [];
  const genreCounts = new Map<string, number>();
  let format: ParsedMusicImportResult['format'] = 'text';
  let playlistTitle = fallbackTitle;

  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      format = 'json';
      const arr = Array.isArray(parsed)
        ? parsed
        : Array.isArray((parsed as { tracks?: unknown[] }).tracks)
        ? (parsed as { tracks: unknown[] }).tracks
        : [];
      if (!Array.isArray(parsed) && typeof (parsed as { name?: string }).name === 'string') {
        playlistTitle = (parsed as { name: string }).name;
      }
      for (const entry of arr) {
        if (!entry || typeof entry !== 'object') continue;
        const e = entry as Record<string, unknown>;
        const title = String(e.title || e.trackName || e.name || '').trim();
        const artist = String(e.artist || e.artistName || e.artists || '').trim();
        if (!title) continue;
        tracks.push({
          title,
          artist: artist || 'Artista',
          album: typeof e.album === 'string' ? e.album : undefined,
          durationSec: typeof e.durationSec === 'number' ? e.durationSec : undefined,
          isrc: typeof e.isrc === 'string' ? e.isrc : undefined,
          spotifyId: typeof e.spotifyId === 'string' ? e.spotifyId : undefined,
        });
      }
    } catch {
      // fall through to line parsing
    }
  } else if (/^#EXTM3U/i.test(trimmed)) {
    format = 'm3u';
    for (const line of trimmed.split(/\r?\n/)) {
      const m = line.match(/^#EXTINF:(-?\d+),(.+)$/i);
      if (!m) continue;
      const label = m[2].trim();
      const parts = label.split(/\s+-\s+/);
      const artist = parts.length > 1 ? parts[0].trim() : 'Artista';
      const title = parts.length > 1 ? parts.slice(1).join(' - ').trim() : label;
      if (title) {
        tracks.push({
          title,
          artist,
          durationSec: Math.max(0, Number(m[1]) || 0),
        });
      }
    }
  } else {
    const lines = trimmed.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length >= 2 && lines[0].includes(',') && /track|title|song|artist/i.test(lines[0])) {
      format = 'csv';
      const headers = splitCsvLine(lines[0]).map((h) => h.toLowerCase());
      const titleIdx = headers.findIndex((h) => /track name|title|song|nombre/.test(h));
      const artistIdx = headers.findIndex((h) => /artist|artista/.test(h));
      const albumIdx = headers.findIndex((h) => /album|álbum/.test(h));
      const durIdx = headers.findIndex((h) => /duration/.test(h));
      const genreIdx = headers.findIndex((h) => /genre|género/.test(h));
      const uriIdx = headers.findIndex((h) => /track uri|spotify/.test(h));
      const isrcIdx = headers.findIndex((h) => /isrc/.test(h));

      for (let i = 1; i < lines.length; i += 1) {
        const cols = splitCsvLine(lines[i]);
        const title = (titleIdx >= 0 ? cols[titleIdx] : cols[0] || '').trim();
        const artist = (artistIdx >= 0 ? cols[artistIdx] : cols[1] || 'Artista').trim();
        if (!title) continue;
        const durMs = durIdx >= 0 ? Number(cols[durIdx]) : 0;
        const genres =
          genreIdx >= 0 && cols[genreIdx]
            ? cols[genreIdx]
                .split(/[,;|]/)
                .map((g) => g.trim())
                .filter(Boolean)
            : [];
        for (const g of genres) {
          genreCounts.set(g, (genreCounts.get(g) || 0) + 1);
        }
        const rawUri = uriIdx >= 0 ? cols[uriIdx] || '' : '';
        const spMatch = rawUri.match(/spotify:track:([A-Za-z0-9]+)/);
        tracks.push({
          title,
          artist: artist || 'Artista',
          album: albumIdx >= 0 ? cols[albumIdx] || undefined : undefined,
          durationSec: durMs > 1000 ? Math.round(durMs / 1000) : durMs || undefined,
          spotifyId: spMatch ? spMatch[1] : undefined,
          isrc: isrcIdx >= 0 ? cols[isrcIdx] || undefined : undefined,
          genres: genres.length > 0 ? genres : undefined,
        });
      }
    } else {
      for (const line of lines) {
        const clean = line.replace(/^\d+[.)]\s*/, '').trim();
        if (!clean) continue;
        const parts = clean.split(/\s+[-–—]\s+/);
        if (parts.length >= 2) {
          tracks.push({ artist: parts[0].trim(), title: parts.slice(1).join(' - ').trim() });
        } else {
          tracks.push({ artist: 'Artista', title: clean });
        }
      }
    }
  }

  const artistCounts = new Map<string, number>();
  for (const t of tracks) {
    if (t.artist && t.artist !== 'Artista') {
      artistCounts.set(t.artist, (artistCounts.get(t.artist) || 0) + 1);
    }
  }

  const topArtists = [...artistCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 15)
    .map(([name]) => name);

  const topGenres = [...genreCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
    .map(([name]) => name);

  return { format, playlistTitle, tracks, topArtists, topGenres };
}
