import React from 'react';
import { requestLocalAuthModal, type User as FirebaseUser } from '../firebase';
import type { AppLanguage } from '../types';
import { pickLang } from '../utils/i18n';
import { triggerHaptic } from '../utils/haptics';
import { BottomSheet } from './ui/DesignSystem';
import { HardDrive, LogIn, ShieldCheck } from 'lucide-react';
import { isDefaultAdminEmail, isOwnerFullAccessEmail } from '../shared/adminAccess';
import {
  RiffanBellIcon,
  RiffanBookmarkIcon,
  RiffanCastIcon,
  RiffanChevronRightIcon,
  RiffanContinueWatchingIcon,
  RiffanDownloadIcon,
  RiffanLogoutIcon,
  RiffanSettingsGearIcon,
  RiffanUserIcon,
  RiffanUsersIcon,
  RiffanYouTubeIcon,
} from './ui/RiffanIcons';

interface AvatarMenuSheetProps {
  isOpen: boolean;
  onClose: () => void;
  lang: AppLanguage;
  displayName: string;
  avatar: string;
  color: string;
  authUser: FirebaseUser | null;
  unreadNotificationsCount: number;
  hasConnectedSmartTv: boolean;
  onOpenProfile: () => void;
  onOpenContinueWatching: () => void;
  onOpenSaved: () => void;
  onOpenNotifications: () => void;
  onOpenFriends: () => void;
  onOpenSmartTv: () => void;
  onOpenYouTube: () => void;
  onOpenDrive?: () => void;
  onOpenSettings: () => void;
  onOpenInstallApp?: () => void;
  onOpenAdminConsole?: () => void;
  inRoom?: boolean;
  sessionMode?: 'solo' | 'party';
  roomName?: string;
  onUpgradeSoloToParty?: () => void;
  onLeaveRoom?: () => void;
  onSignOut?: () => void | Promise<void>;
}

interface MenuEntry {
  id: string;
  iconEl: React.ReactNode;
  label: string;
  onClick: () => void;
  badge?: React.ReactNode;
}

export const AvatarMenuSheet: React.FC<AvatarMenuSheetProps> = ({
  isOpen,
  onClose,
  lang,
  displayName,
  color,
  authUser,
  unreadNotificationsCount,
  hasConnectedSmartTv,
  onOpenProfile,
  onOpenContinueWatching,
  onOpenSaved,
  onOpenNotifications,
  onOpenFriends,
  onOpenSmartTv,
  onOpenYouTube,
  onOpenDrive,
  onOpenSettings,
  onOpenInstallApp,
  onOpenAdminConsole,
  inRoom = false,
  sessionMode = 'party',
  roomName,
  onUpgradeSoloToParty,
  onLeaveRoom,
  onSignOut,
}) => {
  const runAction = (fn: () => void) => {
    triggerHaptic('light');
    onClose();
    fn();
  };

  const neutralBadge = (text: string) => (
    <span className="px-2 py-0.5 rounded-md bg-white/[0.08] text-[#C2C6D4] text-xs font-medium">
      {text}
    </span>
  );

  // T-16: 5 structured groups with uniform visual styling
  const groups: Array<{ id: string; title: string; items: MenuEntry[] }> = [
    {
      id: 'account',
      title: pickLang(lang, { es: 'Cuenta', ca: 'Compte', en: 'Account' }),
      items: [
        {
          id: 'profile',
          iconEl: <RiffanUserIcon size={20} animate="hover" className="shrink-0" />,
          label: pickLang(lang, { es: 'Perfil y apariencia', ca: 'Perfil i aparença', en: 'Profile & appearance' }),
          onClick: onOpenProfile,
        },
        {
          id: 'settings',
          iconEl: <RiffanSettingsGearIcon size={20} animate="hover" className="shrink-0" />,
          label: pickLang(lang, { es: 'Ajustes', ca: 'Ajustos', en: 'Settings' }),
          onClick: onOpenSettings,
        },
      ],
    },
    {
      id: 'content',
      title: pickLang(lang, { es: 'Contenido', ca: 'Contingut', en: 'Content' }),
      items: [
        {
          id: 'continue',
          iconEl: <RiffanContinueWatchingIcon size={20} animate="hover" className="shrink-0" />,
          label: pickLang(lang, { es: 'Seguir viendo', ca: 'Seguir veient', en: 'Continue watching' }),
          onClick: onOpenContinueWatching,
        },
        {
          id: 'saved',
          iconEl: <RiffanBookmarkIcon size={20} animate="hover" className="shrink-0" />,
          label: pickLang(lang, { es: 'Mi lista', ca: 'La meva llista', en: 'My list' }),
          onClick: onOpenSaved,
        },
      ],
    },
    {
      id: 'social',
      title: pickLang(lang, { es: 'Social', ca: 'Social', en: 'Social' }),
      items: [
        {
          id: 'friends',
          iconEl: <RiffanUsersIcon size={20} animate="hover" className="shrink-0" />,
          label: pickLang(lang, { es: 'Amigos e invitaciones', ca: 'Amics i invitacions', en: 'Friends & invites' }),
          onClick: onOpenFriends,
        },
        {
          id: 'notifications',
          iconEl: (
            <RiffanBellIcon
              size={20}
              animate={unreadNotificationsCount > 0 ? 'always' : 'hover'}
              className="shrink-0"
            />
          ),
          label: pickLang(lang, { es: 'Notificaciones', ca: 'Notificacions', en: 'Notifications' }),
          onClick: onOpenNotifications,
          badge:
            unreadNotificationsCount > 0 ? (
              <span className="min-w-6 h-6 px-1.5 rounded-full bg-[var(--brand-primary)] text-white text-xs font-bold flex items-center justify-center tabular-nums">
                {unreadNotificationsCount > 99 ? '99+' : unreadNotificationsCount}
              </span>
            ) : null,
        },
      ],
    },
    {
      id: 'devices',
      title: pickLang(lang, { es: 'Dispositivos', ca: 'Dispositius', en: 'Devices' }),
      items: [
        {
          id: 'tv',
          iconEl: <RiffanCastIcon size={20} animate="hover" className="shrink-0" />,
          label: pickLang(lang, { es: 'Enviar a TV', ca: 'Enviar a TV', en: 'Send to TV' }),
          onClick: onOpenSmartTv,
          badge: hasConnectedSmartTv ? (
            <span className="w-2.5 h-2.5 rounded-full bg-[var(--semantic-win)]" />
          ) : null,
        },
        ...(onOpenInstallApp
          ? [
              {
                id: 'install-app',
                iconEl: <RiffanDownloadIcon size={20} animate="hover" className="shrink-0 text-zinc-200" />,
                label: pickLang(lang, {
                  es: 'Instalar aplicación',
                  ca: 'Instal·lar aplicació',
                  en: 'Install app',
                }),
                onClick: onOpenInstallApp,
                badge: neutralBadge('App'),
              },
            ]
          : []),
      ],
    },
    {
      id: 'services',
      title: pickLang(lang, { es: 'Servicios', ca: 'Serveis', en: 'Services' }),
      items: [
        {
          id: 'youtube',
          iconEl: <RiffanYouTubeIcon size={20} animate="hover" className="shrink-0" />,
          label: 'YouTube',
          onClick: onOpenYouTube,
        },
        ...(onOpenDrive && isOwnerFullAccessEmail(authUser?.email)
          ? [
              {
                id: 'google-drive',
                iconEl: <HardDrive className="w-5 h-5 text-zinc-300 shrink-0" />,
                label: pickLang(lang, {
                  es: 'Mi Drive y resúmenes',
                  ca: 'El meu Drive i resums',
                  en: 'My Drive & recaps',
                }),
                onClick: onOpenDrive,
                badge: neutralBadge('Drive'),
              },
            ]
          : []),
        ...(onOpenAdminConsole && isDefaultAdminEmail(authUser?.email)
          ? [
              {
                id: 'admin-console',
                iconEl: <ShieldCheck className="w-5 h-5 text-zinc-300 shrink-0" />,
                label: pickLang(lang, {
                  es: 'Panel de administración',
                  ca: 'Panell d’administració',
                  en: 'Admin console',
                }),
                onClick: onOpenAdminConsole,
                badge: neutralBadge('Admin'),
              },
            ]
          : []),
      ],
    },
  ];

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={onClose}
      lang={lang}
      title={displayName || pickLang(lang, { es: 'Tu cuenta', ca: 'El teu compte', en: 'Account' })}
      subtitle={
        authUser?.email ||
        pickLang(lang, {
          es: 'Cuenta, listas y dispositivos',
          ca: 'Compte, llistes i dispositius',
          en: 'Account, lists & devices',
        })
      }
      maxWidth="sm:max-w-md"
    >
      <div className="space-y-4 pb-2">
        {/* Profile Header + Clear Guest CTA (T-16) */}
        <div className="rounded-xl bg-white/[0.03] border border-white/[0.07] p-3.5 space-y-3">
          <div className="flex items-center gap-3">
            <div
              className="w-12 h-12 rounded-xl flex items-center justify-center text-base font-bold text-white shrink-0 border border-white/15"
              style={{ backgroundColor: color || '#7C3AED' }}
            >
              {authUser?.photoURL ? (
                <img
                  src={authUser.photoURL}
                  alt={displayName}
                  className="w-full h-full object-cover rounded-xl"
                />
              ) : (
                (() => {
                  const words = (displayName || 'U').trim().split(/\s+/).filter(Boolean);
                  return words.length >= 2
                    ? `${words[0][0]}${words[1][0]}`.toUpperCase()
                    : (displayName || 'U').trim().slice(0, 2).toUpperCase();
                })()
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-white break-words leading-snug">{displayName}</p>
              <p className="text-[13px] text-[#C2C6D4] break-words">
                {authUser
                  ? authUser.email || pickLang(lang, { es: 'Sesión iniciada', ca: 'Sessió iniciada', en: 'Signed in' })
                  : pickLang(lang, { es: 'Perfil invitado · Guardado en este dispositivo', ca: 'Perfil convidat · Desat en aquest dispositiu', en: 'Guest profile · Saved on this device' })}
              </p>
            </div>
          </div>

          {!authUser && (
            <div className="flex items-center gap-2 pt-0.5">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  onClose();
                  void requestLocalAuthModal('login');
                }}
                className="flex-1 min-h-11 px-3.5 rounded-xl bg-white hover:bg-zinc-200 text-zinc-950 text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                <LogIn className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{pickLang(lang, { es: 'Iniciar sesión', ca: 'Iniciar sessió', en: 'Sign in' })}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  onClose();
                  void requestLocalAuthModal('register');
                }}
                className="min-h-11 px-3.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-sm font-semibold text-white cursor-pointer transition-colors"
              >
                {pickLang(lang, { es: 'Crear cuenta', ca: 'Crear compte', en: 'Sign up' })}
              </button>
            </div>
          )}
        </div>

        {/* 5 Categorized Groups */}
        <nav className="space-y-4" aria-label={pickLang(lang, { es: 'Opciones de cuenta', ca: 'Opcions de compte', en: 'Account options' })}>
          {groups
            .filter((g) => g.items.length > 0)
            .map((group) => (
              <div key={group.id} className="space-y-1">
                <p className="px-2 text-xs font-semibold uppercase tracking-[0.06em] text-[#A1A6B8]">
                  {group.title}
                </p>
                <div className="space-y-1">
                  {group.items.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => runAction(item.onClick)}
                      className="group w-full min-h-12 px-3.5 rounded-xl bg-white/[0.03] hover:bg-white/[0.08] border border-transparent hover:border-white/[0.08] flex items-center justify-between gap-3 text-left cursor-pointer active:scale-[0.99] transition-all duration-150"
                    >
                      <span className="flex items-center gap-3 min-w-0">
                        {item.iconEl}
                        <span className="text-sm font-semibold text-white break-words leading-snug">
                          {item.label}
                        </span>
                      </span>
                      <span className="flex items-center gap-2 shrink-0">
                        {item.badge}
                        <RiffanChevronRightIcon size={16} animate="hover" className="opacity-70" />
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            ))}
        </nav>

        {((sessionMode === 'solo' && onUpgradeSoloToParty) || (inRoom && onLeaveRoom) || (onLeaveRoom && sessionMode === 'solo') || (authUser && onSignOut)) && (
          <div className="pt-3 border-t border-white/[0.08] space-y-2">
            {sessionMode === 'solo' && onUpgradeSoloToParty && (
              <button
                type="button"
                onClick={() => runAction(onUpgradeSoloToParty)}
                className="w-full min-h-11 px-3.5 rounded-xl bg-[var(--brand-primary)]/18 hover:bg-[var(--brand-primary)]/28 border border-[#8B5CF6]/45 flex items-center justify-between gap-3 text-left cursor-pointer active:scale-[0.99] transition-all duration-150"
              >
                <span className="flex items-center gap-3 min-w-0">
                  <RiffanUsersIcon size={16} animate="hover" className="shrink-0" />
                  <span className="text-sm font-semibold text-white break-words leading-snug">
                    {pickLang(lang, {
                      es: 'Ver en compañía',
                      ca: 'Veure en companyia',
                      en: 'Watch together',
                    })}
                  </span>
                </span>
              </button>
            )}
            {onLeaveRoom && (inRoom || sessionMode === 'solo') && (
              <button
                type="button"
                onClick={() => runAction(onLeaveRoom)}
                className="w-full min-h-11 px-3.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/25 flex items-center justify-between gap-3 text-left cursor-pointer active:scale-[0.99] transition-all duration-150"
              >
                <span className="flex items-center gap-3 min-w-0">
                  <RiffanLogoutIcon size={16} animate="hover" className="shrink-0" />
                  <span className="text-sm font-semibold text-rose-200 break-words leading-snug">
                    {sessionMode === 'solo'
                      ? pickLang(lang, {
                          es: 'Volver a Inicio',
                          ca: 'Tornar a l’Inici',
                          en: 'Back to Home',
                        })
                      : pickLang(lang, {
                          es: `Salir de la sala${roomName ? ` (${roomName})` : ''}`,
                          ca: `Sortir de la sala${roomName ? ` (${roomName})` : ''}`,
                          en: `Leave room${roomName ? ` (${roomName})` : ''}`,
                        })}
                  </span>
                </span>
              </button>
            )}
            {authUser && onSignOut && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  onClose();
                  void onSignOut();
                }}
                className="w-full min-h-11 px-3.5 rounded-xl bg-white/[0.03] hover:bg-white/[0.08] border border-white/[0.08] flex items-center gap-3 text-left cursor-pointer active:scale-[0.99] transition-all duration-150"
              >
                <RiffanLogoutIcon size={16} animate="hover" className="shrink-0" />
                <span className="text-sm font-semibold text-zinc-300 break-words">
                  {pickLang(lang, { es: 'Cerrar sesión', ca: 'Tancar sessió', en: 'Sign out' })}
                </span>
              </button>
            )}
          </div>
        )}
      </div>
    </BottomSheet>
  );
};
