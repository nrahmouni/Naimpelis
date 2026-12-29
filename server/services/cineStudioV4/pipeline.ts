import { createHash, randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { mkdir, utimes, readFile, rename, writeFile, stat, rm } from 'node:fs/promises';
import { z } from 'zod';
import { prepareSource } from './source.ts';
import { analyze } from './memory.ts';
import { director, chronicle, chooseClips, score, type Ask } from './director.ts';
import { regions, dialogue, overlaps, recap } from './timeline.ts';
import { render } from './render.ts';
import { fetchPlotContext, resolveMusicAssetPath, resolveMusicMood } from './research.ts';
import type { Input, SourceManifest, Segment, QualityReport, PlotContext } from './types.ts';
import { remapSrtToLocalTimeline } from './selectiveFetch.ts';
import { convertSubtitleToSrt } from '../../../shared/studioChatPrompt.ts';
import { extractVisualQaFrames, localVisualQa } from './coverSelect.ts';
import { reviewClipWithNvidiaVision } from './nvidiaVision.ts';
import type { Job, Item } from './job.ts';
import { buildCineStudioV4Script } from './scriptV4.ts';
import type { Fact } from './director.ts';

export function safeMessage(e: unknown) {
  const msg = e instanceof Error ? e.message : '';
  return /https?:|Bearer|token=|tl-|\/[a-z]+\/|\n/i.test(msg) || !msg
    ? 'No se pudo completar la etapa. Revisa los datos de entrada.'
    : msg.slice(0, 200);
}

async function cached<T>(path: string, run: () => Promise<T>) {
  try {
    return JSON.parse(await readFile(path, 'utf8')) as T;
  } catch {
    /* Cache miss or corrupted file. */
  }
  const value = await run();
  await writeFile(path + '.tmp', JSON.stringify(value), { mode: 0o600 });
  await rename(path + '.tmp', path);
  return value;
}

function buildScriptMarkdown(job: Job, plotContext?: PlotContext): string {
  const lines: string[] = [`# ${job.title}`, ''];
  if (plotContext?.genres.length) {
    lines.push(`**Géneros:** ${plotContext.genres.join(', ')}`);
  }
  if (job.llmProvider) {
    lines.push(`**Motor IA:** ${job.llmProvider.toUpperCase()}`);
  }
  lines.push('');
  for (const item of job.items) {
    lines.push(`## ${item.id.toUpperCase()} · ${item.title}`);
    if (item.hook) lines.push(`- **Gancho:** ${item.hook}`);
    if (item.framing) lines.push(`- **Encuadre:** ${item.framing}`);
    if (item.musicMood) lines.push(`- **Música:** ${item.musicMood}`);
    if (item.report?.ok) {
      lines.push(
        `- **Duración verificada:** ${(item.report.durationMs / 1000).toFixed(2)}s · LUFS: ${item.report.lufs?.toFixed(1) ?? 'N/A'} · Drift: ${item.report.avDriftMs ?? 0}ms`,
      );
    }
    if (item.story?.beats.length) {
      lines.push('', '### Guion narrado');
      for (const [idx, beat] of item.story.beats.entries()) {
        lines.push(`${idx + 1}. [${beat.ids.join(', ')}] ${beat.narration}`);
      }
    } else if (item.summary) {
      lines.push('', '### Diálogo / Resumen', item.summary);
    }
    if (item.copy) {
      lines.push('', '### Copy', item.copy);
    }
    lines.push('');
  }
  return lines.join('\n').trim() + '\n';
}

function buildMatchesManifest(job: Job, source: SourceManifest) {
  return {
    version: 'v4.1',
    projectId: job.id,
    title: job.title,
    source: {
      provider: source.provider,
      language: source.language,
      durationMs: source.durationMs,
      fingerprint: source.fingerprint,
    },
    llmProvider: job.llmProvider,
    generatedAt: new Date().toISOString(),
    items: job.items.map((item) => {
      const report = item.report;
      const durationMs = typeof report?.durationMs === 'number' ? report.durationMs : undefined;
      return {
        id: item.id,
        title: item.title,
        hook: item.hook,
        framing: item.framing,
        musicMood: item.musicMood,
        score: item.score,
        verified: Boolean(item.file && item.report?.ok),
        report: item.report,
        shots: item.shots ?? [],
        beats: item.story?.beats ?? [],
        ...(durationMs !== undefined
          ? { audioMs: durationMs, timingHealthy: Boolean(report?.ok) }
          : {}),
      };
    }),
  };
}

async function persistAuditArtifacts(
  job: Job,
  source: SourceManifest,
  folder: string,
  plotContext: PlotContext | undefined,
  input: Input,
  facts: Fact[],
  scenes: { id: string; startMs: number; endMs: number; text: string }[],
) {
  const scriptPath = join(folder, 'script.md');
  const scriptJsonPath = join(folder, 'script.json');
  const matchesPath = join(folder, 'matches.json');
  const script = buildCineStudioV4Script({ job, input, source, facts, scenes, plotContext });
  await writeFile(scriptPath + '.tmp', buildScriptMarkdown(job, plotContext), { mode: 0o600 });
  await rename(scriptPath + '.tmp', scriptPath);
  await writeFile(scriptJsonPath + '.tmp', JSON.stringify(script, null, 2), { mode: 0o600 });
  await rename(scriptJsonPath + '.tmp', scriptJsonPath);
  await writeFile(matchesPath + '.tmp', JSON.stringify({ ...buildMatchesManifest(job, source), schemaVersion: '4.0', script }, null, 2), {
    mode: 0o600,
  });
  await rename(matchesPath + '.tmp', matchesPath);
  job.hasScript = true;
  job.hasMatches = true;
}

async function review(ask: Ask, output: string, report: QualityReport, item: Item, signal: AbortSignal) {
  const frames = await extractVisualQaFrames(output, report.durationMs, signal);
  const nvidia = await reviewClipWithNvidiaVision({ files: frames, title: item.title, signal });
  if (nvidia) {
    if (!nvidia.ok) throw new Error('Revisión visual: ' + nvidia.reason);
    return;
  }
  try {
    const result = await ask(
      z.object({ ok: z.boolean(), reason: z.string().max(250) }),
      'Controla legibilidad, encuadre, ausencia de errores visuales y coherencia de las seis muestras. No exijas texto en todas. Rechaza defectos claros o afirmaciones contradictorias. Responde {"ok":true,"reason":""}.',
      { title: item.title, hook: item.hook, summary: item.summary },
      frames,
    );
    if (!result.ok) throw new Error('Revisión visual: ' + result.reason);
  } catch (error) {
    signal.throwIfAborted();
    const local = await localVisualQa(frames, signal);
    if (!local.ok) throw new Error('Revisión visual: ' + local.reason);
    if (error instanceof Error && /Revisión visual:/.test(error.message) && !/IA no devolvió|Configura/i.test(error.message)) {
      throw error;
    }
  }
}

async function ensureTimedSubtitles(
  input: Input,
  signal: AbortSignal,
  stage: (message: string, progress: number) => void,
): Promise<Input> {
  if (input.timedSubtitlesText?.trim()) return input;
  try {
    const { getLocalOrigin } = await import('../movieRecapService.ts');
    const query = new URLSearchParams({
      title: input.title,
      mediaType: input.mediaType,
    });
    if (input.origTitle) query.set('origTitle', input.origTitle);
    if (input.year) query.set('year', String(input.year));
    if (input.imdbId) query.set('imdbId', input.imdbId);
    if (input.tmdbId) query.set('tmdbId', String(input.tmdbId));
    if (input.season) query.set('season', String(input.season));
    if (input.episode) query.set('episode', String(input.episode));
    const found = await fetch(getLocalOrigin() + '/api/subtitles/search?' + query, { signal });
    const payload = found.ok ? ((await found.json()) as { tracks?: Array<{ url?: string; lang?: string }> }) : { tracks: [] };
    const order = input.preferLang === 'en' ? ['EN', 'ES', 'LAT'] : input.preferLang === 'lat' ? ['LAT', 'ES', 'EN'] : ['ES', 'LAT', 'EN'];
    const tracks = (payload.tracks || [])
      .filter((track) => track.url)
      .sort((a, b) => order.indexOf(String(a.lang || '').toUpperCase()) - order.indexOf(String(b.lang || '').toUpperCase()));
    for (const track of tracks.slice(0, 3)) {
      const sub = await fetch(track.url!.startsWith('http') ? track.url! : getLocalOrigin() + track.url!, { signal });
      if (!sub.ok) continue;
      const srt = convertSubtitleToSrt(await sub.text());
      if (srt.includes('-->')) {
        stage('SRT listo · se descargarán solo las escenas', 2);
        return { ...input, timedSubtitlesText: srt };
      }
    }
  } catch (error) {
    signal.throwIfAborted();
  }
  return input;
}

const dependencies = { prepareSource, analyze, director, render, review, recap, fetchPlotContext };

export async function produce(
  job: Job,
  input: Input,
  folder: string,
  cache: string,
  signal: AbortSignal,
  save: () => void,
  deps: Partial<typeof dependencies> = dependencies,
) {
  const resolvedDeps = { ...dependencies, ...deps };
  const work = join(folder, 'work');
  await mkdir(work, { recursive: true });
  const stage = (message: string, progress: number) => {
    signal.throwIfAborted();
    job.message = message;
    job.progress = progress;
    save();
  };
  stage('Buscando subtítulos para descargar solo las escenas', 2);
  const preparedInput = await ensureTimedSubtitles(input, signal, stage);
  stage('Verificando fuente y pistas de audio', 3);
  const manifest = join(work, 'source.json');
  let source: SourceManifest;
  if (await stat(join(work, 'source.mkv')).catch(() => null)) {
    try {
      source = JSON.parse(await readFile(manifest, 'utf8'));
    } catch {
      source = await resolvedDeps.prepareSource(preparedInput, work, signal, stage, job.owner);
    }
  } else {
    source = await resolvedDeps.prepareSource(preparedInput, work, signal, stage, job.owner);
  }
  await writeFile(manifest, JSON.stringify(source));
  if (job.fingerprint && job.fingerprint !== source.fingerprint && job.items.some((i) => i.file)) {
    throw new Error('La edición cambió. Crea un proyecto nuevo para conservar las sincronizaciones.');
  }
  job.provider = source.provider;
  job.fingerprint = source.fingerprint;

  const analysisInput: Input =
    source.selective && source.timeMap?.length && preparedInput.timedSubtitlesText
      ? {
          ...preparedInput,
          timedSubtitlesText: remapSrtToLocalTimeline(preparedInput.timedSubtitlesText, source.timeMap),
          srtOffsetMs: 0,
          srtDriftRatio: 1,
        }
      : preparedInput;

  stage('Analizando diálogos, planos y ficha de obra', 10);
  const [memory, plotContext] = await Promise.all([
    resolvedDeps.analyze(source, analysisInput, cache, signal),
    resolvedDeps.fetchPlotContext(input, signal).catch(() => undefined),
  ]);

  const ask = resolvedDeps.director(input, signal, {
    plotContext,
    onProvider: (provider) => {
      if (job.llmProvider !== provider) {
        job.llmProvider = provider;
        save();
      }
    },
  });

  const key = createHash('sha256')
    .update(JSON.stringify([source.fingerprint, memory.scenes, input.spoilerFree, input.preferLang, 'director-v2']))
    .digest('hex');
  const factsDir = join(cache, 'facts', key);
  await mkdir(factsDir, { recursive: true });
  await utimes(factsDir, new Date(), new Date());

  stage('Verificando los acontecimientos con IA', 22);
  const facts = await chronicle(memory, ask, (name, run) => cached(join(factsDir, name + '.json'), run));
  const byId = new Map(memory.scenes.map((s) => [s.id, s]));
  facts.sort((a, b) => (byId.get(a.id)?.startMs ?? 0) - (byId.get(b.id)?.startMs ?? 0));
  const parts = regions(facts, input.partCount);
  const targets = job.items.filter((i) => (job.only ? i.id === job.only : !i.file || i.error));
  let picks: Awaited<ReturnType<typeof chooseClips>> | undefined;

  for (const [idx, item] of targets.entries()) {
    const [kind, num] = item.id.split('-');
    const part = kind === 'part';
    const label = part ? 'Parte ' + num : 'Clip ' + num;
    const options: Input = {
      ...input,
      voiceId: item.voiceId || input.voiceId,
      framing: item.framing || input.framing,
      musicMood: item.musicMood || input.musicMood,
      ...job.override,
    };
    const editing = Boolean(item.file && Object.keys(job.override ?? {}).length);
    const used = job.items
      .filter((i) => i.id.startsWith(kind) && i.file && (!part || i !== item))
      .flatMap((i) => i.shots ?? []);
    const resolvedMood = part ? resolveMusicMood(options.musicMood, plotContext?.genres ?? []) : 'none';
    const musicPath = part ? resolveMusicAssetPath(resolvedMood) : undefined;

    let feedback = '';
    for (let attempt = 0; attempt < 3; attempt++) {
      signal.throwIfAborted();
      stage(label + ' · ' + (attempt ? 'Ajustando montaje' : 'Preparando edición'), 35 + Math.floor((idx * 62) / targets.length));
      const id = randomUUID();
      const output = join(work, id + '.mp4');
      try {
        let segments: Segment[];
        let next: Item;
        if (part) {
          const previous = job.items
            .filter((i) => i.id.startsWith('part-') && i.id < item.id)
            .map((i) => i.summary?.slice(-420) || i.title);
          const result = await resolvedDeps.recap(
            options,
            +num,
            parts[+num - 1],
            previous,
            memory,
            source.durationMs,
            ask,
            work,
            signal,
            feedback,
            undefined,
            editing && !attempt ? item.story : undefined,
          );
          segments = result.segments;
          const { title, copy, hook, beats } = result.script;
          next = {
            id: item.id,
            title,
            copy,
            hook: editing ? item.hook : hook,
            story: result.script,
            summary: beats.map((b) => b.narration).join(' '),
          };
        } else if (editing && !attempt && item.shots?.length === 1) {
          const shot = item.shots[0];
          segments = [
            {
              shots: [shot],
              cues: memory.cues
                .filter((c) => c.startMs >= shot.startMs && c.endMs <= shot.startMs + shot.durationMs)
                .map((c) => ({ ...c, startMs: c.startMs - shot.startMs, endMs: c.endMs - shot.startMs })),
            },
          ];
          next = { ...item };
        } else {
          picks ??= await cached(join(factsDir, 'clips.json'), () => chooseClips(ask, facts, memory.scenes));
          let selected: Item | undefined;
          segments = [];
          for (const p of picks) {
            const candidateScene = byId.get(p.id);
            if (!candidateScene) continue;
            const segment = dialogue(memory, candidateScene, input.clipDurationSec * 1000, 5000, source.durationMs);
            if (!segment) continue;
            const shot = segment.shots[0];
            // Nunca reusa un plano de otro clip: descarta por solapamiento o por mismo startMs.
            if (used.some((s) => overlaps(s, shot) || s.startMs === shot.startMs)) continue;
            used.push(...segment.shots);
            segments = [segment];
            selected = {
              id: item.id,
              title: p.title,
              hook: p.hook,
              copy: p.copy,
              score: score(p),
              summary: segment.cues.map((c) => c.text).join(' '),
            };
            break;
          }
          if (!selected) throw new Error('No quedan clips independientes con diálogo y puntuación suficiente.');
          next = selected;
        }
        next.hook = job.override?.hook || next.hook;
        next.voiceId = options.voiceId;
        next.framing = options.framing;
        next.musicMood = part ? resolvedMood : 'none';
        next.shots = segments.flatMap((s) => s.shots);

        stage(label + ' · Renderizando y verificando MP4', job.progress + 1);
        const minMs = (part ? input.partDurationSec : input.clipDurationSec) * 1000;
        const report = await resolvedDeps.render({
          source,
          segments,
          hook: next.hook ?? next.title,
          minMs,
          output,
          signal,
          framing: options.framing,
          musicPath,
        });
        if (!(report.durationMs >= minMs && report.durationMs <= minMs + 8000)) {
          throw new Error('El MP4 no respeta la duración seleccionada.');
        }
        if (!report.ok) throw new Error('Control técnico: ' + report.errors.join(', '));
        await resolvedDeps.review(ask, output, report, next, signal);
        signal.throwIfAborted();
        await rename(output, join(folder, id + '.mp4'));
        await rename(output + '.png', join(folder, id + '.png'));
        const old = item.file;
        Object.assign(item, next, { file: id, report, error: undefined, metrics: item.metrics });
        await persistAuditArtifacts(job, source, folder, plotContext, input, facts, memory.scenes);
        save();
        if (old) {
          for (const ext of ['.mp4', '.png']) {
            await rm(join(folder, old + ext), { force: true }).catch(() => {});
          }
        }
        break;
      } catch (e) {
        signal.throwIfAborted();
        feedback = safeMessage(e);
        await rm(output, { force: true }).catch(() => {});
        if (attempt === 2 || /No quedan|tras dos ajustes|AMD|Gemini|Configura|cuota|voz no/i.test(feedback)) {
          item.error = feedback;
          save();
          break;
        }
      }
    }
  }
  await persistAuditArtifacts(job, source, folder, plotContext, input, facts, memory.scenes).catch(() => {});
  job.status = job.items.every((i) => i.file && !i.error) ? 'completed' : 'incomplete';
  job.message = job.status === 'completed' ? 'Montaje verificado' : 'Hay elementos que necesitan revisión';
  job.progress = 100;
  save();
  await rm(work, { recursive: true, force: true }).catch(() => {});
}
