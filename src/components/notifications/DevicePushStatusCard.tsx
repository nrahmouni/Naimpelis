import React, { useEffect, useState } from 'react';
import {
  Bell,
  BellOff,
  BellRing,
  CheckCircle2,
  ExternalLink,
  Send,
  Share,
  Smartphone,
} from 'lucide-react';
import type { AppLanguage, NotificationPreferences } from '../../types';
import { pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';
import {
  type OsNotificationPermission,
  detectPushPlatform,
} from '../../utils/webPushHelpers';
import {
  disableSystemPushNotifications,
  enableSystemPushNotifications,
  getNotificationPermissionState,
  sendServerOrLocalTestNotification,
} from '../../utils/webPushClient';
import { PrimaryButton, SecondaryButton } from '../ui/DesignSystem';

interface DevicePushStatusCardProps {
  lang: AppLanguage;
  userId?: string;
  friendCode?: string;
  preferences: NotificationPreferences;
  onUpdatePreferences: (patch: Partial<NotificationPreferences>) => void;
  onPushLocalItem?: (item: {
    category: 'system';
    title: string;
    body: string;
    forceOs?: boolean;
  }) => void;
}

export const DevicePushStatusCard: React.FC<DevicePushStatusCardProps> = ({
  lang,
  userId,
  friendCode,
  preferences,
  onUpdatePreferences,
  onPushLocalItem,
}) => {
  const [caps, setCaps] = useState(() => detectPushPlatform());
  const [permission, setPermission] = useState<OsNotificationPermission>(() =>
    getNotificationPermissionState()
  );
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const [feedback, setFeedback] = useState<{
    tone: 'ok' | 'warn' | 'err';
    text: string;
  } | null>(null);

  useEffect(() => {
    setCaps(detectPushPlatform());
    setPermission(getNotificationPermissionState());
  }, []);

  const platformBadge = caps.isIOS
    ? caps.isStandalone
      ? 'iOS · App PWA'
      : 'iPhone / iPad · Safari'
    : caps.isAndroid
      ? caps.isAndroidApkWebView
        ? 'Android · APK'
        : 'Android · Chrome / PWA'
      : pickLang(lang, { es: 'Escritorio / Web', ca: 'Escriptori / Web', en: 'Desktop / Web' });

  const handleEnablePush = async () => {
    if (busy) return;
    triggerHaptic('medium');
    setBusy(true);
    setFeedback(null);
    const res = await enableSystemPushNotifications({
      userId,
      friendCode,
      lang,
      preferences,
    });
    setPermission(res.permission);
    setBusy(false);

    if (res.ok) {
      onUpdatePreferences({ osPushEnabled: true });
      setFeedback({
        tone: 'ok',
        text: pickLang(lang, {
          es: 'Notificaciones activadas en este dispositivo.',
          ca: 'Notificacions activades en aquest dispositiu.',
          en: 'Notifications enabled on this device.',
        }),
      });
      return;
    }

    if (res.reason === 'requires_ios_homescreen') {
      setFeedback({
        tone: 'warn',
        text: pickLang(lang, {
          es: 'En iPhone/iPad primero añade RiffanTV a la pantalla de inicio desde Compartir.',
          ca: 'A iPhone/iPad primer afegeix RiffanTV a la pantalla d’inici.',
          en: 'On iPhone/iPad, add RiffanTV to Home Screen from Share first.',
        }),
      });
    } else if (res.reason === 'blocked_by_iframe') {
      setFeedback({
        tone: 'warn',
        text: pickLang(lang, {
          es: 'El navegador bloquea permisos dentro de vista previa. Ábrela en su propia pestaña.',
          ca: 'El navegador bloqueja permisos dins la vista prèvia. Obre-la en una pestanya pròpia.',
          en: 'Browser blocks notification prompts inside preview iframe. Open in a dedicated tab.',
        }),
      });
    } else if (res.reason === 'permission_denied') {
      setFeedback({
        tone: 'err',
        text: pickLang(lang, {
          es: 'Permiso denegado en el navegador. Actívalo en los ajustes del sitio.',
          ca: 'Permís denegat al navegador. Activa’l als ajustos del lloc.',
          en: 'Permission denied. Enable Notifications in site settings.',
        }),
      });
    } else {
      setFeedback({
        tone: 'warn',
        text: pickLang(lang, {
          es: 'No se pudo completar la suscripción push en este navegador.',
          ca: 'No s’ha pogut completar la subscripció push.',
          en: 'Could not complete push subscription in this browser.',
        }),
      });
    }
  };

  const handleTogglePausePush = async () => {
    triggerHaptic('light');
    const next = preferences.osPushEnabled === false;
    onUpdatePreferences({ osPushEnabled: next });
    if (!next) {
      await disableSystemPushNotifications();
      setFeedback({
        tone: 'warn',
        text: pickLang(lang, {
          es: 'Notificaciones del sistema pausadas en este dispositivo.',
          ca: 'Notificacions del sistema pausades en aquest dispositiu.',
          en: 'System notifications paused on this device.',
        }),
      });
    } else {
      await handleEnablePush();
    }
  };

  const handleSendTest = async () => {
    if (testing) return;
    triggerHaptic('medium');
    setTesting(true);
    setFeedback(null);
    const result = await sendServerOrLocalTestNotification(lang);
    setTesting(false);

    onPushLocalItem?.({
      category: 'system',
      title: pickLang(lang, {
        es: 'Prueba de notificación enviada',
        ca: 'Prova de notificació enviada',
        en: 'Test notification sent',
      }),
      body:
        result.deliveredVia === 'web-push'
          ? pickLang(lang, {
              es: 'Web Push enviado correctamente a tu dispositivo (Android / iOS).',
              ca: 'Web Push enviat correctament al teu dispositiu.',
              en: 'Web Push dispatched to your device.',
            })
          : result.deliveredVia === 'local-os'
            ? pickLang(lang, {
                es: 'Notificación nativa mostrada en tu dispositivo.',
                ca: 'Notificació nativa mostrada al teu dispositiu.',
                en: 'Native OS notification displayed.',
              })
            : pickLang(lang, {
                es: 'Aviso guardado en bandeja (activa permisos del sistema para alertas fuera de la app).',
                ca: 'Avís desat a la safata.',
                en: 'Saved in inbox (grant browser permission for background alerts).',
              }),
      forceOs: false,
    });

    setFeedback({
      tone: result.deliveredVia === 'in-app' ? 'warn' : 'ok',
      text:
        result.deliveredVia === 'web-push'
          ? pickLang(lang, {
              es: 'Push enviado al servicio nativo (FCM / Apple APNs).',
              ca: 'Push enviat al servei natiu.',
              en: 'Push delivered to native push service.',
            })
          : result.deliveredVia === 'local-os'
            ? pickLang(lang, {
                es: 'Notificación nativa lanzada en este dispositivo.',
                ca: 'Notificació nativa llançada.',
                en: 'Native notification shown.',
              })
            : pickLang(lang, {
                es: 'Aviso de prueba añadido a tu bandeja.',
                ca: 'Avís de prova afegit a la safata.',
                en: 'Test alert added to your inbox.',
              }),
    });
  };

  const isGrantedAndActive = permission === 'granted' && preferences.osPushEnabled !== false;

  return (
    <div
      data-testid="device-push-card"
      className="p-3.5 rounded-xl bg-white/[0.04] border border-white/[0.09] space-y-3"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-2.5 min-w-0">
          <div
            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border ${
              isGrantedAndActive
                ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-300'
                : 'bg-[var(--brand-primary)]/18 border-[var(--brand-primary)]/40 text-[#C4B5FD]'
            }`}
          >
            {isGrantedAndActive ? (
              <BellRing className="w-4.5 h-4.5" />
            ) : (
              <Smartphone className="w-4.5 h-4.5" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h4 className="text-xs font-bold text-white">
                {pickLang(lang, {
                  es: 'Notificaciones push (Android & iOS)',
                  ca: 'Notificacions push (Android & iOS)',
                  en: 'Push notifications (Android & iOS)',
                })}
              </h4>
              <span className="px-2 py-0.5 rounded-full bg-white/[0.07] border border-white/10 text-[10px] font-semibold text-zinc-300">
                {platformBadge}
              </span>
            </div>
            <p className="text-[11px] text-zinc-400 mt-0.5 leading-snug">
              {isGrantedAndActive
                ? pickLang(lang, {
                    es: 'Recibirás invitaciones de sala, goles y estrenos incluso con la app cerrada.',
                    ca: 'Rebràs invitacions, gols i estrenes fins i tot amb l’app tancada.',
                    en: 'Receive party invites, match alerts and updates even when closed.',
                  })
                : pickLang(lang, {
                    es: 'Activa avisos nativos en Android Chrome/Edge y iPhone/iPad (PWA).',
                    ca: 'Activa avisos natius a Android i iPhone/iPad (PWA).',
                    en: 'Enable native alerts on Android Chrome/Edge and iPhone/iPad PWA.',
                  })}
            </p>
          </div>
        </div>
      </div>

      {/* Case 1: Apple iOS Safari browser (must install to Home Screen first for Web Push 16.4+) */}
      {caps.requiresHomeScreenInstall ? (
        <div
          data-testid="ios-homescreen-push-guide"
          className="p-3 rounded-lg bg-[#0D1018] border border-amber-400/30 space-y-2 text-xs text-zinc-200"
        >
          <div className="flex items-center gap-2 font-bold text-amber-300">
            <Share className="w-4 h-4 shrink-0" />
            <span>
              {pickLang(lang, {
                es: 'Paso obligatorio en iPhone / iPad (Apple iOS)',
                ca: 'Pas obligatori a iPhone / iPad (Apple iOS)',
                en: 'Required step on iPhone / iPad (Apple iOS)',
              })}
            </span>
          </div>
          <ol className="space-y-1 text-[11px] text-zinc-300 list-decimal list-inside leading-relaxed">
            <li>
              {pickLang(lang, {
                es: 'Pulsa Compartir (icono cuadrado con ↑) en Safari.',
                ca: 'Prem Compartir (icona amb ↑) a Safari.',
                en: 'Tap Share (↑) in Safari toolbar.',
              })}
            </li>
            <li>
              {pickLang(lang, {
                es: 'Elige «Añadir a pantalla de inicio» y confirma «Añadir».',
                ca: 'Tria «Afegir a la pantalla d’inici» i confirma.',
                en: 'Select "Add to Home Screen" and tap "Add".',
              })}
            </li>
            <li>
              {pickLang(lang, {
                es: 'Abre RiffanTV desde tu pantalla de inicio y pulsa Activar.',
                ca: 'Obre RiffanTV des de la pantalla d’inici i prem Activar.',
                en: 'Launch RiffanTV from your Home Screen and tap Enable.',
              })}
            </li>
          </ol>
        </div>
      ) : permission === 'denied' ? (
        <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-[11px] text-rose-200 space-y-1">
          <p className="font-bold">
            {pickLang(lang, {
              es: 'Permiso bloqueado en este dispositivo',
              ca: 'Permís bloquejat en aquest dispositiu',
              en: 'Permission blocked on this device',
            })}
          </p>
          <p className="text-rose-200/85 leading-relaxed">
            {caps.isIOS
              ? pickLang(lang, {
                  es: 'Ve a Ajustes de iOS → RiffanTV → Notificaciones → Permitir notificaciones.',
                  ca: 'Ves a Ajustos d’iOS → RiffanTV → Notificacions → Permetre.',
                  en: 'Open iOS Settings → RiffanTV → Notifications → Allow Notifications.',
                })
              : pickLang(lang, {
                  es: 'Pulsa el icono del candado junto a la URL → Permisos → Notificaciones → Permitir.',
                  ca: 'Prem el cadenat a la barra d’adreces → Notificacions → Permetre.',
                  en: 'Tap the lock icon in your browser bar → Permissions → Notifications → Allow.',
                })}
          </p>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          {!isGrantedAndActive ? (
            <PrimaryButton
              data-testid="enable-push-btn"
              onClick={() => void handleEnablePush()}
              disabled={busy}
            >
              <Bell className="w-4 h-4" />
              <span>
                {busy
                  ? pickLang(lang, { es: 'Activando...', ca: 'Activant...', en: 'Enabling...' })
                  : permission === 'granted'
                    ? pickLang(lang, {
                        es: 'Reanudar notificaciones',
                        ca: 'Reprendre notificacions',
                        en: 'Resume notifications',
                      })
                    : pickLang(lang, {
                        es: 'Activar notificaciones',
                        ca: 'Activar notificacions',
                        en: 'Enable notifications',
                      })}
              </span>
            </PrimaryButton>
          ) : (
            <>
              <span className="inline-flex items-center gap-1.5 min-h-10 px-3 rounded-xl bg-emerald-500/15 border border-emerald-400/30 text-xs font-bold text-emerald-300">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>
                  {pickLang(lang, { es: 'Activas', ca: 'Actives', en: 'Active' })}
                </span>
              </span>
              <SecondaryButton
                data-testid="push-test-btn"
                onClick={() => void handleSendTest()}
                disabled={testing}
              >
                <Send className="w-3.5 h-3.5" />
                <span>
                  {testing
                    ? pickLang(lang, { es: 'Enviando...', ca: 'Enviant...', en: 'Sending...' })
                    : pickLang(lang, {
                        es: 'Probar aviso',
                        ca: 'Provar avís',
                        en: 'Test alert',
                      })}
                </span>
              </SecondaryButton>
              <SecondaryButton
                data-testid="pause-push-btn"
                onClick={() => void handleTogglePausePush()}
              >
                <BellOff className="w-3.5 h-3.5" />
                <span>
                  {pickLang(lang, { es: 'Pausar', ca: 'Pausar', en: 'Pause' })}
                </span>
              </SecondaryButton>
            </>
          )}
        </div>
      )}

      {caps.isInAppIframe && (
        <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-white/[0.04] border border-white/10 text-[11px] text-zinc-300">
          <span>
            {pickLang(lang, {
              es: 'Vista previa embebida: para permisos push abre la app en su pestaña.',
              ca: 'Vista prèvia incrustada: obre l’app en la seva pestanya.',
              en: 'Embedded preview: open in its own tab for OS push permissions.',
            })}
          </span>
          <a
            href={typeof window !== 'undefined' ? window.location.href : '/'}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-bold text-[#C4B5FD] hover:underline shrink-0"
          >
            <span>{pickLang(lang, { es: 'Abrir', ca: 'Obrir', en: 'Open' })}</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      )}

      {feedback && (
        <p
          data-testid="device-push-feedback"
          className={`text-[11px] font-medium px-1 ${
            feedback.tone === 'ok'
              ? 'text-emerald-300'
              : feedback.tone === 'err'
                ? 'text-rose-300'
                : 'text-amber-300'
          }`}
        >
          {feedback.text}
        </p>
      )}
    </div>
  );
};
