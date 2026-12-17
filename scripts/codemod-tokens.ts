/**
 * scripts/codemod-tokens.ts
 * Migrates literal hex Tailwind classes, rounded-2xl/3xl radii, and non-approved backdrop-blur* usages
 * to Riffan OS v2 Obsidian Cinematic semantic tokens.
 *
 * Usage:
 *   npx tsx scripts/codemod-tokens.ts --dry-run
 *   npx tsx scripts/codemod-tokens.ts --apply
 */
import fs from 'node:fs';
import path from 'node:path';

const WORKSPACE_ROOT = process.cwd();
const SRC_DIR = path.join(WORKSPACE_ROOT, 'src');
const APPLY = process.argv.includes('--apply');

const EXCLUDED_PATH_FRAGMENTS = [
  `${path.sep}assets${path.sep}`,
  `${path.sep}icons${path.sep}`,
  `${path.sep}sprites${path.sep}`,
  `${path.sep}design-system${path.sep}tokens.css`,
  `${path.sep}design-system${path.sep}catalog${path.sep}`,
  'DesignPostersTab.tsx',
  'DesignLogosTab.tsx',
  'DesignTokensAndUiTabs.tsx',
  'NaimBrandLogo.tsx',
  'NaimcineIntro.tsx',
  'NaimCineAdsPage.tsx',
  'WorldPortalTransition.tsx',
  'tokens-report.md',
];

// Official 4 glass surfaces allowed to retain backdrop-blur / .glass-panel
const GLASS_APPROVED_FILES = new Set([
  'src/design-system/primitives/CommandPalette.tsx',
  'src/design-system/primitives/DialogPrimitives.tsx',
  'src/components/CommandSearchModal.tsx',
  'src/components/FriendsInviteModal.tsx',
  'src/components/navigation/WorldSwitcher.tsx',
  'src/components/player/PlayerTopHudBar.tsx',
  'src/components/player/PlayerStageOverlays.tsx',
  'src/components/worlds/WorldShell.tsx',
]);

const CLASS_EXACT_REPLACEMENTS: Array<[RegExp, string]> = [
  // Radii: remove rounded-2xl / rounded-3xl cleanly
  [/\brounded-t-3xl\b/g, 'rounded-t-xl'],
  [/\brounded-b-3xl\b/g, 'rounded-b-xl'],
  [/\brounded-3xl\b/g, 'rounded-xl'],
  [/\brounded-t-2xl\b/g, 'rounded-t-lg'],
  [/\brounded-b-2xl\b/g, 'rounded-b-lg'],
  [/\brounded-2xl\b/g, 'rounded-lg'],

  // Obsidian canvas hex -> var(--bg-obsidian)
  [/\b(bg|from|via|to)-\[#(?:000000|040406|050507|06070[bB]|07080[cCdD]|08080[cC]|0[bB]0[bB]0[eE]|0[eE]0[eE]10)\]/g, '$1-[var(--bg-obsidian)]'],

  // Surface hex -> var(--bg-surface)
  [/\b(bg|from|via|to)-\[#(?:0[aA]0[aA]0[dDeE]|0[bB]0[bB]10|0[bB]0[cC]11|0[cC]0[eE]16|0[dD]0[dD]12|0[dD]0[eE]15|0[eE]0[fF]16|0[fF]1119|0[fF]111[dD]|10121[aAcC]|111116|111118|11131[bB]|131318)\]/g, '$1-[var(--bg-surface)]'],

  // Elevated hex -> var(--bg-elevated)
  [/\b(bg|from|via|to)-\[#(?:12141[cC]|141418|14141[cC]|161922|161925|18181[bB]|181[bB]26|1[aA]1[aA]24|242833|26262[cC])\]/g, '$1-[var(--bg-elevated)]'],

  // Brand Primary Violet (#7C3AED / #9146FF / #8B5CF6)
  [/\b(bg|text|border|ring|from|to|shadow)-\[#(?:7[cC]3[aA][eE][dD]|9146[fF][fF])\]/g, '$1-[var(--brand-primary)]'],

  // Brand Glow (#A78BFA / #BF94FF)
  [/\b(bg|text|border|ring)-\[#(?:[aA]78[bB][fF][aA]|[bB][fF]94[fF][fF])\]/g, '$1-[var(--brand-glow)]'],

  // Accent Cyan (#38BDF8 / #00F0FF / #22D3EE)
  [/\b(bg|text|border|ring)-\[#(?:38[bB][dD][fF]8|00[fF]0[fF][fF])\]/g, '$1-[var(--accent-cyan)]'],

  // Semantic Text
  [/\btext-\[#(?:[fF]4[fF]4[fF]5|[fF]4[fF]5[fF]8|[eE][fF][eE][fF][fF]1)\]/g, 'text-[var(--text-primary)]'],
  [/\btext-\[#(?:[aA]1[aA]1[aA][aA]|[aA][dD][aA][dD][bB]8)\]/g, 'text-[var(--text-secondary)]'],
  [/\btext-\[#71717[aA]\]/g, 'text-[var(--text-muted)]'],

  // Semantic Live / Win
  [/\b(bg|text|border)-\[#(?:[eE][fF]4444|[fF][fF]3[bB]30)\]/g, '$1-[var(--semantic-live)]'],
  [/\b(bg|text|border)-\[#(?:10[bB]981|00[fF]593)\]/g, '$1-[var(--semantic-win)]'],
];

const BLUR_CLASS_REGEX = /\s*\bbackdrop-blur(?:-[a-z0-9\[\]]+)?\b/g;

function shouldSkip(filePath: string): boolean {
  const ext = path.extname(filePath);
  if (ext !== '.ts' && ext !== '.tsx') return true;
  return EXCLUDED_PATH_FRAGMENTS.some((frag) => filePath.includes(frag));
}

function walk(dir: string, acc: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, acc);
    else if (entry.isFile() && !shouldSkip(full)) acc.push(full);
  }
  return acc;
}

const files = walk(SRC_DIR);
let touchedFiles = 0;
let totalReplacements = 0;
const summary: Array<{ file: string; changes: number }> = [];

for (const file of files) {
  const rel = path.relative(WORKSPACE_ROOT, file).replace(/\\/g, '/');
  const orig = fs.readFileSync(file, 'utf8');
  let next = orig;
  let fileChanges = 0;

  const APP_ROOT_SENTINEL = '__RTV_APP_ROOT_DIV_CLASS__';
  const APP_ROOT_ORIG = 'className="h-[100dvh] w-full max-w-[100vw] bg-[#000000] text-[#EFEFF1] overflow-hidden"';
  const BUBBLE_SENTINEL = '__RTV_FLOATING_BUBBLE_BTN__';
  const BUBBLE_ORIG = 'bg-black/75 backdrop-blur-md';
  if (rel === 'src/App.tsx') {
    next = next.replace(APP_ROOT_ORIG, APP_ROOT_SENTINEL);
  }
  if (rel === 'src/components/FloatingRoomBubble.tsx') {
    next = next.replaceAll(BUBBLE_ORIG, BUBBLE_SENTINEL);
  }

  for (const [regex, replacement] of CLASS_EXACT_REPLACEMENTS) {
    next = next.replace(regex, (...args) => {
      fileChanges += 1;
      return args[0].replace(new RegExp(regex.source), replacement);
    });
  }

  if (!GLASS_APPROVED_FILES.has(rel)) {
    next = next.replace(BLUR_CLASS_REGEX, () => {
      fileChanges += 1;
      return '';
    });
  }

  if (rel === 'src/App.tsx') {
    next = next.replace(APP_ROOT_SENTINEL, APP_ROOT_ORIG);
  }
  if (rel === 'src/components/FloatingRoomBubble.tsx') {
    next = next.replaceAll(BUBBLE_SENTINEL, BUBBLE_ORIG);
  }

  if (next !== orig) {
    touchedFiles += 1;
    totalReplacements += fileChanges;
    summary.push({ file: rel, changes: fileChanges });
    if (APPLY) {
      fs.writeFileSync(file, next, 'utf8');
    }
  }
}

console.log(
  JSON.stringify(
    {
      mode: APPLY ? 'APPLY' : 'DRY_RUN',
      filesScanned: files.length,
      touchedFiles,
      totalReplacements,
      topTouched: summary.sort((a, b) => b.changes - a.changes).slice(0, 20),
    },
    null,
    2
  )
);
