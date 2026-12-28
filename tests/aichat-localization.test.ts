import { describe, expect, it } from 'vitest';
import { AICHAT_PRESETS, presetSystemPrompt } from '../src/components/aichat/aichatPresets';
import { catalogLabel, localizeAiChatMessage, statusLabel } from '../src/components/aichat/aichatI18n';
import { createThread, exportThreadMarkdown } from '../src/components/aichat/aichatHistory';

describe('AICHAT localization', () => {
  it('provides localized labels, hints and instructions for every preset', () => {
    for (const preset of AICHAT_PRESETS) {
      for (const lang of ['es', 'ca', 'en'] as const) {
        expect(preset.label[lang].length).toBeGreaterThan(0);
        expect(preset.hint[lang].length).toBeGreaterThan(0);
        if (preset.id !== 'custom') expect(presetSystemPrompt(preset, lang).length).toBeGreaterThan(0);
      }
    }
    expect(presetSystemPrompt(AICHAT_PRESETS[0], 'en')).toContain('You are RiffanTV AICHAT');
    expect(presetSystemPrompt(AICHAT_PRESETS[0], 'ca')).toContain('Ets AICHAT');
  });

  it('localizes provider statuses, catalog tags and known server messages', () => {
    expect(statusLabel('es', 'online')).toBe('Disponible');
    expect(statusLabel('en', 'queued')).toBe('Queued');
    expect(statusLabel('ca', 'unconfigured')).toBe('Sense configurar');
    expect(catalogLabel('es', 'Free daily')).toBe('Gratis cada día');
    expect(catalogLabel('es', 'Image Gen')).toBe('Generación de imágenes');
    expect(catalogLabel('ca', 'Image Gen')).toBe('Generació d’imatges');
    expect(catalogLabel('en', 'Image Gen')).toBe('Image generation');
    expect(localizeAiChatMessage('en', 'NVIDIA NIM devolvió una respuesta vacía.')).toBe('NVIDIA NIM returned an empty response.');
    expect(localizeAiChatMessage('en', 'Cloudflare Workers AI no devolvió una imagen válida.')).toBe('Cloudflare Workers AI did not return a valid image.');
    expect(localizeAiChatMessage('ca', 'Sin configurar')).toBe('Sense configurar');
    expect(localizeAiChatMessage('es', 'Failed to fetch')).toBe('Error de red');
  });

  it('exports localized Markdown while preserving the default format', () => {
    const thread = createThread('Chat');
    thread.messages.push({ id: '1', role: 'user', content: 'Hello', createdAt: 0 });
    expect(exportThreadMarkdown(thread, { exported: 'Exported from RiffanTV AICHAT', you: 'You' })).toContain('## You');
    expect(exportThreadMarkdown(thread)).toContain('## Tú');
  });
});
