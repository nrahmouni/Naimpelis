import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  Code2,
  Database,
  Radio,
  RefreshCw,
  Trophy,
} from 'lucide-react';
import type {
  AppLanguage,
  FavoriteChannelItem,
  MultiScreenSourceInput,
  SpanishTdtChannel,
  SportsMatch,
} from '../../types';
import { pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';
import { useBackInterceptor } from '../../lib/backInterceptor';
import { useAppStore } from '../../store/useAppStore';
import { RiffanSubBrandLockup } from '../ui/RiffanIcons';
import { ChannelRowSkeleton } from '../ui/Skeleton';
import { RbtvLiveTab } from './RbtvLiveTab';
import { RbtvHostsVaultTab } from './RbtvHostsVaultTab';
import { RbtvDecoderTab } from './RbtvDecoderTab';
import type { RbtvInventoryResponse } from './rbtvTypes';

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
  activeVideoRawUrl,
  isChannelFavorited,
  onToggleChannelFavorite,
  onPlaySportsMatch,
  onPlayTdtChannel,
  onPlaySecondaryChannel,
  onOpenMatchBoard,
  onOpenUefaHub,
}) => {
  const activeTab = useAppStore((s) => s.rbtvTab);
  const setActiveTab = useAppStore((s) => s.setRbtvTab);
  const [inventory, setInventory] = useState<RbtvInventoryResponse | null>(null);
  const [loadingInventory, setLoadingInventory] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [decoderInitialInput, setDecoderInitialInput] = useState('');

  const fetchInventory = useCallback(async () => {
    setLoadingInventory(true);
    setLoadError(null);
    try {
      const res = await fetch('/api/rbtv/inventory');
      const json = (await res.json().catch(() => null)) as
        | (RbtvInventoryResponse & { error?: string })
        | null;
      if (!res.ok || !json?.success) {
        setLoadError(
          json?.error ||
            pickLang(lang, {
              es: 'No se pudo cargar tu sección RBTV+.',
              ca: 'No s’ha pogut carregar la teva secció RBTV+.',
              en: 'Could not load your RBTV+ section.',
            })
        );
        return;
      }
      setInventory(json);
    } catch {
      setLoadError(
        pickLang(lang, {
          es: 'Error de red al conectar con RBTV+.',
          ca: 'Error de xarxa en connectar amb RBTV+.',
          en: 'Network error connecting to RBTV+.',
        })
      );
    } finally {
      setLoadingInventory(false);
    }
  }, [lang]);

  useEffect(() => {
    void fetchInventory();
  }, [fetchInventory]);

  // Hierarchical Back button: vault/decoder -> live -> parent
  useBackInterceptor(
    activeTab !== 'live',
    'rbtv-subtab-return',
    () => {
      setActiveTab('live');
    },
    { priority: 4 }
  );

  const handleSendToDecoder = useCallback(
    (value: string) => {
      setDecoderInitialInput(value);
      setActiveTab('decoder');
    },
    [setActiveTab]
  );

  const coreHosts = useMemo(
    () => (inventory?.hosts || []).filter((h) => h.isCoreAppDomain),
    [inventory]
  );

  const totalHosts = inventory?.actualCounts.hosts ?? 47;

  return (
    <div className="w-full space-y-5">
      {/* HEADER BAR + SEGMENTED SUB-NAVIGATION */}
      <div className="rounded-2xl bg-[#101018] border border-white/[0.07] p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <RiffanSubBrandLockup brand="rbtv" size="md" />
            <h2 className="sr-only">
              {pickLang(lang, {
                es: 'RBTV+ Tu centro deportivo personalizado',
                ca: 'RBTV+ El teu centre esportiu personalitzat',
                en: 'RBTV+ Your personalized sports hub',
              })}
            </h2>
            <p className="text-xs sm:text-sm text-[#C2C6D4]">
              {pickLang(lang, {
                es: 'Tus partidos, canales favoritos y respaldos en vivo en un solo lugar.',
                ca: 'Els teus partits, canals favorits i suports en directe en un sol lloc.',
                en: 'Your matches, favorite channels and live backups in one place.',
              })}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            <a href="/seccion/rbtv+apk" className="min-h-11 px-4 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/30 text-sm font-bold text-emerald-200 inline-flex items-center justify-center gap-2">
              {pickLang(lang, { es: 'Abrir RBTV+ APK', ca: 'Obrir RBTV+ APK', en: 'Open RBTV+ APK' })}
            </a>
            {onOpenUefaHub && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  onOpenUefaHub();
                }}
                className="min-h-11 px-3.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/30 text-xs font-bold text-sky-200 inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap shrink-0 transition-colors active:scale-95 shadow-[0_2px_12px_rgba(56,189,248,0.2)]"
              >
                <Trophy className="w-4 h-4 text-sky-300 shrink-0" />
                <span>UEFA Champions</span>
              </button>
            )}

            {onOpenMatchBoard && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  onOpenMatchBoard();
                }}
                className="min-h-11 px-4 rounded-xl bg-white/[0.06] hover:bg-white/[0.11] text-xs font-semibold text-zinc-100 inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap shrink-0 transition-colors active:scale-95"
              >
                <Calendar className="w-4 h-4 text-[#F59E0B] shrink-0" />
                <span>
                  {pickLang(lang, {
                    es: 'Agenda completa',
                    ca: 'Agenda completa',
                    en: 'Full schedule',
                  })}
                </span>
              </button>
            )}
          </div>
        </div>

        {/* 3 SEGMENTED SUB-TABS (>=44px height) */}
        <div
          role="tablist"
          aria-label={pickLang(lang, {
            es: 'Secciones de RBTV+',
            ca: 'Seccions de RBTV+',
            en: 'RBTV+ sections',
          })}
          className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[#08080D]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'live'}
            onClick={() => {
              triggerHaptic('light');
              setActiveTab('live');
            }}
            className={`min-h-11 px-3 rounded-lg text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors whitespace-nowrap ${
              activeTab === 'live'
                ? 'bg-white text-black'
                : 'text-[#A4A8B8] hover:text-white hover:bg-white/[0.05]'
            }`}
          >
            <Radio className="w-4 h-4 shrink-0" />
            <span className="truncate">
              {pickLang(lang, { es: 'Para ti · Vivo', ca: 'Per a tu · Viu', en: 'For you · Live' })}
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'vault'}
            onClick={() => {
              triggerHaptic('light');
              setActiveTab('vault');
            }}
            className={`min-h-11 px-3 rounded-lg text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors tabular-nums whitespace-nowrap ${
              activeTab === 'vault'
                ? 'bg-white text-black'
                : 'text-[#A4A8B8] hover:text-white hover:bg-white/[0.05]'
            }`}
          >
            <Database className="w-4 h-4 shrink-0" />
            <span className="truncate">
              {pickLang(lang, {
                es: `Fuentes (${totalHosts})`,
                ca: `Fonts (${totalHosts})`,
                en: `Sources (${totalHosts})`,
              })}
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'decoder'}
            onClick={() => {
              triggerHaptic('light');
              setActiveTab('decoder');
            }}
            className={`min-h-11 px-3 rounded-lg text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors whitespace-nowrap ${
              activeTab === 'decoder'
                ? 'bg-white text-black'
                : 'text-[#A4A8B8] hover:text-white hover:bg-white/[0.05]'
            }`}
          >
            <Code2 className="w-4 h-4 shrink-0" />
            <span className="truncate">
              {pickLang(lang, { es: 'Herramientas', ca: 'Eines', en: 'Tools' })}
            </span>
          </button>
        </div>
      </div>

      {/* TAB BODY */}
      {loadingInventory && !inventory ? (
        <ChannelRowSkeleton rows={4} />
      ) : loadError && !inventory ? (
        <div className="rounded-2xl bg-[#101018] border border-white/[0.08] p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-white">
                {pickLang(lang, {
                  es: 'No pudimos cargar RBTV+',
                  ca: 'No hem pogut carregar RBTV+',
                  en: 'Could not load RBTV+',
                })}
              </h3>
              <p className="text-xs text-[#A4A8B8]">{loadError}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void fetchInventory()}
            className="min-h-11 px-4 rounded-xl bg-white hover:bg-zinc-200 text-black text-xs font-bold inline-flex items-center gap-2 cursor-pointer shrink-0 transition-colors"
          >
            <RefreshCw className="w-4 h-4" />
            <span>{pickLang(lang, { es: 'Reintentar', ca: 'Reintentar', en: 'Retry' })}</span>
          </button>
        </div>
      ) : activeTab === 'live' && inventory ? (
        <RbtvLiveTab
          lang={lang}
          externalQuery={externalSearchQuery}
          coreHosts={coreHosts}
          activeVideoRawUrl={activeVideoRawUrl}
          isChannelFavorited={isChannelFavorited}
          onToggleChannelFavorite={onToggleChannelFavorite}
          onPlaySportsMatch={onPlaySportsMatch}
          onPlayTdtChannel={onPlayTdtChannel}
          onPlaySecondaryChannel={onPlaySecondaryChannel}
          onSendToDecoder={handleSendToDecoder}
        />
      ) : activeTab === 'vault' && inventory ? (
        <RbtvHostsVaultTab
          lang={lang}
          hosts={inventory.hosts}
          categoryCounts={inventory.categoryCounts}
          onSendToDecoder={handleSendToDecoder}
        />
      ) : inventory ? (
        <RbtvDecoderTab
          lang={lang}
          initialInput={decoderInitialInput}
          architectureNodes={inventory.architectureNodes}
          pathsByHost={inventory.pathsByHost}
          mediaFormats={inventory.mediaFormats}
        />
      ) : null}
    </div>
  );
};
