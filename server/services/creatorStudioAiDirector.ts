import { Type } from '@google/genai';
import {
  extractErrorDetails,
  generateContentWithResilience,
  getGenAiClient,
  parseGeminiJson,
} from '../routes/aiStudio/shared.ts';
import { sanitizeClipText } from './clipFfmpegRenderer.ts';

export type StudioAiDirectorCategory =
  | 'movie_recap'
  | 'series_recap'
  | 'football_highlights'
  | 'viral_reel'
  | 'custom_video';

export type StudioAiDirectorTone =
  | 'epic'
  | 'analytical'
  | 'entertaining'
  | 'documentary'
  | 'fast_reel';

export interface StudioAiScenePlan {
  order: number;
  label: string;
  durationSec: number;
  overlayTitle: string;
  subtitleLine: string;
  voiceoverScript: string;
  editingTip: string;
  suggestedSpeed: 0.75 | 1 | 1.25 | 1.5;
  colorGrade: 'natural' | 'cinema' | 'vivid_sport' | 'noir';
}

export interface StudioAiDirectorPlan {
  projectTitle: string;
  hookLine: string;
  introTitleCard: string;
  aspectRatio: '16:9' | '9:16' | '1:1';
  recommendedTransition: 'cut' | 'fade';
  scenes: StudioAiScenePlan[];
  hashtags: string[];
}

export async function generateStudioDirectorPlan(input: {
  prompt: string;
  category: StudioAiDirectorCategory;
  tone: StudioAiDirectorTone;
  targetDurationSec: number;
  aspectRatio: '16:9' | '9:16' | '1:1';
  referenceTitle?: string;
}): Promise<StudioAiDirectorPlan> {
  const ai = getGenAiClient();
  const safePrompt = sanitizeClipText(input.prompt, 420);
  if (!safePrompt || safePrompt.length < 3) {
    throw new Error('Describe la idea o temática del vídeo para el Director IA.');
  }
  const targetDur = Math.max(15, Math.min(600, Math.round(input.targetDurationSec || 60)));
  const refLine = input.referenceTitle
    ? `Título o partido de referencia seleccionado en catálogo: "${sanitizeClipText(input.referenceTitle, 120)}".`
    : '';

  try {
    const response = await generateContentWithResilience(ai, {
      model: 'gemini-3.1-flash-lite',
      contents:
        `Crea un guion de montaje profesional listo para editar en un NLE.\n` +
        `Categoría: ${input.category}. Tono narrativo: ${input.tone}. Formato objetivo: ${input.aspectRatio}. Duración total aproximada: ${targetDur} segundos.\n` +
        `${refLine}\n` +
        `Instrucción del creador: "${safePrompt}"\n\n` +
        `Devuelve entre 3 y 8 bloques/escenas cronológicas con títulos breves para sobreimpresión (overlayTitle <= 38 chars), ` +
        `líneas de subtítulo impactantes (subtitleLine <= 78 chars), texto de locución (voiceoverScript), consejo de edición, velocidad sugerida y gradación de color.`,
      config: {
        systemInstruction:
          'Eres un director creativo y montador jefe de televisión, cine y deporte en español. Responde estrictamente en JSON válido según el esquema.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            projectTitle: { type: Type.STRING },
            hookLine: { type: Type.STRING },
            introTitleCard: { type: Type.STRING },
            recommendedTransition: { type: Type.STRING },
            scenes: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  order: { type: Type.INTEGER },
                  label: { type: Type.STRING },
                  durationSec: { type: Type.INTEGER },
                  overlayTitle: { type: Type.STRING },
                  subtitleLine: { type: Type.STRING },
                  voiceoverScript: { type: Type.STRING },
                  editingTip: { type: Type.STRING },
                  suggestedSpeed: { type: Type.NUMBER },
                  colorGrade: { type: Type.STRING },
                },
              },
            },
            hashtags: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
          },
        },
      },
    });

    const parsed = parseGeminiJson<Partial<StudioAiDirectorPlan>>(response.text || '{}', {});
    const scenesRaw = Array.isArray(parsed.scenes) ? parsed.scenes : [];
    const allowedSpeeds = [0.75, 1, 1.25, 1.5] as const;
    const allowedGrades = ['natural', 'cinema', 'vivid_sport', 'noir'] as const;

    const scenes: StudioAiScenePlan[] = scenesRaw.slice(0, 10).map((s, idx) => {
      const spRaw = Number(s?.suggestedSpeed || 1);
      const suggestedSpeed = allowedSpeeds.reduce((prev, cur) =>
        Math.abs(cur - spRaw) < Math.abs(prev - spRaw) ? cur : prev
      );
      const gradeRaw = String(s?.colorGrade || 'cinema').trim();
      const colorGrade = (allowedGrades as readonly string[]).includes(gradeRaw)
        ? (gradeRaw as StudioAiScenePlan['colorGrade'])
        : 'cinema';
      return {
        order: idx + 1,
        label: sanitizeClipText(String(s?.label || `Escena ${idx + 1}`), 42) || `Escena ${idx + 1}`,
        durationSec: Math.max(4, Math.min(180, Math.round(Number(s?.durationSec || 12)))),
        overlayTitle: sanitizeClipText(String(s?.overlayTitle || ''), 40),
        subtitleLine: sanitizeClipText(String(s?.subtitleLine || ''), 82),
        voiceoverScript: String(s?.voiceoverScript || '').trim().slice(0, 260),
        editingTip: String(s?.editingTip || '').trim().slice(0, 180),
        suggestedSpeed,
        colorGrade,
      };
    });

    return {
      projectTitle: sanitizeClipText(String(parsed.projectTitle || input.referenceTitle || 'Proyecto Studio Pro'), 56),
      hookLine: String(parsed.hookLine || '').trim().slice(0, 160),
      introTitleCard: sanitizeClipText(String(parsed.introTitleCard || parsed.projectTitle || 'RIFFAN STUDIO'), 44),
      aspectRatio: input.aspectRatio,
      recommendedTransition: parsed.recommendedTransition === 'fade' ? 'fade' : 'cut',
      scenes,
      hashtags: Array.isArray(parsed.hashtags)
        ? parsed.hashtags.map((h) => String(h || '').trim()).filter(Boolean).slice(0, 8)
        : [],
    };
  } catch (err) {
    const details = extractErrorDetails(err);
    throw new Error(details.message || 'No se pudo generar el plan de dirección IA.');
  }
}
