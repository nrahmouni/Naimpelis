import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Code2,
  Database,
  Radio,
  RefreshCw,
} from 'lucide-react';
import type { AppLanguage, SpanishTdtChannel, SportsMatch } from '../../types';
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
  onPlaySportsMatch: (match: SportsMatch, channelIndex: number) => void;
  onPlayTdtChannel: (channel: SpanishTdtChannel, signalIndex?: number) => void;
  onPlayCustomUrl?: (url: string) => void;
}

export const RbtvWorldView: React.FC<RbtvWorldViewProps> = ({
  lang,
  externalSearchQuery = '',
  onPlaySportsMatch,
  onPlayTdtChannel,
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
              es: 'No se pudo cargar el catálogo RBTV+.',
              ca: 'No s’ha pogut carregar el catàleg RBTV+.',
              en: 'Could not load RBTV+ catalog.',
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

  // Hierarchical Back button: vault/decoder -> live -> entry home
  useBackInterceptor(
    activeTab !== 'live',
    'rbtv-subtab-return',
    () => {
      setActiveTab('live');
    },
    { priority: 4 }
  );

  const handleSendToDecoder = useCallback((value: string) => {
    setDecoderInitialInput(value);
    setActiveTab('decoder');
  }, [setActiveTab]);

  const coreHosts = useMemo(
    () => (inventory?.hosts || []).filter((h) => h.isCoreAppDomain),
    [inventory]
  );

  const totalHosts = inventory?.actualCounts.hosts ?? 47;

  return (
    <div className="w-full space-y-4">
      {/* HEADER SUMMARY BAND + SEGMENTED CONTROL */}
      <div className="rounded-2xl bg-[#101018] p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
          <div className="space-y-1 min-w-0">
            <RiffanSubBrandLockup brand="rbtv" size="md" />
            <h2 className="sr-only">
              {pickLang(lang, {
                es: 'RBTV+ Deportes y canales en directo',
                ca: 'RBTV+ Esports i canals en directe',
                en: 'RBTV+ Live sports and channels',
              })}
            </h2>
            <p className="text-xs sm:text-sm text-[#B8BCCB]">
              {pickLang(lang, {
                es: 'Señales deportivas prioritarias y canales 24/7 en directo.',
                ca: 'Senyals esportius prioritaris i canals 24/7 en directe.',
                en: 'Priority live sports signals and 24/7 channels.',
              })}
            </p>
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
          className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[#09090F]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'live'}
            onClick={() => {
              triggerHaptic('light');
              setActiveTab('live');
            }}
            className={`min-h-11 px-3 rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors ${
              activeTab === 'live'
                ? 'bg-white text-black'
                : 'text-[#A4A8B8] hover:text-white hover:bg-white/[0.05]'
            }`}
          >
            <Radio className="w-4 h-4 shrink-0" />
            <span className="truncate">
              {pickLang(lang, { es: 'En directo', ca: 'En directe', en: 'Live' })}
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
            className={`min-h-11 px-3 rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors tabular-nums ${
              activeTab === 'vault'
                ? 'bg-white text-black'
                : 'text-[#A4A8B8] hover:text-white hover:bg-white/[0.05]'
            }`}
          >
            <Database className="w-4 h-4 shrink-0" />
            <span className="truncate">
              {pickLang(lang, { es: `Fuentes (${totalHosts})`, ca: `Fonts (${totalHosts})`, en: `Sources (${totalHosts})` })}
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
            className={`min-h-11 px-3 rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors ${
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
        <div className="rounded-2xl bg-[#101018] p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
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
          onPlaySportsMatch={onPlaySportsMatch}
          onPlayTdtChannel={onPlayTdtChannel}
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
