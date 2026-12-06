/**
 * scripts/audit-tokens.ts
 * Audits frontend CSS/TS/TSX files for hex color literals, border radii (`rounded-*`),
 * and `backdrop-blur*` usages while strictly excluding sprite/icon asset folders.
 *
 * Outputs: docs/audit/tokens-report.md
 */
import fs from 'node:fs';
import path from 'node:path';

const WORKSPACE_ROOT = process.cwd();
const SRC_DIR = path.join(WORKSPACE_ROOT, 'src');
const REPORT_PATH = path.join(WORKSPACE_ROOT, 'docs', 'audit', 'tokens-report.md');

const EXCLUDE_PREFIXES = [
  path.join(SRC_DIR, 'assets') + path.sep,
  path.join(SRC_DIR, 'components', 'icons') + path.sep,
  path.join(SRC_DIR, 'design-system', 'tokens.css'),
];

const EXCLUDE_SUBSTRINGS = [
  `${path.sep}sprites${path.sep}`,
  `${path.sep}assets${path.sep}`,
  'icons/',
];

const TARGET_EXTS = new Set(['.ts', '.tsx', '.css']);

function shouldExclude(filePath: string): boolean {
  if (EXCLUDE_PREFIXES.some((prefix) => filePath.startsWith(prefix))) return true;
  if (filePath.includes(`${path.sep}games${path.sep}`) && filePath.includes(`${path.sep}sprites${path.sep}`)) {
    return true;
  }
  return EXCLUDE_SUBSTRINGS.some((sub) => filePath.includes(sub));
}

function collectFiles(dir: string, acc: string[] = []): string[] {
  if (!fs.existsSync(dir)) return acc;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectFiles(full, acc);
    } else if (entry.isFile() && TARGET_EXTS.has(path.extname(entry.name))) {
      if (!shouldExclude(full)) {
        acc.push(full);
      }
    }
  }
  return acc;
}

const HEX_REGEX = /#[0-9a-fA-F]{3,8}\b/g;
const ROUNDED_REGEX = /\brounded(?:-[a-z0-9\[\]]+)?\b/g;
const BLUR_REGEX = /\bbackdrop-blur(?:-[a-z0-9\[\]]+)?\b/g;

function normalizeHex(raw: string): string {
  const upper = raw.toUpperCase();
  if (upper.length === 4) {
    return `#${upper[1]}${upper[1]}${upper[2]}${upper[2]}${upper[3]}${upper[3]}`;
  }
  return upper;
}

interface StatEntry {
  count: number;
  files: Set<string>;
}

const hexMap = new Map<string, StatEntry>();
const roundedMap = new Map<string, StatEntry>();
const blurMap = new Map<string, StatEntry>();
const filesWithHex = new Set<string>();
const filesWithBlur: Array<{ file: string; count: number; tokens: string[] }> = [];
let totalHexOccurrences = 0;
let totalBlurOccurrences = 0;

const files = collectFiles(SRC_DIR);

for (const file of files) {
  const rel = path.relative(WORKSPACE_ROOT, file);
  const content = fs.readFileSync(file, 'utf8');

  const hexMatches = content.match(HEX_REGEX) || [];
  if (hexMatches.length > 0) {
    filesWithHex.add(rel);
  }
  for (const m of hexMatches) {
    // Filter out trivial URL fragment hashes or CSS ID selectors like #root when obviously non-color?
    // HEX_REGEX only matches 3..8 hex digits, e.g. #000, #fff, #7C3AED, #08080C.
    const hex = normalizeHex(m);
    totalHexOccurrences += 1;
    const entry = hexMap.get(hex) || { count: 0, files: new Set() };
    entry.count += 1;
    entry.files.add(rel);
    hexMap.set(hex, entry);
  }

  const roundedMatches = content.match(ROUNDED_REGEX) || [];
  for (const m of roundedMatches) {
    const entry = roundedMap.get(m) || { count: 0, files: new Set() };
    entry.count += 1;
    entry.files.add(rel);
    roundedMap.set(m, entry);
  }

  const blurMatches = content.match(BLUR_REGEX) || [];
  if (blurMatches.length > 0) {
    totalBlurOccurrences += blurMatches.length;
    filesWithBlur.push({
      file: rel,
      count: blurMatches.length,
      tokens: Array.from(new Set(blurMatches)),
    });
    for (const m of blurMatches) {
      const entry = blurMap.get(m) || { count: 0, files: new Set() };
      entry.count += 1;
      entry.files.add(rel);
      blurMap.set(m, entry);
    }
  }
}

const sortedHex = Array.from(hexMap.entries()).sort((a, b) => b[1].count - a[1].count);
const sortedRounded = Array.from(roundedMap.entries()).sort((a, b) => b[1].count - a[1].count);
const sortedBlur = Array.from(blurMap.entries()).sort((a, b) => b[1].count - a[1].count);
const rounded2xlCount = roundedMap.get('rounded-2xl')?.count ?? 0;
const rounded3xlCount = roundedMap.get('rounded-3xl')?.count ?? 0;

const HEX_MIGRATION_SUGGESTIONS: Array<[string, string, string]> = [
  ['#000000', 'var(--bg-oled)', 'Fondo OLED puro / etapa de reproductor'],
  ['#050507', 'var(--bg-obsidian)', 'Canvas principal Obsidian (#08080C)'],
  ['#07080C', 'var(--bg-obsidian)', 'Canvas principal Obsidian (#08080C)'],
  ['#07080D', 'var(--bg-obsidian)', 'Canvas principal Obsidian (#08080C)'],
  ['#08080C', 'var(--bg-obsidian)', 'Token oficial --bg-obsidian'],
  ['#0B0C11', 'var(--bg-surface)', 'Superficie base (--bg-surface: #111118)'],
  ['#0D0D12', 'var(--bg-surface)', 'Superficie base (--bg-surface: #111118)'],
  ['#111118', 'var(--bg-surface)', 'Token oficial --bg-surface'],
  ['#12141C', 'var(--bg-elevated)', 'Superficie elevada (--bg-elevated: #1A1A24)'],
  ['#18181B', 'var(--bg-elevated)', 'Superficie elevada (--bg-elevated: #1A1A24)'],
  ['#1A1A24', 'var(--bg-elevated)', 'Token oficial --bg-elevated'],
  ['#FFFFFF', 'var(--text-primary)', 'Texto primario / superficie clara en modo daylight'],
  ['#F4F4F5', 'var(--text-primary)', 'Token oficial --text-primary'],
  ['#F4F5F8', 'var(--text-primary)', 'Token oficial --text-primary'],
  ['#A1A1AA', 'var(--text-secondary)', 'Token oficial --text-secondary'],
  ['#71717A', 'var(--text-muted)', 'Token oficial --text-muted'],
  ['#7C3AED', 'var(--brand-primary)', 'Acento primario Electric Violet (#7C3AED)'],
  ['#9146FF', 'var(--brand-primary)', 'Normalizar Twitch purple a --brand-primary'],
  ['#A78BFA', 'var(--brand-glow)', 'Acento glow (#A78BFA)'],
  ['#38BDF8', 'var(--accent-cyan)', 'Acento secundario Cyan (#38BDF8)'],
  ['#00F0FF', 'var(--accent-cyan)', 'Normalizar neon cyan a --accent-cyan'],
  ['#EF4444', 'var(--semantic-live)', 'Indicador LIVE / error semántico'],
  ['#FF3B30', 'var(--semantic-live)', 'Normalizar LIVE rojo a --semantic-live'],
  ['#10B981', 'var(--semantic-win)', 'Estado activo / live sports / éxito'],
  ['#F59E0B', 'var(--semantic-warn)', 'Advertencias / highlights 4K'],
];

const reportLines: string[] = [
  '# RiffanTV v2 — Auditoría de Design Tokens',
  '',
  `Generado: \`${new Date().toISOString()}\``,
  `Archivos escaneados (\`src/**/*.{ts,tsx,css}\` excluyendo sprites/iconos/assets/tokens.css): **${files.length}**`,
  '',
  '## Resumen de Métricas Actuales vs Target v2',
  '',
  '| Métrica | Valor Medido | Target Final v2 |',
  '|---|---|---|',
  `| Colores hex distintos | **${sortedHex.length}** | \`< 60\` (solo gráficos justificados) |`,
  `| Ocurrencias totales de hex | **${totalHexOccurrences}** | Minimizado vía tokens \`@theme\` |`,
  `| Archivos con hex literal | **${filesWithHex.size}** | \`< 15\` |`,
  `| Ocurrencias \`rounded-2xl\` | **${rounded2xlCount}** | \`0\` (migrar a \`rounded-lg\` = 20px / \`rounded-md\` = 12px) |`,
  `| Ocurrencias \`rounded-3xl\` | **${rounded3xlCount}** | \`0\` (migrar a \`rounded-xl\` = 28px) |`,
  `| Ocurrencias \`backdrop-blur*\` | **${totalBlurOccurrences}** | \`<= 12\` (máx. 4 superficies oficiales) |`,
  '',
  '## Top 40 Colores Hex por Frecuencia',
  '',
  '| Hex Normalizado | Ocurrencias | Archivos |',
  '|---|---:|---:|',
  ...sortedHex.slice(0, 40).map(([hex, info]) => `| \`${hex}\` | ${info.count} | ${info.files.size} |`),
  '',
  '## Frecuencias de Radios (`rounded-*`)',
  '',
  '| Clase Tailwind | Ocurrencias | Archivos |',
  '|---|---:|---:|',
  ...sortedRounded.slice(0, 25).map(([cls, info]) => `| \`${cls}\` | ${info.count} | ${info.files.size} |`),
  '',
  '## Uso de Glassmorphism (`backdrop-blur*`)',
  '',
  '| Clase | Ocurrencias | Archivos |',
  '|---|---:|---:|',
  ...sortedBlur.map(([cls, info]) => `| \`${cls}\` | ${info.count} | ${info.files.size} |`),
  '',
  '### Top Archivos con `backdrop-blur*`',
  '',
  '| Archivo | Ocurrencias | Clases |',
  '|---|---:|---|',
  ...filesWithBlur
    .sort((a, b) => b.count - a.count)
    .slice(0, 40)
    .map((item) => `| \`${item.file}\` | ${item.count} | ${item.tokens.map((t) => `\`${t}\``).join(', ')} |`),
  '',
  '## Mapa Oficial de Migración Hex → Token (`Obsidian Cinematic`)',
  '',
  '| Hex Actual | Token Semántico | Uso |',
  '|---|---|---|',
  ...HEX_MIGRATION_SUGGESTIONS.map(([hex, tok, desc]) => `| \`${hex}\` | \`${tok}\` | ${desc} |`),
  '',
];

fs.mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
fs.writeFileSync(REPORT_PATH, reportLines.join('\n'), 'utf8');

console.log(
  JSON.stringify(
    {
      filesScanned: files.length,
      distinctHex: sortedHex.length,
      totalHexOccurrences,
      filesWithHex: filesWithHex.size,
      rounded2xl: rounded2xlCount,
      rounded3xl: rounded3xlCount,
      backdropBlur: totalBlurOccurrences,
      reportPath: path.relative(WORKSPACE_ROOT, REPORT_PATH),
    },
    null,
    2
  )
);
