import React from 'react';
import type {
  AppLanguage,
  FavoriteChannelItem,
  MultiScreenSourceInput,
  SpanishTdtChannel,
  SportsMatch,
} from '../../types';
import { RbtvLiveFeedBoard } from './RbtvLiveFeedBoard';
import type { RbtvLiveOverviewResponse } from './rbtvTypes';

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
  lang, externalSearchQuery, onPlaySportsMatch, onPlaySecondaryChannel,
}) => {
  const [fixtures, setFixtures] = React.useState<SportsMatch[]>([]);
  React.useEffect(() => {
    const controller = new AbortController();
    // Optional crest enrichment must never delay the board.
    void fetch('/api/rbtv/live-overview', { signal: controller.signal })
      .then(async res => {
        if (!res.ok) return;
        const data: RbtvLiveOverviewResponse = await res.json();
        if (!controller.signal.aborted && data?.success && Array.isArray(data.liveMatches)) {
          setFixtures(data.liveMatches);
        }
      }).catch(() => {});
    return () => controller.abort();
  }, []);
  return (
    <RbtvLiveFeedBoard
      lang={lang}
      fixtures={fixtures}
      externalQuery={externalSearchQuery}
      onPlaySportsMatch={onPlaySportsMatch}
      onPlaySecondaryChannel={onPlaySecondaryChannel}
    />
  );
};
