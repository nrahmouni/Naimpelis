import React, { useEffect, useState } from 'react';
import type { User } from '../../firebase';
import {
  Cloud,
  LogIn,
  LogOut,
  Monitor,
  Palette,
  RefreshCw,
  Scale,
  Smartphone,
  Sparkles,
} from 'lucide-react';
import type { AppLanguage, AppTheme } from '../../types';
import { triggerHaptic } from '../../utils/haptics';
import {
  checkRemoteAppVersion,
  clearStaleCachesAndReload,
  CLIENT_APP_VERSION,
  formatAppVersionLabel,
} from '../../utils/versionSync';
import { EffectiveViewMode } from '../MobileViewportGuard';
import { PWAInstallButton } from '../PWAInstallPrompt';
import { useThemeStore } from '../../store/useThemeStore';
import { FlagBadgeSvg, type FlagCode } from '../ui/LanguageBadge';
import { pickLang } from '../../utils/i18n';

interface ProfileAccountSettingsCardProps {
  lang: AppLanguage;
  onChangeLang?: (lang: AppLanguage) => void;
  onOpenLegalModal?: () => void;
  onOpenDesignSystem?: () => void;
  authUser: User | null;
  authLoading: boolean;
  displayName: string;
  watchHistoryCount: number;
  watchlistCount: number;
  favoriteChannelsCount: number;
  effectiveView: EffectiveViewMode;
  onToggleViewMode: () => void;
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onUpdateDisplayName: (newName: string) => void;
  onClose: () => void;
}

export const ProfileAccountSettingsCard: React.FC<ProfileAccountSettingsCardProps> = ({
  lang,
  onChangeLang,
  onOpenLegalModal,
  onOpenDesignSystem,
  authUser,
  authLoading,
  displayName,
  watchHistoryCount,
  watchlistCount,
  favoriteChannelsCount,
  effectiveView,
  onToggleViewMode,
  onSignIn,
  onSignOut,
  onUpdateDisplayName,
  onClose,
}) => {
  const theme = useThemeStore((s) => s.theme);
  const setTheme = useThemeStore((s) => s.setTheme);
  const density = useThemeStore((s) => s.density);
  const setDensity = useThemeStore((s) => s.setDensity);
  const liteMode = useThemeStore((s) => s.liteMode);
  const setLiteMode = useThemeStore((s) => s.setLiteMode);
  const [draftName, setDraftName] = useState(displayName);
  const [savedNameFeedback, setSavedNameFeedback] = useState(false);
  const [updateCheckStatus, setUpdateCheckStatus] = useState<'idle' | 'checking' | 'up-to-date' | 'deferred' | 'offline'>('idle');
  const [remoteUpdateVer, setRemoteUpdateVer] = useState<string | null>(null);

  useEffect(() => {
    setDraftName(displayName);
  }, [displayName]);

  const handleSaveName = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draftName.trim();
    if (!trimmed) return;
    triggerHaptic('success');
    onUpdateDisplayName(trimmed.slice(0, 24));
    setSavedNameFeedback(true);
    setTimeout(() => setSavedNameFeedback(false), 1800);
  };

  return (
    <div className="rounded-lg bg-white/[0.04] nc-specular-surface border border-white/[0.08] p-4 space-y-4">
      <form onSubmit={handleSaveName} className="space-y-2">
        <label className="block text-xs font-medium text-zinc-400">
          {pickLang(lang, {
            es: 'Tu nombre visible en sala',
            ca: 'El teu nom visible a la sala',
            en: 'Display name',
          })}
        </label>
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={draftName}
            onChange={(e) => setDraftName(e.target.value)}
            maxLength={24}
            className="flex-1 min-w-0 h-11 px-3.5 rounded-xl bg-[var(--bg-elevated)] border border-white/12 focus:border-[var(--brand-primary)] text-base sm:text-xs text-white outline-none"
          />
          <button
            type="submit"
            className="h-11 px-4 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/12 text-xs font-semibold text-white shrink-0 cursor-pointer"
          >
            {savedNameFeedback
              ? pickLang(lang, { es: 'Guardado', ca: 'Desat', en: 'Saved' })
              : pickLang(lang, { es: 'Guardar', ca: 'Desar', en: 'Save' })}
          </button>
        </div>
      </form>

      {/* View Mode Toggle + PWA Install */}
      <div className="pt-3 border-t border-white/[0.06] space-y-2.5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="text-xs font-medium text-white">
              {pickLang(lang, {
                es: 'Vista de la aplicación',
                ca: "Vista de l'aplicació",
                en: 'Application view',
              })}
            </div>
            <div className="text-[11px] text-zinc-400">
              {effectiveView === 'desktop'
                ? pickLang(lang, {
                    es: 'Actualmente en modo Escritorio',
                    ca: "Actualment en mode d'Escriptori",
                    en: 'Currently in Desktop mode',
                  })
                : pickLang(lang, {
                    es: 'Actualmente en modo Móvil',
                    ca: 'Actualment en mode Mòbil',
                    en: 'Currently in Mobile mode',
                  })}
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              onToggleViewMode();
            }}
            className="min-h-[40px] px-3.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-xs font-semibold text-white flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            {effectiveView === 'desktop' ? (
              <>
                <Smartphone className="w-3.5 h-3.5 text-zinc-300" />
                <span>
                  {pickLang(lang, {
                    es: 'Ver como móvil',
                    ca: 'Veure com a mòbil',
                    en: 'Mobile view',
                  })}
                </span>
              </>
            ) : (
              <>
                <Monitor className="w-3.5 h-3.5 text-zinc-300" />
                <span>
                  {pickLang(lang, {
                    es: 'Ver como PC',
                    ca: 'Veure com a PC',
                    en: 'Desktop view',
                  })}
                </span>
              </>
            )}
          </button>
        </div>

        <div className="flex items-center justify-end">
          <PWAInstallButton lang={lang} />
        </div>
      </div>

      {/* Theme, Density, Lite Mode & Language Preferences */}
      <div className="pt-3 border-t border-white/[0.06] space-y-3">
        <div className="flex items-center gap-1.5 text-xs font-medium text-white">
          <Palette className="w-4 h-4 text-[var(--brand-glow)]" />
          <span>
            {pickLang(lang, {
              es: 'Apariencia, Rendimiento e Idioma',
              ca: 'Aparença, Rendiment i Idioma',
              en: 'Appearance, Performance & Language',
            })}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
          {(
            [
              {
                id: 'obsidian',
                label: pickLang(lang, { es: 'Obsidian', ca: 'Obsidian', en: 'Obsidian', rif: 'Obsidian', zh: '黑曜石 Obsidian' }),
              },
              {
                id: 'oled',
                label: pickLang(lang, { es: 'Obsidian OLED', ca: 'Obsidian OLED', en: 'Obsidian OLED', rif: 'Aberkan OLED', zh: 'OLED 纯黑' }),
              },
              {
                id: 'daylight',
                label: pickLang(lang, { es: 'Daylight', ca: 'Daylight', en: 'Daylight', rif: 'Mod Acemlal', zh: '日间 Daylight' }),
              },
              {
                id: 'high-contrast',
                label: pickLang(lang, { es: 'Alto Contraste', ca: 'Alt Contrast', en: 'High Contrast', rif: 'Kontrast Ameqqran', zh: '高对比度' }),
              },
            ] as { id: AppTheme; label: string }[]
          ).map((opt) => {
            const isSelected =
              theme === opt.id ||
              (opt.id === 'obsidian' && (theme === 'dark' || theme === 'soft-dark')) ||
              (opt.id === 'daylight' && theme === 'light');
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  setTheme(opt.id);
                }}
                className={`min-h-9 px-2.5 rounded-[var(--radius-md)] text-[11px] font-semibold border cursor-pointer transition-colors ${
                  isSelected
                    ? 'bg-[var(--brand-primary)] text-white border-[var(--brand-glow)]/50'
                    : 'bg-[var(--bg-elevated)] hover:bg-white/[0.1] border-[var(--border-subtle)] text-[var(--text-secondary)]'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            {(['comfortable', 'compact'] as const).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDensity(d)}
                className={`min-h-8 px-2.5 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                  density === d
                    ? 'bg-[var(--brand-primary)] text-white border-[var(--brand-primary)]'
                    : 'bg-[var(--bg-elevated)] border-white/[0.08] text-zinc-300'
                }`}
              >
                {d === 'comfortable'
                  ? pickLang(lang, { es: 'Cómoda', ca: 'Còmoda', en: 'Comfortable', rif: 'Yewseɛ', zh: '宽松' })
                  : pickLang(lang, { es: 'Compacta', ca: 'Compacta', en: 'Compact', rif: 'Ameẓyan', zh: '紧凑' })}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setLiteMode(!liteMode)}
              className={`min-h-8 px-2.5 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                liteMode
                  ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200'
                  : 'bg-[var(--bg-elevated)] border-white/[0.08] text-zinc-300'
              }`}
            >
              {pickLang(lang, {
                es: liteMode ? 'Lite: ON' : 'Lite: OFF',
                ca: liteMode ? 'Lite: ON' : 'Lite: OFF',
                en: liteMode ? 'Lite: ON' : 'Lite: OFF',
                rif: liteMode ? 'Afessas: Yexdem' : 'Afessas: Yensa',
                zh: liteMode ? '极速: 开启' : '极速: 关闭',
              })}
            </button>
          </div>
        </div>

        {/* 5-Language Switcher */}
        {onChangeLang && (
          <div className="pt-2 border-t border-white/[0.04] space-y-1.5">
            <span className="block text-[11px] font-medium text-zinc-400">
              {pickLang(lang, {
                es: 'Idioma de la interfaz',
                ca: 'Idioma de la interfície',
                en: 'Interface language',
                rif: "Tutlayt n l'interface",
                zh: '界面语言',
              })}
            </span>
            <div className="grid grid-cols-5 gap-1.5">
              {[
                { id: 'es', flag: 'es' as FlagCode, label: 'ES', title: 'Español' },
                { id: 'ca', flag: 'ca' as FlagCode, label: 'CA', title: 'Català' },
                { id: 'en', flag: 'en' as FlagCode, label: 'EN', title: 'English' },
                { id: 'rif', flag: 'rif' as FlagCode, label: 'RIF', title: 'Tarifit' },
                { id: 'zh', flag: 'zh' as FlagCode, label: '中文', title: '中文' },
              ].map((l) => (
                <button
                  key={l.id}
                  type="button"
                  title={l.title}
                  aria-label={l.title}
                  onClick={() => {
                    triggerHaptic('light');
                    onChangeLang(l.id as AppLanguage);
                  }}
                  className={`min-h-10 px-1.5 rounded-xl text-[11px] font-semibold border cursor-pointer transition-colors flex items-center justify-center gap-1.5 ${
                    lang === l.id
                      ? 'bg-[var(--brand-primary)] text-white border-[#A970FF]/70 shadow-[0_4px_12px_rgba(145,70,255,0.35)]'
                      : 'bg-[var(--bg-elevated)] hover:bg-white/[0.1] border-white/[0.08] text-zinc-300'
                  }`}
                >
                  <FlagBadgeSvg code={l.flag} className="w-4 h-3 shrink-0" />
                  <span>{l.label}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Stats Snapshot + Design System / GDPR links */}
        <div className="p-2.5 rounded-xl bg-white/[0.03] border border-white/[0.07] flex items-center justify-between gap-2 text-[11px] text-zinc-300">
          <span>
            {pickLang(lang, {
              es: `🎬 ${watchHistoryCount} vistos · ♥ ${watchlistCount} guardados · ⭐ ${favoriteChannelsCount} canales`,
              ca: `🎬 ${watchHistoryCount} vistos · ♥ ${watchlistCount} desats · ⭐ ${favoriteChannelsCount} canals`,
              en: `🎬 ${watchHistoryCount} watched · ♥ ${watchlistCount} saved · ⭐ ${favoriteChannelsCount} channels`,
              rif: `🎬 ${watchHistoryCount} txzared · ♥ ${watchlistCount} iḥefḍen · ⭐ ${favoriteChannelsCount} lkanalat`,
              zh: `🎬 已看 ${watchHistoryCount} · ♥ 收藏 ${watchlistCount} · ⭐ 频道 ${favoriteChannelsCount}`,
            })}
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            {onOpenDesignSystem && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenDesignSystem();
                }}
                className="p-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 cursor-pointer"
                title={pickLang(lang, {
                  es: 'Sistema de diseño y tokens',
                  ca: 'Sistema de disseny i tokens',
                  en: 'Design System & Tokens',
                })}
                aria-label={pickLang(lang, {
                  es: 'Sistema de diseño y tokens',
                  ca: 'Sistema de disseny i tokens',
                  en: 'Design System & Tokens',
                })}
              >
                <Sparkles className="w-3.5 h-3.5" />
              </button>
            )}
            {onOpenLegalModal && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenLegalModal();
                }}
                className="p-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 cursor-pointer"
                title={pickLang(lang, {
                  es: 'Privacidad y RGPD',
                  ca: 'Privacitat i RGPD',
                  en: 'Privacy & GDPR',
                })}
                aria-label={pickLang(lang, {
                  es: 'Privacidad y RGPD',
                  ca: 'Privacitat i RGPD',
                  en: 'Privacy & GDPR',
                })}
              >
                <Scale className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Self-Hosted Account Sync */}
      <div className="pt-3 border-t border-white/[0.06] space-y-2.5">
        <div className="flex items-center gap-2 text-xs font-medium text-white">
          <Cloud className={`w-4 h-4 ${authUser ? 'text-[var(--semantic-win)]' : 'text-zinc-400'}`} />
          <span>
            {authUser
              ? pickLang(lang, {
                  es: `Cuenta conectada (${authUser.email || authUser.displayName})`,
                  ca: `Compte connectat (${authUser.email || authUser.displayName})`,
                  en: `Account connected (${authUser.email || authUser.displayName})`,
                })
              : pickLang(lang, {
                  es: 'Cuenta y sincronización local',
                  ca: 'Compte i sincronització local',
                  en: 'Account & Server Sync',
                })}
          </span>
        </div>
        {!authLoading &&
          (authUser ? (
            <button
              type="button"
              onClick={async () => {
                triggerHaptic('light');
                await onSignOut();
                onClose();
              }}
              className="w-full min-h-[42px] px-4 rounded-xl bg-white/[0.05] hover:bg-rose-500/20 border border-white/10 text-xs font-semibold text-zinc-200 hover:text-rose-200 flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>
                {pickLang(lang, {
                  es: 'Cerrar sesión',
                  ca: 'Tancar sessió',
                  en: 'Sign out',
                })}
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={async () => {
                triggerHaptic('medium');
                await onSignIn();
              }}
              className="w-full min-h-[42px] px-4 rounded-xl bg-[var(--brand-primary)] hover:bg-[#772CE8] text-xs font-semibold text-white flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>
                {pickLang(lang, {
                  es: 'Iniciar sesión / Crear cuenta',
                  ca: 'Iniciar sessió / Crear compte',
                  en: 'Sign in / Create account',
                })}
              </span>
            </button>
          ))}
      </div>
      {/* App Version & Stable Auto-Update Control */}
      <div className="pt-3 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[11px] font-mono tabular-nums text-zinc-300 flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" aria-hidden="true" />
            <span>{formatAppVersionLabel(CLIENT_APP_VERSION)}</span>
            <span className="px-1.5 py-0.5 rounded bg-white/[0.06] text-[10px] font-sans font-semibold text-zinc-400">
              {pickLang(lang, { es: 'Estable', ca: 'Estable', en: 'Stable' })}
            </span>
          </div>
          {updateCheckStatus === 'up-to-date' && (
            <p className="text-[11px] text-emerald-400/90 mt-0.5">
              {pickLang(lang, {
                es: 'Estás en la última versión estable.',
                ca: "Estàs a l'última versió estable.",
                en: 'You are on the latest stable release.',
              })}
            </p>
          )}
          {updateCheckStatus === 'deferred' && remoteUpdateVer && (
            <p className="text-[11px] text-[#C4B5FD] mt-0.5">
              {pickLang(lang, {
                es: `Nueva versión v${remoteUpdateVer.replace(/^v/i, '')} disponible.`,
                ca: `Nova versió v${remoteUpdateVer.replace(/^v/i, '')} disponible.`,
                en: `New version v${remoteUpdateVer.replace(/^v/i, '')} available.`,
              })}
            </p>
          )}
          {updateCheckStatus === 'offline' && (
            <p className="text-[11px] text-zinc-500 mt-0.5">
              {pickLang(lang, {
                es: 'No se pudo comprobar en este momento.',
                ca: "No s'ha pogut comprovar ara mateix.",
                en: 'Unable to check right now.',
              })}
            </p>
          )}
        </div>

        <button
          type="button"
          disabled={updateCheckStatus === 'checking'}
          onClick={async () => {
            triggerHaptic('light');
            if (updateCheckStatus === 'deferred') {
              await clearStaleCachesAndReload({ force: true, bypassCooldown: true });
              return;
            }
            setUpdateCheckStatus('checking');
            const res = await checkRemoteAppVersion({ manualCheck: true });
            if (res.status === 'deferred') {
              setRemoteUpdateVer(res.remoteVersion || null);
              setUpdateCheckStatus('deferred');
            } else if (res.status === 'offline') {
              setUpdateCheckStatus('offline');
            } else if (res.status === 'up-to-date') {
              setUpdateCheckStatus('up-to-date');
            }
          }}
          className="min-h-9 px-3 rounded-xl bg-white/[0.05] hover:bg-white/[0.11] border border-white/10 text-[11px] font-semibold text-zinc-200 hover:text-white inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 transition-colors"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${updateCheckStatus === 'checking' ? 'animate-spin' : ''}`} />
          <span>
            {updateCheckStatus === 'checking'
              ? pickLang(lang, { es: 'Comprobando...', ca: 'Comprovant...', en: 'Checking...' })
              : updateCheckStatus === 'deferred'
              ? pickLang(lang, { es: 'Aplicar ahora', ca: 'Aplicar ara', en: 'Apply now' })
              : pickLang(lang, { es: 'Comprobar actualización', ca: 'Comprovar actualització', en: 'Check updates' })}
          </span>
        </button>
      </div>
    </div>
  );
};
