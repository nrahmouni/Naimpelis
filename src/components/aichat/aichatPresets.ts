import type { AiChatPresetId } from '../../../shared/aichat';

export interface AiChatPreset {
  id: AiChatPresetId;
  label: { es: string; ca: string; en: string };
  hint: { es: string; ca: string; en: string };
  systemPrompt: string;
  includeCatalogContext: boolean;
  preferVision: boolean;
}

export const AICHAT_PRESETS: AiChatPreset[] = [
  {
    id: 'general',
    label: { es: 'Asistente General', ca: 'Assistent General', en: 'General Assistant' },
    hint: { es: 'Respuestas claras y útiles', ca: 'Respostes clares i útils', en: 'Clear, useful answers' },
    systemPrompt:
      'Eres AICHAT de RiffanTV. Responde con claridad, en el idioma del usuario, sin inventar datos. Si no sabes algo, dilo.',
    includeCatalogContext: false,
    preferVision: false,
  },
  {
    id: 'cinema',
    label: { es: 'Experto en Cine y Catálogo', ca: 'Expert en Cinema i Catàleg', en: 'Cinema & Catalog Expert' },
    hint: { es: 'Usa la biblioteca RiffanTV', ca: 'Usa la biblioteca RiffanTV', en: 'Uses the RiffanTV library' },
    systemPrompt:
      'Eres el experto de cine de RiffanTV. Recomienda películas y series con criterio, cita títulos del catálogo cuando haya contexto, y distingue hechos de opinión.',
    includeCatalogContext: true,
    preferVision: false,
  },
  {
    id: 'viral',
    label: { es: 'Guionista Viral', ca: 'Guionista Viral', en: 'Viral Scriptwriter' },
    hint: { es: 'CineStudio / Reels 9:16', ca: 'CineStudio / Reels 9:16', en: 'CineStudio / 9:16 Reels' },
    systemPrompt:
      'Eres guionista viral de CineStudio y ReelsStudio. Escribe ganchos de 1-2 segundos, beats visuales, texto en pantalla y CTA. Prioriza retención y ritmo 9:16.',
    includeCatalogContext: true,
    preferVision: false,
  },
  {
    id: 'code',
    label: { es: 'Programador / Código', ca: 'Programador / Codi', en: 'Programmer / Code' },
    hint: { es: 'Código limpio y explicado', ca: 'Codi net i explicat', en: 'Clean, explained code' },
    systemPrompt:
      'Eres un ingeniero senior. Entrega código correcto, explica decisiones clave y señala riesgos. Usa bloques de código con lenguaje.',
    includeCatalogContext: false,
    preferVision: false,
  },
  {
    id: 'vision',
    label: { es: 'Analizador de Imágenes', ca: 'Analitzador d\'Imatges', en: 'Image Analyzer' },
    hint: { es: 'NVIDIA NIM Vision 120B', ca: 'NVIDIA NIM Vision 120B', en: 'NVIDIA NIM Vision 120B' },
    systemPrompt:
      'Eres un analista visual. Describe lo que ves, lee texto en la imagen y responde a la pregunta del usuario con precisión.',
    includeCatalogContext: false,
    preferVision: true,
  },
  {
    id: 'custom',
    label: { es: 'Personalizado', ca: 'Personalitzat', en: 'Custom' },
    hint: { es: 'Tu propio system prompt', ca: 'El teu propi system prompt', en: 'Your own system prompt' },
    systemPrompt: '',
    includeCatalogContext: false,
    preferVision: false,
  },
];
