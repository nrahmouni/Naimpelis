// MEJORA 60 (Oleada 6): test estructural de accesibilidad.
// axe-core no está disponible en devDependencies (sin instalación de deps),
// así que verificamos guardas estructurales sobre el código fuente real.
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..');

function read(file: string): string {
  return fs.readFileSync(path.join(ROOT, file), 'utf8');
}

describe('Accesibilidad estructural (MEJORA 60)', () => {
  it('index.html declara idioma', () => {
    const html = read('index.html');
    expect(html).toMatch(/<html[^>]+lang="[a-z-]+"/);
  });

  it('todos los <img> de primitives y componentes clave tienen alt', () => {
    const dirs = ['src/design-system/primitives', 'src/components/ui'];
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.name.endsWith('.tsx')) {
          const src = fs.readFileSync(path.join(ROOT, full), 'utf8');
          const imgTags = src.match(/<img\b[^>]*>/g) || [];
          for (const tag of imgTags) {
            if (!/\balt=/.test(tag)) offenders.push(`${full}: ${tag.slice(0, 80)}`);
          }
        }
      }
    };
    for (const dir of dirs) {
      const abs = path.join(ROOT, dir);
      if (fs.existsSync(abs)) walk(dir);
    }
    expect(offenders).toEqual([]);
  });

  it('IconButton documenta el label accesible en su API', () => {
    const src = read('src/design-system/primitives/IconButton.tsx');
    // La API expone 'aria-label' como prop tipada (MEJORA 60) y el componente
    // la propaga vía {...props} al <button>.
    expect(src).toMatch(/'aria-label'\?: string/);
  });

  it('Tabs no usa un id interno como aria-label', () => {
    const src = read('src/design-system/primitives/Tabs.tsx');
    expect(src).not.toMatch(/aria-label=\{listId\}/);
    expect(src).toMatch(/aria-controls/);
  });

  it('Segmented expone ariaLabel para el tablist', () => {
    const src = read('src/design-system/primitives/Segmented.tsx');
    expect(src).toMatch(/ariaLabel/);
    expect(src).toMatch(/aria-label=\{ariaLabel/);
  });

  it('toasts usan role=status y aria-live=polite', () => {
    const toasts = read('src/components/AppStatusToasts.tsx');
    expect(toasts).toMatch(/role="status"/);
    expect(toasts).toMatch(/aria-live="polite"/);
  });

  it('prefers-reduced-motion está presente en index.css', () => {
    const css = read('src/index.css');
    expect(css).toMatch(/@media\s*\(prefers-reduced-motion:\s*reduce\)/);
  });

  it('fuentes principales en rem (no px fijo en controles clave)', () => {
    const css = read('src/index.css');
    // Los selectores convertidos en la MEJORA 59 ya no deben tener 14px fijo.
    expect(css).not.toMatch(/\.rtv-timeline-control \{[^}]*font-size:14px/);
    expect(css).not.toMatch(/\.rtv-settings-nav button \{[^}]*font-size:14px/);
  });

  it('Chip tiene tap target >= 44px en móvil', () => {
    const chip = read('src/design-system/primitives/Chip.tsx');
    expect(chip).toMatch(/min-h-11/);
  });
});