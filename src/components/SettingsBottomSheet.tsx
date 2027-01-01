import React, { useEffect, useRef, useState } from 'react';
import type { User } from '../firebase';
import {
  Cloud,
  Download,
  LogIn,
  LogOut,
  Monitor,
  Palette,
  Settings,
  Smartphone,
  Tv,
  ChevronRight,
  ChevronDown,
  QrCode,
  KeyRound,
  Disc3,
  Globe,
  Radio,
  Bell,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import type { AppLanguage } from '../types';
import { pickLang } from '../utils/i18n';
import { triggerHaptic } from '../utils/haptics';
import { usePWAInstall } from '../utils/usePWAInstall';
import { buildTvPairingUrl } from '../utils/shortLink';
import type { EffectiveViewMode } from './MobileViewportGuard';
import { BottomSheet, SecondaryButton, StandardInput } from './ui/DesignSystem';
import { PWAInstallOptionsSheet } from './PWAInstallPrompt';
import { useAppStore } from '../store/useAppStore';
import { useMusicStore } from '../store/useMusicStore';
import { ForceOfflineSettingsControl } from './settings/ForceOfflineSettingsControl';
import { getNotificationPermissionState } from '../utils/webPushClient';
import { detectPushPlatform } from '../utils/webPushHelpers';
import { lazyWithRetry } from '../utils/lazyWithRetry';

const SamsungTizenExportModal = lazyWithRetry(() =>
  import('./samsung/SamsungTizenExportModal').then((m) => ({ default: m.SamsungTizenExportModal }))
);
const LgWebOsExportModal = lazyWithRetry(() =>
  import('./webos/LgWebOsExportModal').then((m) => ({ default: m.LgWebOsExportModal }))
);
const SpainVpnGatewayModal = lazyWithRetry(() =>
  import('./settings/SpainVpnGatewayModal').then((m) => ({ default: m.SpainVpnGatewayModal }))
);

interface SettingsBottomSheetProps {
  isOpen: boolean;
  onClose: () => void;
  lang: AppLanguage;
  onChangeLang: (lang: AppLanguage) => void;
  effectiveView: EffectiveViewMode;
  onToggleViewMode: () => void;
  authUser: User | null;
  authLoading: boolean;
  onSignIn: () => void | Promise<void>;
  onSignOut: () => void | Promise<void>;
  hasConnectedSmartTv?: boolean;
  onOpenSmartTv?: () => void;
  onOpenTvPairLobby?: () => void;
  roomId?: string;
  onClaimTvCode?: (code: string) => void | Promise<void>;
  onLeaveRoom?: () => void;
  onOpenDesignSystem?: () => void;
  onOpenLinkDevice?: () => void;
  onOpenNotifications?: () => void;
  onPlayChannelById?: (channelId: 'tdt-antena3' | 'tdt-lasexta') => void | Promise<void>;
}

export const SettingsBottomSheet: React.FC<SettingsBottomSheetProps> = ({
  isOpen,
  onClose,
  lang,
  onChangeLang,
  effectiveView,
  onToggleViewMode,
  authUser,
  authLoading,
  onSignIn,
  onSignOut,
  hasConnectedSmartTv = false,
  onOpenSmartTv,
  onOpenTvPairLobby,
  roomId,
  onClaimTvCode,
  onLeaveRoom,
  onOpenDesignSystem,
  onOpenLinkDevice,
  onOpenNotifications,
  onPlayChannelById,
}) => {
  const pushCaps = detectPushPlatform();
  const pushPerm = getNotificationPermissionState();
  const isVerifiedAccount = Boolean(authUser && !authUser.isAnonymous);
  const { isIOS, isAndroid } = usePWAInstall();
  const [settingsSection, setSettingsSection] = useState<'account'|'preferences'|'music'|'tv'|'install'>('account');
  const settingsContentRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (!isOpen) setSettingsSection('account'); }, [isOpen]);
  const [installSheetOpen, setInstallSheetOpen] = useState(false);
  const [samsungExportOpen, setSamsungExportOpen] = useState(false);
  const [webOsExportOpen, setWebOsExportOpen] = useState(false);
  const [vpnGatewayOpen, setVpnGatewayOpen] = useState(false);
  const [tvAdvancedOpen, setTvAdvancedOpen] = useState(false);
  const [tvCode, setTvCode] = useState('');
  const authNotice = useAppStore((s) => s.authNotice);
  const autoplaySimilar = useMusicStore((s) => s.autoplaySimilar);
  const setAutoplaySimilar = useMusicStore((s) => s.setAutoplaySimilar);
  const setShowImportModal = useMusicStore((s) => s.setShowImportModal);
  const tasteProfile = useMusicStore((s) => s.tasteProfile);
  const importedTasteCount =
    tasteProfile.favoriteArtists.length + tasteProfile.favoriteGenres.length;

  const tvUrl = roomId
    ? `${buildTvPairingUrl()}?room=${encodeURIComponent(roomId)}`
    : buildTvPairingUrl();

  const rowClass =
    'rtv-setting-row w-full min-h-14 px-4 py-3 rounded-xl bg-[#121218] hover:bg-[#1a1a22] flex items-center justify-between gap-3 text-left transition-colors';

  return (
    <>
      <BottomSheet
        isOpen={isOpen}
        onClose={onClose}
        lang={lang}
        maxWidth="sm:max-w-2xl"
        icon={<Settings className="w-5 h-5" />}
        title={pickLang(lang, { es: 'Ajustes', ca: 'Ajustos', en: 'Settings' })}
        subtitle={pickLang(lang, {
          es: 'Cuenta, preferencias, TV e instalación',
          ca: 'Compte, preferències, TV i instal·lació',
          en: 'Account, preferences, TV & install',
        })}
      >
        <div className="rtv-settings-layout">
          <nav className="rtv-settings-nav" aria-label={pickLang(lang,{es:'Categorías de ajustes',ca:'Categories d’ajustos',en:'Settings categories'})}>
            {([
              {id:'account',icon:Cloud,label:pickLang(lang,{es:'Cuenta',ca:'Compte',en:'Account'})},
              {id:'preferences',icon:Palette,label:pickLang(lang,{es:'Preferencias',ca:'Preferències',en:'Preferences'})},
              {id:'music',icon:Disc3,label:pickLang(lang,{es:'Música',ca:'Música',en:'Music'})},
              {id:'tv',icon:Tv,label:'TV'},
              {id:'install',icon:Download,label:pickLang(lang,{es:'Instalación',ca:'Instal·lació',en:'Install'})},
            ] as const).map(({id,icon:Icon,label})=><button type="button" key={id} aria-pressed={settingsSection===id} onClick={()=>{setSettingsSection(id);settingsContentRef.current?.scrollIntoView({block:'nearest'});}}><Icon size={20} aria-hidden="true"/><span>{label}</span></button>)}
          </nav>
          <div className="rtv-settings-content space-y-4" ref={settingsContentRef}>
          {/* Cuenta */}
          <section hidden={settingsSection !== 'account'} className="space-y-2">
            <h4 className="text-base font-semibold text-[var(--text-primary)] px-1">
              {pickLang(lang, { es: 'Cuenta', ca: 'Compte', en: 'Account' })}
            </h4>
            <div className={rowClass}>
              <div className="flex items-center gap-3 min-w-0">
                <Cloud
                  className={`w-5 h-5 shrink-0 ${
                    isVerifiedAccount ? 'text-[var(--semantic-win)]' : 'text-[var(--brand-glow)]'
                  }`}
                />
                <div className="min-w-0">
                  <div className="text-sm font-bold text-white leading-snug break-words">
                    {isVerifiedAccount
                      ? authUser?.displayName || authUser?.email || 'Google'
                      : pickLang(lang, {
                          es: 'Sincronizar con Google',
                          ca: 'Sincronitzar amb Google',
                          en: 'Sync with Google',
                        })}
                  </div>
                  <div className="text-xs text-zinc-400 leading-snug break-words">
                    {isVerifiedAccount
                      ? authUser?.email ||
                        pickLang(lang, {
                          es: 'Cuenta vinculada',
                          ca: 'Compte vinculat',
                          en: 'Account linked',
                        })
                      : pickLang(lang, {
                          es: 'Guarda historial, listas y salas',
                          ca: 'Desa historial, llistes i sales',
                          en: 'Save history, lists & rooms',
                        })}
                  </div>
                </div>
              </div>

              {!isVerifiedAccount && (
                <SecondaryButton
                  onClick={() => {
                    triggerHaptic('medium');
                    void onSignIn();
                  }}
                  loading={authLoading}
                  className="!min-h-11 !px-3.5 shrink-0"
                >
                  <LogIn className="w-4 h-4 text-[var(--brand-glow)]" />
                  <span>
                    {pickLang(lang, {
                      es: 'Conectar',
                      ca: 'Connectar',
                      en: 'Connect',
                    })}
                  </span>
                </SecondaryButton>
              )}
            </div>
            {onOpenLinkDevice && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  onClose();
                  onOpenLinkDevice();
                }}
                className={`${rowClass} cursor-pointer active:scale-95`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <KeyRound className="w-4 h-4 text-[var(--brand-glow)] shrink-0" />
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-white">
                      {isVerifiedAccount
                        ? pickLang(lang, {
                            es: 'Vincular otro dispositivo',
                            ca: 'Vincular un altre dispositiu',
                            en: 'Link another device',
                          })
                        : pickLang(lang, {
                            es: 'Vincular con código de 6 dígitos',
                            ca: 'Vincular amb codi de 6 dígits',
                            en: 'Link with 6-character code',
                          })}
                    </span>
                    <span className="block text-xs text-zinc-400">
                      {isVerifiedAccount
                        ? pickLang(lang, {
                            es: 'Generar código temporal para APK o TV',
                            ca: 'Generar codi temporal per APK o TV',
                            en: 'Generate temporary code for APK or TV',
                          })
                        : pickLang(lang, {
                            es: 'Conecta tu cuenta desde otro móvil o PC',
                            ca: 'Connecta el teu compte des d’un altre dispositiu',
                            en: 'Connect your account from another device',
                          })}
                    </span>
                  </span>
                </span>
                <ChevronRight className="w-4 h-4 text-zinc-400 shrink-0" />
              </button>
            )}
            {!isVerifiedAccount && authNotice && (
              <p className="rounded-xl bg-[#121218] px-3.5 py-2.5 text-xs leading-relaxed text-zinc-300">
                {authNotice}
              </p>
            )}
          </section>

          {/* Preferencias */}
          <section hidden={settingsSection !== 'preferences'} className="space-y-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-400 px-1">
              {pickLang(lang, {
                es: 'Preferencias',
                ca: 'Preferències',
                en: 'Preferences',
              })}
            </h4>

            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                onToggleViewMode();
              }}
              className={`${rowClass} cursor-pointer active:scale-95`}
            >
              <span className="flex items-center gap-3 min-w-0">
                {effectiveView === 'desktop' ? (
                  <Smartphone className="w-5 h-5 text-[var(--brand-glow)] shrink-0" />
                ) : (
                  <Monitor className="w-5 h-5 text-[var(--brand-glow)] shrink-0" />
                )}
                <span className="min-w-0">
                  <span className="block text-sm font-bold text-white">
                    {effectiveView === 'desktop'
                      ? pickLang(lang, {
                          es: 'Vista móvil',
                          ca: 'Vista mòbil',
                          en: 'Mobile view',
                        })
                      : pickLang(lang, {
                          es: 'Vista PC',
                          ca: 'Vista PC',
                          en: 'Desktop view',
                        })}
                  </span>
                  <span className="block text-xs text-zinc-400">
                    {effectiveView === 'desktop'
                      ? pickLang(lang, {
                          es: 'Cambiar al diseño vertical táctil',
                          ca: 'Canviar al disseny vertical tàctil',
                          en: 'Switch to portrait touch layout',
                        })
                      : pickLang(lang, {
                          es: 'Cambiar al diseño panorámico de escritorio',
                          ca: 'Canviar al disseny panoràmic d’escriptori',
                          en: 'Switch to desktop wide layout',
                        })}
                  </span>
                </span>
              </span>
              <ChevronRight className="w-4 h-4 text-zinc-400 shrink-0" />
            </button>

            <ForceOfflineSettingsControl lang={lang} rowClass={rowClass} />

            {/* Language Selector */}
            <div className="pt-2 border-t border-white/[0.04] space-y-1.5">
              <span className="block text-[11px] font-medium text-zinc-400 px-1">
                {pickLang(lang, {
                  es: 'Idioma de la interfaz',
                  ca: 'Idioma de la interfície',
                  en: 'Interface language',
                  rif: "Tutlayt n l'interface",
                  zh: '界面语言',
                })}
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {[
                  { id: 'es', label: 'Español' },
                  { id: 'ca', label: 'Català' },
                  { id: 'en', label: 'English' },
                  { id: 'rif', label: 'Tarifit' },
                  { id: 'zh', label: '中文' },
                ].map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    aria-pressed={lang === l.id}
                    onClick={() => {
                      triggerHaptic('light');
                      onChangeLang(l.id as AppLanguage);
                    }}
                    className={`min-h-11 px-2 rounded-xl text-sm font-semibold cursor-pointer active:scale-95 transition-all ${
                      lang === l.id
                        ? 'rtv-cta-primary'
                        : 'bg-[#121218] hover:bg-[#1a1a22] text-zinc-300 hover:text-white'
                    }`}
                  >
                    {l.label}
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* Riffan Music · Gustos y Radio Autoplay */}
          <section hidden={settingsSection !== 'music'} className="space-y-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-400 px-1">
              {pickLang(lang, {
                es: 'Riffan Music · Gustos y Radio',
                ca: 'Riffan Music · Gustos i Ràdio',
                en: 'Riffan Music · Taste & Radio',
              })}
            </h4>

            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                onClose();
                setShowImportModal(true);
              }}
              className={`${rowClass} cursor-pointer active:scale-95`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Disc3 className="w-5 h-5 text-[#60A5FA] shrink-0" />
                <span className="min-w-0">
                  <span className="block text-sm font-bold text-white">
                    {pickLang(lang, {
                      es: 'Importar Spotify / YouTube Music',
                      ca: 'Importar Spotify / YouTube Music',
                      en: 'Import Spotify / YouTube Music',
                    })}
                  </span>
                  <span className="block text-xs text-zinc-400">
                    {importedTasteCount > 0
                      ? pickLang(lang, {
                          es: `${importedTasteCount} artistas y géneros guardados · Actualizar gustos`,
                          ca: `${importedTasteCount} artistes i gèneres desats · Actualitzar`,
                          en: `${importedTasteCount} saved artists & genres · Update taste`,
                        })
                      : pickLang(lang, {
                          es: 'Trae tus playlists, canciones y gustos musicales',
                          ca: 'Porta les teves llistes, cançons i gustos musicals',
                          en: 'Bring your playlists, liked songs & music taste',
                        })}
                  </span>
                </span>
              </span>
              <ChevronRight className="w-4 h-4 text-zinc-400 shrink-0" />
            </button>

            <button
              type="button"
              role="switch"
              aria-checked={autoplaySimilar}
              onClick={() => {
                triggerHaptic('light');
                setAutoplaySimilar(!autoplaySimilar);
              }}
              className={`${rowClass} cursor-pointer active:scale-[0.99]`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Radio className={`w-5 h-5 shrink-0 ${autoplaySimilar ? 'text-[#3B82F6]' : 'text-zinc-400'}`} />
                <span className="min-w-0">
                  <span className="block text-sm font-bold text-white">
                    {pickLang(lang, {
                      es: 'Autoplay por género similar',
                      ca: 'Autoplay per gènere similar',
                      en: 'Similar genre autoplay',
                    })}
                  </span>
                  <span className="block text-xs text-zinc-400">
                    {pickLang(lang, {
                      es: 'Al acabar la canción sigue con temas del mismo estilo',
                      ca: 'En acabar la cançó segueix amb temes del mateix estil',
                      en: 'Automatically plays related tracks in the same style',
                    })}
                  </span>
                </span>
              </span>
              <span aria-hidden="true" className="rtv-motion-switch-track" style={{"--rtv-switch-on":"#30D158"} as React.CSSProperties}><span className="rtv-motion-switch-thumb"/></span>
            </button>
          </section>

          {/* TV */}
          <section hidden={settingsSection !== 'tv'} className="space-y-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-400 px-1">
              TV
            </h4>

            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                if (onOpenSmartTv) {
                  onClose();
                  onOpenSmartTv();
                } else if (onOpenTvPairLobby) {
                  onClose();
                  onOpenTvPairLobby();
                } else {
                  setTvAdvancedOpen((v) => !v);
                }
              }}
              className={`${rowClass} cursor-pointer active:scale-95`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Tv className="w-5 h-5 text-[var(--brand-glow)] shrink-0" />
                <span className="min-w-0">
                  <span className="block text-sm font-bold text-white">
                    {pickLang(lang, {
                      es: 'Enviar a TV',
                      ca: 'Enviar a TV',
                      en: 'Cast to TV',
                    })}
                  </span>
                  <span className="block text-xs text-zinc-400">
                    {hasConnectedSmartTv
                      ? pickLang(lang, {
                          es: 'Mando disponible · conectado',
                          ca: 'Comandament disponible · connectat',
                          en: 'Remote ready · connected',
                        })
                      : 'Chromecast / AirPlay / Smart View'}
                  </span>
                </span>
              </span>
              <ChevronRight className="w-4 h-4 text-zinc-400 shrink-0" />
            </button>

            <div className="rounded-xl bg-[#121218] overflow-hidden">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  setTvAdvancedOpen((v) => !v);
                }}
                aria-expanded={tvAdvancedOpen}
                className="w-full min-h-12 px-4 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-white/[0.04]"
              >
                <span className="flex items-center gap-3 text-sm font-semibold text-white">
                  <QrCode className="w-4 h-4 text-[var(--brand-glow)]" />
                  <span>
                    {pickLang(lang, {
                      es: 'Vincular con código',
                      ca: 'Vincular amb codi',
                      en: 'Pair with code',
                    })}
                  </span>
                </span>
                <ChevronDown
                  className={`w-4 h-4 text-zinc-400 transition-transform duration-150 ${
                    tvAdvancedOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {tvAdvancedOpen && (
                <div className="px-4 pb-4 pt-2 border-t border-white/[0.06] space-y-3">
                  {onClaimTvCode && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const clean = tvCode.replace(/\D/g, '').slice(0, 4);
                        if (clean.length === 4) {
                          triggerHaptic('medium');
                          void onClaimTvCode(clean);
                          setTvCode('');
                        }
                      }}
                      className="flex gap-2"
                    >
                      <StandardInput
                        value={tvCode}
                        onChange={(e) =>
                          setTvCode(e.target.value.replace(/\D/g, '').slice(0, 4))
                        }
                        placeholder="0000"
                        inputMode="numeric"
                        maxLength={4}
                        className="text-center font-mono text-base tracking-[0.35em] font-bold"
                      />
                      <SecondaryButton
                        type="submit"
                        disabled={tvCode.length !== 4}
                      >
                        {pickLang(lang, { es: 'Vincular', ca: 'Vincular', en: 'Pair' })}
                      </SecondaryButton>
                    </form>
                  )}

                  {tvUrl && (
                    <div className="flex flex-col items-center gap-2 pt-1">
                      <div className="p-2.5 rounded-lg bg-white">
                        <QRCodeSVG value={tvUrl} size={120} level="M" includeMargin={false} />
                      </div>
                      <span className="text-xs text-zinc-400">
                        {pickLang(lang, {
                          es: 'Escanea desde tu televisor',
                          ca: 'Escaneja des del teu televisor',
                          en: 'Scan from your TV',
                        })}
                      </span>
                    </div>
                  )}

                  {onOpenTvPairLobby && (
                    <SecondaryButton
                      fullWidth
                      onClick={() => {
                        onClose();
                        onOpenTvPairLobby();
                      }}
                    >
                      <Tv className="w-4 h-4 text-[var(--brand-glow)]" />
                      <span>
                        {pickLang(lang, {
                          es: 'Usar esta pantalla como TV',
                          ca: 'Usar aquesta pantalla com a TV',
                          en: 'Use this screen as TV',
                        })}
                      </span>
                    </SecondaryButton>
                  )}
                </div>
              )}
            </div>
          </section>

          {settingsSection === "preferences" && onOpenNotifications && (
            <section className="space-y-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-400 px-1">
                {pickLang(lang, {
                  es: 'Notificaciones Push (Android & iOS)',
                  ca: 'Notificacions Push (Android & iOS)',
                  en: 'Push Notifications (Android & iOS)',
                })}
              </h4>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  onClose();
                  onOpenNotifications();
                }}
                className={`${rowClass} cursor-pointer active:scale-95`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Bell
                    className={`w-5 h-5 shrink-0 ${
                      pushPerm === 'granted' ? 'text-emerald-400' : 'text-[var(--brand-glow)]'
                    }`}
                  />
                  <span className="min-w-0">
                    <span className="block text-sm font-bold text-white">
                      {pickLang(lang, {
                        es: 'Alertas en Android e iPhone / iPad',
                        ca: 'Alertes a Android i iPhone / iPad',
                        en: 'Alerts on Android & iPhone / iPad',
                      })}
                    </span>
                    <span className="block text-xs text-zinc-400">
                      {pushPerm === 'granted'
                        ? pickLang(lang, {
                            es: 'Activas en este dispositivo · Toca para probar o ajustar',
                            ca: 'Actives en aquest dispositiu',
                            en: 'Active on this device · Tap to test or configure',
                          })
                        : pushCaps.requiresHomeScreenInstall
                          ? pickLang(lang, {
                              es: 'iOS Safari: añade la app a tu pantalla de inicio para activarlas',
                              ca: 'iOS Safari: afegeix l’app a la pantalla d’inici',
                              en: 'iOS Safari: add app to Home Screen to enable',
                            })
                          : pickLang(lang, {
                              es: 'Activar invitaciones de sala, goles y avisos en segundo plano',
                              ca: 'Activar invitacions, gols i avisos',
                              en: 'Enable room invites, match goals & background alerts',
                            })}
                    </span>
                  </span>
                </span>
                <ChevronRight className="w-4 h-4 text-zinc-400 shrink-0" />
              </button>
            </section>
          )}

          {/* Instalar la app */}
          <section hidden={settingsSection !== 'install'} className="space-y-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-400 px-1">
              {pickLang(lang, {
                es: 'Instalar la app',
                ca: 'Instal·lar l’app',
                en: 'Install app',
              })}
            </h4>
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                setInstallSheetOpen(true);
              }}
              className={`${rowClass} cursor-pointer active:scale-95`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Download className="w-5 h-5 text-[var(--brand-glow)] shrink-0" />
                <span className="min-w-0">
                  <span className="block text-sm font-bold text-white">
                    {pickLang(lang, {
                      es: 'Instalar RiffanTV',
                      ca: 'Instal·lar RiffanTV',
                      en: 'Install RiffanTV',
                    })}
                  </span>
                  <span className="block text-xs text-zinc-400">
                    Android APK, iPhone Safari, Chrome PWA, Google TV, Samsung / LG
                  </span>
                </span>
              </span>
              <ChevronRight className="w-4 h-4 text-zinc-400 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                setSamsungExportOpen(true);
              }}
              className={`${rowClass} cursor-pointer active:scale-95`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Tv className="w-5 h-5 text-[var(--semantic-win)] shrink-0" />
                <span className="min-w-0">
                  <span className="block text-sm font-bold text-white">
                    {pickLang(lang, {
                      es: 'Exportar App Samsung TV (.wgt)',
                      ca: 'Exportar App Samsung TV (.wgt)',
                      en: 'Export Samsung TV App (.wgt)',
                    })}
                  </span>
                  <span className="block text-xs text-zinc-400">
                    {pickLang(lang, {
                      es: 'Empaquetar .wgt desde el navegador + guía /samsung',
                      ca: 'Empaquetar .wgt des del navegador + guia /samsung',
                      en: 'Package .wgt in browser + /samsung guide',
                    })}
                  </span>
                </span>
              </span>
              <ChevronRight className="w-4 h-4 text-zinc-400 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                setWebOsExportOpen(true);
              }}
              className={`${rowClass} cursor-pointer active:scale-95`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Tv className="w-5 h-5 text-[var(--brand-glow)] shrink-0" />
                <span className="min-w-0">
                  <span className="block text-sm font-bold text-white">
                    {pickLang(lang, {
                      es: 'Exportar App LG webOS TV (.ipk)',
                      ca: 'Exportar App LG webOS TV (.ipk)',
                      en: 'Export LG webOS TV App (.ipk)',
                    })}
                  </span>
                  <span className="block text-xs text-zinc-400">
                    {pickLang(lang, {
                      es: 'Para LG antiguas (webOS 3–5) y nuevas (6–24+) · guía /webos',
                      ca: 'Per a LG antigues (webOS 3–5) i noves (6–24+) · guia /webos',
                      en: 'For old (webOS 3–5) & new (6–24+) LG TVs · /webos guide',
                    })}
                  </span>
                </span>
              </span>
              <ChevronRight className="w-4 h-4 text-zinc-400 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                setVpnGatewayOpen(true);
              }}
              className={`${rowClass} cursor-pointer active:scale-95`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Globe className="w-5 h-5 text-[var(--semantic-win)] shrink-0" />
                <span className="min-w-0">
                  <span className="block text-sm font-bold text-white">
                    {pickLang(lang, {
                      es: 'Salida España · VPN Gateway',
                      ca: 'Sortida Espanya · VPN Gateway',
                      en: 'Spain Exit · VPN Gateway',
                    })}
                  </span>
                  <span className="block text-xs text-zinc-400">
                    {pickLang(lang, {
                      es: 'Geo-IP España para Antena 3, laSexta y todos los dispositivos + Urban VPN',
                      ca: 'Geo-IP Espanya per a Antena 3, laSexta i tots els dispositius + Urban VPN',
                      en: 'Spain Geo-IP for Antena 3, laSexta & all devices + Urban VPN',
                    })}
                  </span>
                </span>
              </span>
              <ChevronRight className="w-4 h-4 text-zinc-400 shrink-0" />
            </button>

            {onOpenDesignSystem && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  onClose();
                  onOpenDesignSystem();
                }}
                className={`${rowClass} cursor-pointer active:scale-[0.98]`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Palette className="w-5 h-5 text-zinc-400 shrink-0" />
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-zinc-200">
                      {pickLang(lang, {
                        es: 'Acerca de · Design System',
                        ca: 'Quant a · Design System',
                        en: 'About · Design System',
                      })}
                    </span>
                    <span className="block text-xs text-zinc-400">
                      {pickLang(lang, {
                        es: 'Identidad visual, logos y recursos',
                        ca: 'Identitat visual, logos i recursos',
                        en: 'Visual identity, logos & assets',
                      })}
                    </span>
                  </span>
                </span>
                <ChevronRight className="w-4 h-4 text-zinc-400 shrink-0" />
              </button>
            )}

            {/* #100 (auditoría 100 puntos): acceso directo a la descarga del
                informe completo de revisión, corrección y mejora desde la UI. */}
            <a
              href="/api/audit/100-points"
              download="auditoria-riffantv-100-puntos.md"
              onClick={() => triggerHaptic('light')}
              className={`${rowClass} cursor-pointer active:scale-[0.98]`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Download className="w-5 h-5 text-zinc-400 shrink-0" />
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-zinc-200">
                    {pickLang(lang, {
                      es: 'Auditoría · 100 puntos de mejora',
                      ca: 'Auditoria · 100 punts de millora',
                      en: 'Audit · 100 improvement points',
                    })}
                  </span>
                  <span className="block text-xs text-zinc-400">
                    {pickLang(lang, {
                      es: 'Descargar informe completo (Markdown) · TDT, música, APK, seguridad',
                      ca: 'Baixar informe complet (Markdown) · TDT, música, APK, seguretat',
                      en: 'Download the full report (Markdown) · TDT, music, APK, security',
                    })}
                  </span>
                </span>
              </span>
              <ChevronRight className="w-4 h-4 text-zinc-400 shrink-0" />
            </a>
          </section>

          {/* Cerrar sesión */}
          {settingsSection === "account" && (isVerifiedAccount || onLeaveRoom) && (
            <div className="pt-2 border-t border-white/[0.06] space-y-2">
              {isVerifiedAccount && (
                <SecondaryButton
                  fullWidth
                  onClick={() => {
                    triggerHaptic('light');
                    void onSignOut();
                    onClose();
                  }}
                >
                  <LogOut className="w-4 h-4 text-zinc-300" />
                  <span>
                    {pickLang(lang, {
                      es: 'Cerrar sesión',
                      ca: 'Tancar sessió',
                      en: 'Sign out',
                    })}
                  </span>
                </SecondaryButton>
              )}
              {onLeaveRoom && (
                <SecondaryButton
                  fullWidth
                  onClick={() => {
                    triggerHaptic('light');
                    onClose();
                    onLeaveRoom();
                  }}
                >
                  <LogOut className="w-4 h-4 text-zinc-400" />
                  <span>
                    {pickLang(lang, {
                      es: 'Cambiar de perfil o acceso',
                      ca: 'Canviar de perfil o accés',
                      en: 'Switch profile or access',
                    })}
                  </span>
                </SecondaryButton>
              )}
            </div>
          )}
          </div>
        </div>
      </BottomSheet>

      <PWAInstallOptionsSheet
        isOpen={installSheetOpen}
        onClose={() => setInstallSheetOpen(false)}
        lang={lang}
        isIOS={isIOS}
        isAndroid={isAndroid}
      />

      {samsungExportOpen && (
        <React.Suspense fallback={null}>
          <SamsungTizenExportModal
            isOpen={samsungExportOpen}
            onClose={() => setSamsungExportOpen(false)}
            lang={lang}
            onOpenSamsungPage={() => {
              onClose();
              if (typeof window !== 'undefined') {
                window.setTimeout(() => {
                  window.history.pushState({}, '', '/samsung');
                  window.dispatchEvent(new PopStateEvent('popstate'));
                }, 25);
              }
            }}
          />
        </React.Suspense>
      )}

      {webOsExportOpen && (
        <React.Suspense fallback={null}>
          <LgWebOsExportModal
            isOpen={webOsExportOpen}
            onClose={() => setWebOsExportOpen(false)}
            lang={lang}
            onOpenWebOsPage={() => {
              onClose();
              if (typeof window !== 'undefined') {
                window.setTimeout(() => {
                  window.history.pushState({}, '', '/webos');
                  window.dispatchEvent(new PopStateEvent('popstate'));
                }, 25);
              }
            }}
          />
        </React.Suspense>
      )}

      {vpnGatewayOpen && (
        <React.Suspense fallback={null}>
          <SpainVpnGatewayModal
            isOpen={vpnGatewayOpen}
            onClose={() => setVpnGatewayOpen(false)}
            lang={lang}
            onPlayChannelById={
              onPlayChannelById
                ? async (channelId) => {
                    onClose();
                    await onPlayChannelById(channelId);
                  }
                : undefined
            }
          />
        </React.Suspense>
      )}
    </>
  );
};
