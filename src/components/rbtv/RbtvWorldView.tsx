/**
 * @module RbtvWorldView
 * @description Clean, native RBTV+ live sports matchboard inside RiffanTV Sports.
 * Renders the live schedule directly without extra header chrome.
 */
import React from 'react';
import type {
  AppLanguage,
  FavoriteChannelItem,
  MultiScreenSourceInput,
  SpanishTdtChannel,
  SportsMatch,
} from '../../types';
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
  sectionsSlot?: React.ReactNode;
}

export const RbtvWorldView: React.FC<RbtvWorldViewProps> = ({
  lang,
  externalSearchQuery = '',
  onPlaySportsMatch,
  onPlaySecondaryChannel,
  sectionsSlot,
}) => {
  return (
    <div className="w-full">
      <RbtvLiveFeedBoard
        lang={lang}
        externalQuery={externalSearchQuery}
        onPlaySportsMatch={onPlaySportsMatch}
        onPlaySecondaryChannel={onPlaySecondaryChannel}
        sectionsSlot={sectionsSlot}
      />
    </div>
  );
};
