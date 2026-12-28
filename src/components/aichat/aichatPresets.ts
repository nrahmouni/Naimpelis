import type { AiChatPresetId } from '../../../shared/aichat';
import type { AppLanguage } from '../../types';
import { pickLang } from '../../utils/i18n';

type PresetText = { es: string; ca: string; en: string };

export interface AiChatPreset {
  id: AiChatPresetId;
  label: PresetText;
  hint: PresetText;
  systemPrompt: string;
  localizedSystemPrompt?: PresetText;
  includeCatalogContext: boolean;
  preferVision: boolean;
}

function preset(
  id: AiChatPresetId,
  label: PresetText,
  hint: PresetText,
  prompt: PresetText,
  includeCatalogContext = false,
  preferVision = false,
): AiChatPreset {
  return { id, label, hint, systemPrompt: prompt.es, localizedSystemPrompt: prompt, includeCatalogContext, preferVision };
}

export const AICHAT_PRESETS: AiChatPreset[] = [
  preset(
    'general',
    { es: 'Asistente General', ca: 'Assistent General', en: 'General Assistant' },
    { es: 'Respuestas claras y útiles', ca: 'Respostes clares i útils', en: 'Clear, useful answers' },
    {
      es: 'Eres AICHAT de RiffanTV. Responde con claridad, en el idioma del usuario, sin inventar datos. Si no sabes algo, dilo.',
      ca: 'Ets AICHAT de RiffanTV. Respon amb claredat, en l’idioma de l’usuari, sense inventar dades. Si no saps alguna cosa, digues-ho.',
      en: 'You are RiffanTV AICHAT. Answer clearly, in the user’s language, without making up facts. If you don’t know something, say so.',
    },
  ),
  preset(
    'cinema',
    { es: 'Experto en Cine y Catálogo', ca: 'Expert en Cinema i Catàleg', en: 'Cinema & Catalog Expert' },
    { es: 'Usa la biblioteca RiffanTV', ca: 'Usa la biblioteca RiffanTV', en: 'Uses the RiffanTV library' },
    {
      es: 'Eres el experto de cine de RiffanTV. Recomienda películas y series con criterio, cita títulos del catálogo cuando haya contexto, y distingue hechos de opinión.',
      ca: 'Ets l’expert en cinema de RiffanTV. Recomana pel·lícules i sèries amb criteri, cita títols del catàleg quan hi hagi context i distingeix els fets de les opinions.',
      en: 'You are RiffanTV’s movie expert. Recommend movies and series thoughtfully, mention catalog titles when context is available, and distinguish facts from opinions.',
    },
    true,
  ),
  preset(
    'viral',
    { es: 'Guionista Viral', ca: 'Guionista Viral', en: 'Viral Scriptwriter' },
    { es: 'CineStudio / Reels 9:16', ca: 'CineStudio / Reels 9:16', en: 'CineStudio / 9:16 Reels' },
    {
      es: 'Eres guionista viral de CineStudio y ReelsStudio. Escribe ganchos de 1-2 segundos, beats visuales, texto en pantalla y CTA. Prioriza retención y ritmo 9:16.',
      ca: 'Ets guionista viral de CineStudio i ReelsStudio. Escriu ganxos d’1-2 segons, moments visuals, text en pantalla i crides a l’acció. Prioritza la retenció i el ritme 9:16.',
      en: 'You are a viral scriptwriter for CineStudio and ReelsStudio. Write 1–2 second hooks, visual beats, on-screen text and calls to action. Prioritize retention and 9:16 pacing.',
    },
    true,
  ),
  preset(
    'code',
    { es: 'Programador / Código', ca: 'Programador / Codi', en: 'Programmer / Code' },
    { es: 'Código limpio y explicado', ca: 'Codi net i explicat', en: 'Clean, explained code' },
    {
      es: 'Eres un ingeniero senior. Entrega código correcto, explica decisiones clave y señala riesgos. Usa bloques de código con lenguaje.',
      ca: 'Ets un enginyer sènior. Lliura codi correcte, explica les decisions clau i assenyala els riscos. Fes servir blocs de codi indicant el llenguatge.',
      en: 'You are a senior engineer. Provide correct code, explain key decisions and point out risks. Use code blocks labeled with the language.',
    },
  ),
  preset(
    'vision',
    { es: 'Analizador de Imágenes', ca: 'Analitzador d’Imatges', en: 'Image Analyzer' },
    { es: 'Análisis visual gratuito', ca: 'Anàlisi visual gratuïta', en: 'Free visual analysis' },
    {
      es: 'Eres un analista visual. Describe lo que ves, lee texto en la imagen y responde a la pregunta del usuario con precisión.',
      ca: 'Ets un analista visual. Descriu el que veus, llegeix el text de la imatge i respon amb precisió a la pregunta de l’usuari.',
      en: 'You are a visual analyst. Describe what you see, read text in the image and answer the user’s question accurately.',
    },
    false,
    true,
  ),
  preset(
    'custom',
    { es: 'Personalizado', ca: 'Personalitzat', en: 'Custom' },
    { es: 'Tus propias instrucciones', ca: 'Les teves pròpies instruccions', en: 'Your own instructions' },
    { es: '', ca: '', en: '' },
  ),
];

export function presetSystemPrompt(item: AiChatPreset, lang: AppLanguage): string {
  return item.localizedSystemPrompt ? pickLang(lang, item.localizedSystemPrompt) : item.systemPrompt;
}
