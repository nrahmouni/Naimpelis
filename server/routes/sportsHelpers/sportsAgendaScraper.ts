import crypto from 'crypto';
import { CHROME_UA, type TrackRecord } from '../../extractors/httpHelpers.ts';

export function detectSportKind(text: string): 'soccer' | 'motor' | 'basketball' | 'tennis' | 'other' {
  const lower = text.toLowerCase();
  if (/baloncesto|basket|nba|eurocup|euroliga|acb|ncaa/.test(lower)) return 'basketball';
  if (/tenis|tennis|atp|wta|roland|wimbledon/.test(lower)) return 'tennis';
  if (/f1|formula|fórmula|motogp|motor|nascar|rally|indy/.test(lower)) return 'motor';
  if (/\b(nhl|hockey|ice\s*hockey|nfl|american\s*football|mlb|baseball|beisbol|béisbol|ufc|mma|boxing|boxeo|rugby|cricket|golf|padel)\b/.test(lower)) {
    return 'other';
  }
  return 'soccer';
}

let cachedLiveAgendaFeeds: {
  rojaMatches: any[];
  streamXhdFootball: any[];
  ts: number;
} | null = null;
let inFlightLiveAgendaPromise: Promise<{
  rojaMatches: any[];
  streamXhdFootball: any[];
}> | null = null;
let rojaAgendaCooldownUntil = 0;

export async function fetchLiveSportsAgendaFeeds(): Promise<{
  rojaMatches: any[];
  streamXhdFootball: any[];
}> {
  if (cachedLiveAgendaFeeds && Date.now() - cachedLiveAgendaFeeds.ts < 90 * 1000) {
    return cachedLiveAgendaFeeds;
  }
  if (inFlightLiveAgendaPromise) {
    return inFlightLiveAgendaPromise;
  }

  inFlightLiveAgendaPromise = (async () => {
    const liveGrouped = new Map<string, any>();
    const streamXhdFootball: any[] = [];

    await Promise.all([
      (async () => {
        for (const domain of ['https://streamxhd.sbs', 'https://streamxhd.st']) {
          try {
            const evRes = await fetch(`${domain}/eventos.json`, {
              headers: { 'User-Agent': CHROME_UA },
              signal: AbortSignal.timeout(4500),
            });
            if (!evRes.ok) continue;
            const evJson: any = await evRes.json();
            for (const sp of evJson?.sports || []) {
              const sportId = String(sp?.id || '').toLowerCase();
              const sportName = String(sp?.name || '');
              const baseSport: 'soccer' | 'motor' | 'basketball' | 'tennis' | 'other' =
                sportId === 'football' || sportId === 'soccer'
                  ? 'soccer'
                  : sportId === 'basketball'
                  ? 'basketball'
                  : sportId === 'tennis'
                  ? 'tennis'
                  : sportId === 'motorsport' || sportId === 'f1'
                  ? 'motor'
                  : sportId === 'hockey' || sportId === 'ice_hockey' || sportId === 'nhl' || sportId === 'nfl' || sportId === 'mlb' || sportId === 'baseball' || sportId === 'american_football'
                  ? 'other'
                  : detectSportKind(sportName);

              for (const lg of sp?.leagues || []) {
                const leagueName = String(lg?.name || 'En Directo').trim();
                const detectedLeagueSport = detectSportKind(`${sportName} ${leagueName}`);
                const mappedSport: 'soccer' | 'motor' | 'basketball' | 'tennis' | 'other' =
                  detectedLeagueSport !== 'soccer' ? detectedLeagueSport : baseSport;
                for (const ev of lg?.events || []) {
                  const servers: any[] = Array.isArray(ev?.servers) ? ev.servers : [];
                  const validTracks: TrackRecord[] = [];
                  for (const srv of servers) {
                    const srvUrl = String(srv?.url || '').trim();
                    if (!srvUrl.startsWith('http')) continue;
                    if (/streamxhd\.click/i.test(srvUrl)) continue;
                    if (validTracks.some((t) => t.sourceUrl === srvUrl)) continue;
                    validTracks.push({
                      id: `sxhd-${validTracks.length + 1}`,
                      label: String(srv?.name || `Señal ${validTracks.length + 1}`).trim(),
                      lang: 'LIVE',
                      quality: '1080p',
                      sourceUrl: srvUrl,
                      resolverType: 'sports_channel',
                    });
                  }
                  if (validTracks.length === 0) continue;

                  const homeTeam = String(ev?.homeTeam || '').trim();
                  const awayTeam = String(ev?.awayTeam || '').trim();
                  const matchTitle =
                    homeTeam && awayTeam
                      ? `${homeTeam} vs ${awayTeam}`
                      : String(ev?.title || 'Evento en Vivo').trim();
                  const rawTime = String(ev?.time || '').trim();
                  const parsedKickoffMs = rawTime ? Date.parse(rawTime) : NaN;
                  const hasValidKickoffMs = Number.isFinite(parsedKickoffMs) && parsedKickoffMs > 0;
                  const kickoffMs = hasValidKickoffMs ? parsedKickoffMs : undefined;
                  const kickoffIso = hasValidKickoffMs ? new Date(parsedKickoffMs).toISOString() : undefined;
                  const timeMatch = rawTime.match(/T(\d{2}:\d{2})/) || rawTime.match(/(\d{1,2}:\d{2})/);
                  const timeStr = timeMatch ? timeMatch[1] : 'EN VIVO';

                  const nowMs = Date.now();
                  const isWindowLive =
                    !hasValidKickoffMs ||
                    (nowMs >= parsedKickoffMs - 15 * 60 * 1000 &&
                      nowMs <= parsedKickoffMs + 130 * 60 * 1000);

                  const key = `sxhd-${leagueName}-${timeStr}-${matchTitle}`;
                  liveGrouped.set(key, {
                    id: `live-${crypto.createHash('sha1').update(key).digest('base64url').slice(0, 16)}`,
                    title: matchTitle,
                    homeTeam,
                    awayTeam,
                    competition: leagueName,
                    sport: mappedSport,
                    time: timeStr,
                    kickoffMs,
                    kickoffIso,
                    isLive: isWindowLive,
                    is247Channel: false,
                    channels: validTracks,
                  });

                  if (mappedSport === 'soccer' && homeTeam && awayTeam) {
                    streamXhdFootball.push({
                      homeTeam,
                      awayTeam,
                      homeLogo: String(ev?.homeLogo || '').trim() || undefined,
                      awayLogo: String(ev?.awayLogo || '').trim() || undefined,
                      leagueName,
                      code: String(ev?.code || '').trim(),
                      rawTime,
                      timeStr,
                      kickoffMs,
                      kickoffIso,
                      channels: validTracks,
                    });
                  }
                }
              }
            }
            break;
          } catch {
            // try backup domain
          }
        }
      })(),

      (async () => {
        if (Date.now() < rojaAgendaCooldownUntil) return;

        let agendaHtml = '';
        for (const mirrorUrl of [
          'https://www.rojadirectv.live/',
          'https://rojadirectv.live/',
        ]) {
          try {
            const resp = await fetch(mirrorUrl, {
              headers: { 'User-Agent': CHROME_UA },
              signal: AbortSignal.timeout(5500),
            });
            if (resp.ok) {
              const html = await resp.text();
              if (html && html.includes('btn-canal')) {
                agendaHtml = html;
                break;
              }
            }
          } catch {
            // mirror timed out
          }
        }

        if (!agendaHtml) {
          rojaAgendaCooldownUntil = Date.now() + 5 * 60 * 1000;
          return;
        }

        const rowRegex =
          /<tr>\s*<td><span class="t">([^<]+)<\/span><\/td>[\s\S]*?<td align="left">([\s\S]*?)<\/td>\s*<\/tr>/gi;

        for (const rowMatch of agendaHtml.matchAll(rowRegex)) {
          const timeStr = rowMatch[1].trim();
          const cellHtml = rowMatch[2];

          const titleMatch = cellHtml.match(/<b>([^<]+)<\/b>/i);
          const compPrefix = cellHtml
            .split('<a')[0]
            .replace(/<[^>]+>/g, '')
            .replace(/:\s*$/, '')
            .trim();
          const b64Links = [
            ...cellHtml.matchAll(/\?r=([A-Za-z0-9+/=]+)"[^>]*class="btn-canal"[^>]*>([^<]+)</gi),
          ];

          if (!titleMatch || b64Links.length === 0) continue;
          const matchTitle = titleMatch[1].trim();
          const key = `${timeStr}-${matchTitle}`;

          let kickoffMs = 0;
          let isLiveComputed = true;
          const timeParts = timeStr.match(/^(\d{1,2}):(\d{2})$/);
          if (timeParts) {
            const now = new Date();
            const d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), Number(timeParts[1]), Number(timeParts[2]), 0);
            kickoffMs = d.getTime();
            const nowMs = Date.now();
            isLiveComputed = nowMs >= (kickoffMs - 15 * 60_000) && nowMs <= (kickoffMs + 135 * 60_000);
          }

          if (!liveGrouped.has(key)) {
            liveGrouped.set(key, {
              id: `live-${crypto.createHash('sha1').update(key).digest('base64url').slice(0, 16)}`,
              title: matchTitle,
              competition: compPrefix || 'Agenda en Directo',
              sport: detectSportKind(`${compPrefix} ${matchTitle}`),
              time: timeStr,
              kickoffMs,
              isLive: isLiveComputed,
              is247Channel: false,
              channels: [],
            });
          }

          const entry = liveGrouped.get(key);
          for (const link of b64Links) {
            try {
              const decodedChannelUrl = Buffer.from(link[1], 'base64').toString('utf8').trim();
              if (!decodedChannelUrl.startsWith('http')) continue;
              if (entry.channels.some((c: any) => c.sourceUrl === decodedChannelUrl)) continue;
              entry.channels.push({
                id: `live-ch-${entry.channels.length + 1}`,
                label: link[2].trim() || `Señal ${entry.channels.length + 1}`,
                lang: 'LIVE',
                quality: 'HD',
                sourceUrl: decodedChannelUrl,
                resolverType: 'sports_channel',
              });
            } catch {
              // skip malformed base64
            }
          }
        }
      })(),
    ]);

    const rojaMatches = Array.from(liveGrouped.values()).filter(
      (ev) => Array.isArray(ev.channels) && ev.channels.length > 0
    );
    cachedLiveAgendaFeeds = {
      rojaMatches:
        rojaMatches.length > 0
          ? rojaMatches
          : cachedLiveAgendaFeeds?.rojaMatches || [],
      streamXhdFootball:
        streamXhdFootball.length > 0
          ? streamXhdFootball
          : cachedLiveAgendaFeeds?.streamXhdFootball || [],
      ts: Date.now(),
    };
    return cachedLiveAgendaFeeds;
  })().finally(() => {
    inFlightLiveAgendaPromise = null;
  });

  return inFlightLiveAgendaPromise;
}
