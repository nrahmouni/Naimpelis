import type {
  BoardClockMinutes,
  BoardCoord,
  BoardGameState,
  BoardGameType,
  BoardSide,
  ChessPromotionPiece,
} from './shared/boardGames';
import type { BlackjackGameState } from './shared/blackjack';
import type {
  ChapasCap,
  ChapasFlagId,
  ChapasShotInput,
  ChapasTeamId,
  FutbolChapasState,
} from './shared/futbolChapas';
import type {
  HeadSoccerInput,
  HeadSoccerOnlineState,
  HeadSoccerSimulation,
  HeadSoccerSkinId,
} from './shared/headSoccer';
import type { PartyGameState } from './shared/partyGames';
import type { PinturilloGameState, PinturilloStroke } from './shared/pinturillo';
import type { PokerActionKind, PokerGameState } from './shared/texasHoldem';
import type {
  Pool8BallState,
  PoolBallGroup,
  PoolBallState,
  PoolDifficulty,
  PoolPocketId,
  PoolShotInput,
  PoolSimRuntime,
} from './shared/pool8Ball';
import type { SpanishTdtChannel, StreamTrack, TdtCategory } from './typesMediaAndSports';

export type {
  BlackjackGameState,
  BoardClockMinutes,
  BoardCoord,
  BoardGameState,
  BoardGameType,
  BoardSide,
  ChapasCap,
  ChapasFlagId,
  ChapasShotInput,
  ChapasTeamId,
  ChessPromotionPiece,
  FutbolChapasState,
  HeadSoccerInput,
  HeadSoccerOnlineState,
  HeadSoccerSimulation,
  HeadSoccerSkinId,
  PartyGameState,
  PinturilloGameState,
  PinturilloStroke,
  PokerGameState,
  Pool8BallState,
  PoolBallGroup,
  PoolBallState,
  PoolDifficulty,
  PoolPocketId,
  PoolShotInput,
  PoolSimRuntime,
  SpanishTdtChannel,
  StreamTrack,
  TdtCategory,
};

export type PokerActionType = PokerActionKind;

export const MAX_MULTI_SCREENS = 4;

export type AppLanguage = 'es' | 'ca' | 'en';

export type AppTheme = 'obsidian' | 'oled' | 'daylight' | 'high-contrast' | 'dark' | 'light' | 'soft-dark';

export type PlaybackEngineMode = 'idle' | 'hls' | 'direct' | 'youtube' | 'embed' | 'cloud';

export type RoomRole = 'host' | 'cohost' | 'viewer' | 'member';

export type StreamingProviderId =
  | 'all'
  | 'netflix'
  | 'prime'
  | 'disney'
  | 'max'
  | 'apple'
  | 'movistar'
  | 'skyshowtime'
  | 'filmin'
  | 'atresplayer'
  | 'rtve'
  | 'crunchyroll'
  | 'anime'
  | 'catala'
  | (string & {});

export interface Participant {
  id: string;
  name: string;
  avatar: string;
  color: string;
  isHost?: boolean;
  isCoHost?: boolean;
  role?: RoomRole;
  friendCode?: string;
  photoURL?: string;
  joinedAt?: number;
  isTyping?: boolean;
  isMuted?: boolean;
  isSpeaking?: boolean;
}

export interface ChatReplyReference {
  id: string;
  senderName: string;
  text: string;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderAvatar: string;
  senderColor: string;
  text: string;
  timestamp: number;
  replyTo?: ChatReplyReference;
  audioStickerId?: string;
  isSystem?: boolean;
  systemUserId?: string;
  systemType?:
    | 'join'
    | 'leave'
    | 'video_change'
    | 'host_transfer'
    | 'host_change'
    | 'poll'
    | 'lock';
}

export interface FloatingReaction {
  id: string;
  emoji: string;
  senderName?: string;
  senderColor?: string;
  x?: number;
  createdAt?: number;
}

export interface SubtitleTrackItem {
  id?: string;
  lang: string;
  label: string;
  url: string;
  format?: 'vtt' | 'srt' | 'ass';
  isDefault?: boolean;
}

export interface SubtitleStyleSettings {
  enabled: boolean;
  fontSize: number;
  color: string;
  backgroundColor: string;
  backgroundOpacity: number;
  bottomOffsetPx: number;
  fontWeight?: 'normal' | 'semibold' | 'bold';
  edgeStyle?: 'none' | 'shadow' | 'outline';
  language?: string;
}

export interface ActiveSeriesContext {
  tmdbId?: number;
  seriesId?: string;
  providerId?: string;
  title: string;
  poster?: string;
  backdrop?: string;
  season: number;
  episode: number;
  episodeTitle?: string;
  totalSeasons?: number;
  episodesInSeason?: TvEpisodeItem[];
  seasons?: number[];
  lang?: string;
  isCatala?: boolean;
  catalaSeries?: CatalaSeriesDetails;
}

export interface VideoState {
  mode: PlaybackEngineMode;
  url: string;
  rawSourceUrl: string;
  title: string;
  subtitle?: string;
  poster?: string;
  backdrop?: string;
  currentTime: number;
  duration?: number;
  isPlaying: boolean;
  isLive: boolean;
  tracks: StreamTrack[];
  activeTrackIndex: number;
  subtitles?: SubtitleTrackItem[];
  seriesMeta?: ActiveSeriesContext | Record<string, unknown>;
  tmdbId?: number;
  mediaType?: 'movie' | 'tv' | 'tdt' | 'sports' | 'youtube' | 'custom' | 'provider';
  channelId?: string;
  matchId?: string;
  lastUpdated: number;
  updatedBy?: string;
  playbackRate?: number;
  manualTrackSelectedAt?: number;
}

export interface SecondaryStreamState {
  id: string;
  slotIndex?: number;
  title: string;
  subtitle?: string;
  url: string;
  rawSourceUrl?: string;
  mode: PlaybackEngineMode;
  poster?: string;
  logo?: string;
  isLive?: boolean;
  tracks?: StreamTrack[];
  activeTrackIndex?: number;
  channelId?: string;
  matchId?: string;
  muted?: boolean;
  layout?: 'pip' | 'split' | 'grid';
}

export interface MultiScreenSourceInput {
  id?: string;
  title: string;
  subtitle?: string;
  url: string;
  rawSourceUrl?: string;
  mode?: PlaybackEngineMode;
  poster?: string;
  logo?: string;
  isLive?: boolean;
  tracks?: StreamTrack[];
  activeTrackIndex?: number;
  channelId?: string;
  matchId?: string;
}

export interface CloudBrowserState {
  active: boolean;
  url?: string;
  title?: string;
  status?: 'idle' | 'starting' | 'running' | 'streaming' | 'error';
  streamUrl?: string;
  message?: string;
  width?: number;
  height?: number;
  startedBy?: string;
}

export interface CatalogMovie {
  id: string;
  tmdbId?: number;
  imdbId?: string;
  title: string;
  originalTitle?: string;
  overview?: string;
  poster: string;
  backdrop?: string;
  year?: string;
  releaseDate?: string;
  rating?: number | string;
  voteCount?: number;
  mediaType: 'movie' | 'tv';
  seasonNumber?: number;
  genres?: string[];
  genreIds?: number[];
  providers?: StreamingProviderId[];
  platform?: string;
  language?: string;
  languages?: string[];
  runtime?: number;
  seasonsCount?: number;
  badge?: string;
  popularity?: number;
  isCatala?: boolean;
  isAnime?: boolean;
  providerId?: string;
  providerStreamId?: string;
  providerSeriesId?: string;
  playbackUrl?: string;
  movidyUrl?: string;
  vestUrl?: string;
  bingetrixUrl?: string;
  addedAt?: number;
  tracks?: StreamTrack[];
  trailerYoutubeId?: string;
}

export interface TvEpisodeItem {
  id?: string;
  episodeNumber: number;
  seasonNumber: number;
  name: string;
  overview?: string;
  stillPath?: string;
  airDate?: string;
  runtime?: number;
  voteAverage?: number;
  playbackUrl?: string;
  providerId?: string;
  episodeId?: string;
  subtitles?: SubtitleTrackItem[];
}

export interface TvSeriesDetails {
  tmdbId: number;
  title: string;
  originalTitle?: string;
  overview?: string;
  poster?: string;
  backdrop?: string;
  year?: string;
  rating?: number | string;
  genres?: string[];
  numberOfSeasons: number;
  seasons: Array<{
    seasonNumber: number;
    name: string;
    episodeCount: number;
    posterPath?: string;
    airDate?: string;
    episodes?: TvEpisodeItem[];
  }>;
  episodesBySeason?: Record<number, TvEpisodeItem[]>;
  movidyUrl?: string;
  gnulaUrl?: string;
  vestUrl?: string;
}

export interface MediaRichDetails {
  tmdbId: number;
  mediaType: 'movie' | 'tv';
  title: string;
  tagline?: string;
  overview?: string;
  poster?: string;
  backdrop?: string;
  year?: string;
  rating?: number | string;
  runtime?: number;
  genres?: string[];
  cast?: Array<{ id?: number; name: string; character?: string; profilePath?: string }>;
  director?: string;
  trailerYoutubeId?: string;
  similar?: CatalogMovie[];
  watchProviders?: string[];
  imdbId?: string;
}

export interface CatalaEpisodeItem {
  id: string;
  season: number;
  episode: number;
  title: string;
  description?: string;
  thumbnail?: string;
  durationSec?: number;
  url: string;
  streamUrl?: string;
  publishedAt?: string;
}

export interface CatalaCatalogItem {
  id: string;
  slug?: string;
  title: string;
  description?: string;
  poster: string;
  backdrop?: string;
  category?: string;
  type: 'movie' | 'series' | 'program' | 'kids' | 'anime';
  year?: string;
  url?: string;
  streamUrl?: string;
  episodesCount?: number;
  channel?: string;
}

export interface CatalaSeriesDetails {
  id: string;
  title: string;
  description?: string;
  poster?: string;
  backdrop?: string;
  seasons: number[];
  episodes: CatalaEpisodeItem[];
}

export interface EpgProgramItem {
  id?: string;
  title: string;
  description?: string;
  start: number;
  end: number;
  category?: string;
  icon?: string;
  progressPct?: number;
}

export interface ChannelLiveEpg {
  channelId: string;
  channelName?: string;
  now?: EpgProgramItem | null;
  next?: EpgProgramItem | null;
  upcoming?: EpgProgramItem[];
  updatedAt?: number;
}

export interface SportsMatch {
  id: string;
  title: string;
  homeTeam?: string;
  awayTeam?: string;
  homeLogo?: string;
  awayLogo?: string;
  homeScore?: number | string | null;
  awayScore?: number | string | null;
  league?: string;
  competition?: string;
  leagueLogo?: string;
  sport?: string;
  time?: string;
  kickoffTime?: string;
  kickoffIso?: string;
  kickoffTimestamp?: number;
  status?: 'live' | 'upcoming' | 'finished' | 'halftime' | string;
  minute?: string | number;
  isLive?: boolean;
  channels?: StreamTrack[] | string[];
  tracks?: StreamTrack[];
  streamUrl?: string;
  source?: string;
  eventId?: string;
  espnEventId?: string;
  venue?: string;
  featured?: boolean;
  matchMeta?: {
    homeTeam?: string;
    awayTeam?: string;
    homeScore?: number | string | null;
    awayScore?: number | string | null;
    statusLabel?: string;
    statusState?: 'live' | 'pre' | 'post' | string;
    minute?: string | number;
    homeLogo?: string;
    awayLogo?: string;
  };
}

export interface LiveScoreMatch {
  id: string;
  espnEventId?: string;
  league: string;
  leagueId?: string;
  leagueSlug?: string;
  leagueLogo?: string;
  sport?: string;
  homeTeam: string;
  awayTeam: string;
  homeShort?: string;
  awayShort?: string;
  homeLogo?: string;
  awayLogo?: string;
  homeScore: number | string | null;
  awayScore: number | string | null;
  status: 'pre' | 'in' | 'post' | 'live' | 'upcoming' | 'finished' | string;
  statusText?: string;
  clock?: string;
  minute?: string | number;
  startTimeIso?: string;
  kickoffTimestamp?: number;
  venue?: string;
  broadcasts?: string[];
  linkedChannelIds?: string[];
  tracks?: StreamTrack[];
}

export interface FootballMatchTimelineEvent {
  id?: string;
  minute?: string;
  clock?: string;
  type:
    | 'goal'
    | 'own_goal'
    | 'penalty'
    | 'yellow'
    | 'yellow-card'
    | 'red'
    | 'red-card'
    | 'sub'
    | 'substitution'
    | 'var'
    | 'other'
    | string;
  typeLabel?: string;
  team?: 'home' | 'away' | 'neutral' | string;
  side?: 'home' | 'away' | 'neutral' | string;
  player?: string;
  playerName?: string;
  assist?: string;
  assistOrSubName?: string;
  detail?: string;
  detailText?: string;
}

export interface FootballMatchStatItem {
  key?: string;
  label: string;
  home: string | number;
  away: string | number;
  homePct?: number;
  awayPct?: number;
  group?: string;
  highlighted?: 'home' | 'away' | 'equal';
}

export interface FootballMatchLineupPlayer {
  id?: string;
  name: string;
  shortName?: string;
  number?: string | number;
  jersey?: string | number;
  position?: string;
  starter?: boolean;
  captain?: boolean;
  isCaptain?: boolean;
  age?: number;
  club?: string;
  country?: string;
  height?: string;
  marketValue?: string;
  marketValueNum?: number;
  rating?: string | number;
  photoUrl?: string;
  subbedIn?: string;
  subbedOut?: string;
  subInMinute?: string;
  subOutMinute?: string;
  goals?: number;
  assists?: number;
  yellowCards?: number;
  redCards?: number;
  yellowCard?: boolean;
  redCard?: boolean;
  x?: number;
  y?: number;
  layout?: { x: number; y: number } | Record<string, unknown>;
}

export interface FootballMatchLineupTeam {
  teamName: string;
  formation?: string;
  coach?: string;
  starters: FootballMatchLineupPlayer[];
  bench?: FootballMatchLineupPlayer[];
  substitutes?: FootballMatchLineupPlayer[];
  unavailable?: Array<{ id?: string; name: string; reason?: string; photoUrl?: string }>;
  avgRating?: string;
  totalMarketValue?: string;
  averageAge?: number;
}

export interface FootballMatchCommentaryItem {
  id?: string;
  minute?: string;
  clock?: string;
  text: string;
  isKey?: boolean;
  type?: string;
}

export interface FootballMatchShotItem {
  id?: string;
  minute?: string;
  team?: 'home' | 'away';
  home?: boolean;
  player: string;
  x: number;
  y: number;
  xg?: number;
  xG?: number;
  onTarget?: boolean;
  isGoal?: boolean;
  isBlocked?: boolean;
  shotType?: string;
  situation?: string;
  period?: string;
  onGoalShot?: { x: number; y: number } | null;
  outcome?: 'goal' | 'saved' | 'off_target' | 'blocked' | 'post' | string;
}

export interface FootballMomentumPoint {
  minute: number;
  value: number;
}

export interface FootballMatchDetails {
  matchId?: string;
  id?: string;
  espnEventId?: string;
  fotmobId?: string;
  source?: string;
  league?: string;
  competition?: string;
  venue?: string;
  referee?: string;
  attendance?: number | string;
  status?: string;
  statusState?: 'live' | 'pre' | 'post' | string;
  statusLabel?: string;
  clock?: string;
  homeTeam: string;
  awayTeam: string;
  homeShort?: string;
  awayShort?: string;
  homeLogo?: string;
  awayLogo?: string;
  homeScore?: number | string | null;
  awayScore?: number | string | null;
  events: FootballMatchTimelineEvent[];
  stats: FootballMatchStatItem[];
  firstHalfStats?: FootballMatchStatItem[];
  secondHalfStats?: FootballMatchStatItem[];
  lineups?: {
    home: FootballMatchLineupTeam;
    away: FootballMatchLineupTeam;
  };
  homeLineup?: FootballMatchLineupTeam;
  awayLineup?: FootballMatchLineupTeam;
  commentary?: FootballMatchCommentaryItem[];
  shots?: FootballMatchShotItem[];
  momentum?: FootballMomentumPoint[];
  standings?: FootballStandingsData | null;
  h2h?: Array<{
    date: string;
    home: string;
    away: string;
    score: string;
    league?: string;
  }>;
  updatedAt?: number;
}

export interface FootballMatchboardItem {
  id: string;
  league: string;
  leagueLogo?: string;
  homeTeam: string;
  awayTeam: string;
  homeLogo?: string;
  awayLogo?: string;
  homeScore?: number | string | null;
  awayScore?: number | string | null;
  status: string;
  clock?: string;
  startTimeIso?: string;
  isLive?: boolean;
  tracks?: StreamTrack[];
}

export interface FootballStandingRow {
  rank: number;
  team?: string;
  teamId?: string;
  teamName?: string;
  shortName?: string;
  teamLogo?: string;
  logo?: string;
  played: number;
  won?: number;
  wins?: number;
  drawn?: number;
  draws?: number;
  lost?: number;
  losses?: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDiff: number;
  points?: number;
  pts?: number;
  deduction?: number;
  qualColor?: string;
  form?: string[];
  noteColor?: string;
  noteLabel?: string;
  isHomeTeam?: boolean;
  isAwayTeam?: boolean;
  isPlayingLive?: boolean;
  liveMatchLabel?: string;
}

export interface FootballStandingsLegendItem {
  label?: string;
  title?: string;
  color: string;
}

export interface FootballStandingsGroup {
  name?: string;
  groupName?: string;
  rows?: FootballStandingRow[];
  all?: FootballStandingRow[];
  home?: FootballStandingRow[];
  away?: FootballStandingRow[];
}

export interface FootballStandingsData {
  leagueId?: string;
  leagueName: string;
  season?: string;
  groups: FootballStandingsGroup[];
  legend?: FootballStandingsLegendItem[];
  hasLiveMatches?: boolean;
  updatedAt?: number;
}

export interface YouTubeSearchItem {
  id: string;
  videoId: string;
  title: string;
  channelTitle: string;
  thumbnail: string;
  duration?: string;
  views?: string;
  publishedAt?: string;
  isLive?: boolean;
  url: string;
}

export interface RoomQueueItem {
  id: string;
  title: string;
  subtitle?: string;
  poster?: string;
  url: string;
  mode?: PlaybackEngineMode;
  mediaType?: 'movie' | 'tv' | 'tdt' | 'sports' | 'youtube' | 'custom' | 'provider';
  addedBy?: string;
  addedById?: string;
  addedAt?: number;
  votes?: string[];
  tracks?: StreamTrack[];
  tmdbId?: number;
  isLive?: boolean;
}

export interface PollProposalItem {
  id: string;
  label: string;
  poster?: string;
  votes: string[];
  queueItemId?: string;
}

export interface RoomPollState {
  id: string;
  question: string;
  createdBy: string;
  createdAt: number;
  endsAt?: number;
  closed?: boolean;
  options: PollProposalItem[];
}

export interface SavedFriend {
  id: string;
  name: string;
  avatar?: string;
  color?: string;
  friendCode?: string;
  photoURL?: string;
  addedAt?: number;
  lastSeenAt?: number;
}

export interface OnlineAppUser {
  id: string;
  name: string;
  avatar?: string;
  color?: string;
  friendCode?: string;
  roomId?: string;
  roomName?: string;
  watchingTitle?: string;
  isOnline?: boolean;
  lastActiveAt?: number;
}

export interface IncomingRoomInvite {
  id: string;
  fromUserId: string;
  fromUserName: string;
  fromUserAvatar?: string;
  roomId: string;
  roomName?: string;
  mediaTitle?: string;
  createdAt: number;
}

export interface IncomingFriendAddedNotice {
  id: string;
  friendId: string;
  friendName: string;
  friendAvatar?: string;
  createdAt: number;
}

export interface LanguageNoticePopup {
  title?: string;
  message: string;
  detectedLang?: string;
  preferredLang?: string;
  canSwitchTrack?: boolean;
}

export interface WatchHistoryItem {
  id: string;
  title: string;
  subtitle?: string;
  year?: string;
  poster?: string;
  backdrop?: string;
  mediaType: 'movie' | 'tv' | 'tdt' | 'sports' | 'youtube' | 'provider' | 'custom';
  tmdbId?: number;
  season?: number;
  episode?: number;
  progressSec: number;
  durationSec: number;
  updatedAt: number;
  url?: string;
  channelId?: string;
  providerId?: string;
}

export interface FavoriteChannelItem {
  id: string;
  name: string;
  logo?: string;
  category?: string;
  url?: string;
  addedAt?: number;
}

export interface CloudSavedRoom {
  roomId: string;
  name: string;
  hostId?: string;
  isPermanent?: boolean;
  hasPin?: boolean;
  lastVisitedAt: number;
  lastTitle?: string;
}

export type NotificationCategory =
  | 'sports'
  | 'friends'
  | 'room'
  | 'catalog'
  | 'system'
  | 'music';

export interface AppNotificationItem {
  id: string;
  category: NotificationCategory;
  title: string;
  body: string;
  createdAt: number;
  read: boolean;
  actionUrl?: string;
  actionWorld?: string;
  roomId?: string;
  image?: string;
}

export interface NotificationPreferences {
  enabled: boolean;
  sportsGoals: boolean;
  sportsKickoff: boolean;
  friendInvites: boolean;
  roomMentions: boolean;
  catalogDrops: boolean;
  soundEnabled: boolean;
}

export type TvRemoteCommandType =
  | 'play'
  | 'pause'
  | 'toggle_play'
  | 'seek_delta'
  | 'seek_to'
  | 'volume_up'
  | 'volume_down'
  | 'mute'
  | 'channel_up'
  | 'channel_down'
  | 'back'
  | 'home'
  | 'select_track'
  | 'open_url'
  | 'dpad_up'
  | 'dpad_down'
  | 'dpad_left'
  | 'dpad_right'
  | 'dpad_ok';
