import { afterEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { normalizeAppTheme } from '../src/store/useThemeStore';
import { useFeatureFlagStore } from '../src/hooks/useFeatureFlag';
import { toast, useToastStore } from '../src/design-system/primitives/Toast';

const ROOT = process.cwd();

describe('RiffanTV OS v2 Architecture & Design System', () => {
  afterEach(() => {
    useToastStore.setState({ items: [] });
  });

  it('normalizes official themes and legacy theme aliases accurately', () => {
    expect(normalizeAppTheme('obsidian')).toEqual({ officialTheme: 'obsidian', oledBlack: false });
    expect(normalizeAppTheme('oled')).toEqual({ officialTheme: 'obsidian', oledBlack: true });
    expect(normalizeAppTheme('daylight')).toEqual({ officialTheme: 'daylight', oledBlack: false });
    expect(normalizeAppTheme('high-contrast')).toEqual({
      officialTheme: 'high-contrast',
      oledBlack: true,
    });
    expect(normalizeAppTheme('dark')).toEqual({ officialTheme: 'obsidian', oledBlack: false });
    expect(normalizeAppTheme('soft-dark')).toEqual({ officialTheme: 'obsidian', oledBlack: false });
    expect(normalizeAppTheme('light')).toEqual({ officialTheme: 'daylight', oledBlack: false });
  });

  it('manages client feature flags safely and supports runtime updates', () => {
    const store = useFeatureFlagStore.getState();
    expect(store.flags.v2_design_system).toBe(true);
    expect(store.flags.v2_home).toBe(true);
    expect(store.flags.v2_worldshell).toBe(true);
    expect(store.flags.v2_mediacard).toBe(true);
    expect(store.flags.v2_command_palette).toBe(true);

    store.applyFlagUpdate({ v2_home: false });
    expect(useFeatureFlagStore.getState().flags.v2_home).toBe(false);

    store.applyFlagUpdate({ v2_home: true });
    expect(useFeatureFlagStore.getState().flags.v2_home).toBe(true);
  });

  it('bounds ToastViewport stack and supports dismiss', () => {
    toast.info('One');
    toast.success('Two');
    toast.warn('Three');
    toast.error('Four');
    toast.info('Five');

    const items = useToastStore.getState().items;
    expect(items).toHaveLength(4);
    expect(items.map((i) => i.message)).toEqual(['Two', 'Three', 'Four', 'Five']);

    useToastStore.getState().dismiss(items[0].id);
    expect(useToastStore.getState().items).toHaveLength(3);
  });

  it('enforces Obsidian CSS tokens and zero raw rounded-2xl/3xl regressions', () => {
    const tokensCss = fs.readFileSync(path.join(ROOT, 'src/design-system/tokens.css'), 'utf8');
    expect(tokensCss).toContain('--radius-sm: 6px;');
    expect(tokensCss).toContain('--radius-md: 12px;');
    expect(tokensCss).toContain('--radius-lg: 20px;');
    expect(tokensCss).toContain('--radius-xl: 28px;');
    expect(tokensCss).toContain('body.rtv-video-playing .glass-panel');

    const reportMd = fs.readFileSync(path.join(ROOT, 'docs/audit/tokens-report.md'), 'utf8');
    expect(reportMd).toContain('| Ocurrencias `rounded-2xl` | **0** |');
    expect(reportMd).toContain('| Ocurrencias `rounded-3xl` | **0** |');
    expect(reportMd).toContain('| Ocurrencias `backdrop-blur*` | **3** |');
  });

  it('wires CommandSearch, WorldShell, world titles, and preloading (v2 shell real state)', () => {
    // El montaje real del palette de comandos es CommandSearchModal
    // (lazy-loaded en AppDiscoveryModalsGroup, montado por AppGlobalModalsLayer
    // vía AppWorkspaceModalsBridge). Los hosts GlobalesCommandPalette /
    // RiffanCommandPaletteHost quedaron como código muerto sin montar.
    // WorldSwitcher standalone tampoco se monta: el selector vive en el shell.
    const appSrc = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');
    expect(appSrc).toContain('<AppStatusToasts');

    const discoveryModalsSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/app/AppDiscoveryModalsGroup.tsx'),
      'utf8'
    );
    expect(discoveryModalsSrc).toContain('CommandSearchModal');

    const worldShellSrc = fs.readFileSync(path.join(ROOT, 'src/components/worlds/WorldShell.tsx'), 'utf8');
    expect(worldShellSrc).toContain('export const WorldShell');

    const appWorldsSrc = fs.readFileSync(path.join(ROOT, 'src/components/AppWorldsContent.tsx'), 'utf8');
    expect(appWorldsSrc).toContain('onPreloadWorld={preloadWorld}');
    expect(appWorldsSrc).toContain('<WorldShell');

    const routerSrc = fs.readFileSync(path.join(ROOT, 'src/hooks/useDeepLinkRouter.ts'), 'utf8');
    expect(routerSrc).toContain("music: 'RiffanTV · Música y radios'");
    expect(routerSrc).toContain("champions: 'RiffanTV · Champions MultiView'");
    expect(routerSrc).toContain("movistardazn: 'RiffanTV · Deportes Premium'");
  });
});
