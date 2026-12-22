/**
 * @module RbtvWorldView
 * @description Clean, native RBTV+ football matchboard inside RiffanTV Sports.
 * - Shows exclusively the dynamic football schedule (`sportType=1`).
 * - Hides technical "Fuentes" and "Herramientas" tabs and removes duplicate
 *   Champions / full-schedule buttons.
 * - Moves "Abrir RBTV+ APK" into a discreet overflow menu (`⋮`).
 */
import React, { useEffect, useRef, useState } from 'react';
import { ExternalLink, MoreVertical } from 'lucide-react';
import type {
  AppLanguage,
  FavoriteChannelItem,
  MultiScreenSourceInput,
  SpanishTdtChannel,
  SportsMatch,
} from '../../types';
import { pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';
import { RiffanSubBrandLockup } from '../ui/RiffanIcons';
import { RbtvLiveFeedBoard } from './RbtvLiveFeedBoard';

export type RbtvSubTab = 'live' | 'vault' | 'decoder';

interface RbtvWorldViewProps {
  lang: AppLanguage;
  externalSearchQuery?: string;
  activeVideoRawUrl?: string;
  isChannelFavorited?: (favId: string) => boolean;
  onToggleChannelFavorite?: (entry: Omit<FavoriteChannelItem, 'addedAt'>) => void;
  onPlaySportsMatch: (match: SportsMatch, channelIndex: number) => void;
  onPlayTdtChannel: (channel: SpanishTdtChannel, signalIndex?: number) => void;
  onPlaySecondaryChannel?: (opts: MultiScreenSourceInput) => void;
  onOpenMatchBoard?: () => void;
  onOpenUefaHub?: () => void;
  onPlayCustomUrl?: (url: string) => void;
}

export const RbtvWorldView: React.FC<RbtvWorldViewProps> = ({
  lang,
  externalSearchQuery = '',
  onPlaySportsMatch,
  onPlaySecondaryChannel,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (ev: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(ev.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  return (
    <div className="w-full space-y-4">
      <header className="rounded-2xl bg-[#0A0A0F] border border-white/[0.08] px-4 py-3.5 sm:px-5 sm:py-4 flex items-center justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <div className="flex items-center gap-2 min-w-0">
            <h2 className="text-sm sm:text-base font-display font-extrabold tracking-tight text-white truncate">
              {pickLang(lang, {
                es: 'En directo',
                ca: 'En directe',
                en: 'Live',
                zh: '直播中',
                rif: 'Srid',
              })}
            </h2>
            <span aria-hidden="true" className="text-zinc-600 text-xs">·</span>
            <RiffanSubBrandLockup brand="rbtv" size="sm" className="opacity-85 shrink-0" />
          </div>
          <p className="text-xs sm:text-[13px] text-[#B4B9C8] truncate">
            {pickLang(lang, {
              es: 'Cartelera dinámica multideporte en directo y próximos eventos',
              ca: 'Cartellera dinàmica multiesport en directe i propers esdeveniments',
              en: 'Dynamic multi-sport schedule — live & upcoming events',
              zh: '动态综合体育赛程 · 直播与即将开赛',
              rif: 'Iḥricen n taddalin srid d wid ad yasen',
            })}
          </p>
        </div>

        {/* Discreet secondary overflow menu for "Abrir RBTV+ APK" */}
        <div ref={menuRef} className="relative shrink-0">
          <button
            type="button"
            data-tv-focusable="true"
            onClick={() => {
              triggerHaptic('light');
              setMenuOpen((prev) => !prev);
            }}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            aria-label={pickLang(lang, {
              es: 'Más opciones de RBTV+',
              ca: 'Més opcions de RBTV+',
              en: 'More RBTV+ options',
              zh: '更多 RBTV+ 选项',
              rif: 'Ugar n tfernin n RBTV+',
            })}
            className="min-w-11 min-h-11 rounded-xl bg-white/[0.05] hover:bg-white/[0.11] border border-white/[0.08] text-zinc-300 hover:text-white flex items-center justify-center cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <MoreVertical className="w-4 h-4" aria-hidden="true" />
          </button>

          {menuOpen && (
            <div
              role="menu"
              className="absolute right-0 mt-2 w-52 rounded-xl bg-[#101018] border border-white/[0.12] shadow-[0_18px_48px_rgba(0,0,0,0.9)] p-1.5 z-40"
            >
              <a
                role="menuitem"
                href="/seccion/rbtv+apk"
                data-tv-focusable="true"
                onClick={() => setMenuOpen(false)}
                className="w-full min-h-10 px-3 rounded-lg hover:bg-white/[0.08] text-xs font-semibold text-zinc-200 hover:text-white flex items-center justify-between gap-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <span>
                  {pickLang(lang, {
                    es: 'Abrir APK',
                    ca: 'Obrir APK',
                    en: 'Open APK',
                    zh: '打开 APK',
                    rif: 'Ldi APK',
                  })}
                </span>
                <ExternalLink className="w-3.5 h-3.5 text-zinc-400 shrink-0" aria-hidden="true" />
              </a>
            </div>
          )}
        </div>
      </header>

      <RbtvLiveFeedBoard
        lang={lang}
        externalQuery={externalSearchQuery}
        onPlaySportsMatch={onPlaySportsMatch}
        onPlaySecondaryChannel={onPlaySecondaryChannel}
      />
    </div>
  );
};
