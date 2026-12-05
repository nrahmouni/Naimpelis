import React from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bell,
  Bookmark,
  Calendar,
  Cast,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Circle,
  Clock,
  Dices,
  Download,
  ExternalLink,
  Film,
  Gamepad2,
  Globe,
  Heart,
  Home,
  Info,
  KeyRound,
  Lock,
  LogOut,
  Mail,
  Maximize2,
  Menu,
  MessageSquare,
  Mic,
  Minimize2,
  Monitor,
  Pause,
  PhoneCall,
  Play,
  Plus,
  Radio,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  Share2,
  ShoppingCart,
  Shuffle,
  SkipForward,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Spade,
  Star,
  Subtitles,
  Trophy,
  Tv,
  Tv2,
  User,
  Users,
  Volume2,
  Wifi,
  WifiOff,
  X,
  Youtube,
} from 'lucide-react';

export interface RiffanIconProps extends React.SVGAttributes<SVGSVGElement> {
  size?: number | string;
  className?: string;
  animated?: boolean;
  animate?: boolean | string;
  label?: string;
}

const wrap = (
  Icon: React.ComponentType<{ className?: string; size?: number | string; 'aria-hidden'?: boolean }>
): React.FC<RiffanIconProps> => {
  const Wrapped: React.FC<RiffanIconProps> = ({ size, className = 'w-5 h-5', ...rest }) => (
    <Icon size={size} className={className} aria-hidden={rest['aria-hidden'] ?? true} />
  );
  return Wrapped;
};

export const RiffanAnimatedLogo: React.FC<{ size?: number; className?: string }> = ({
  size = 36,
  className = '',
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 40 40"
    fill="none"
    aria-hidden="true"
    className={className}
  >
    <rect width="40" height="40" rx="10" fill="#131624" stroke="#8B5CF6" strokeWidth="1.5" />
    <path d="M12 11H22.5C25.8 11 28 13 28 16C28 18.4 26.5 20.1 24.2 20.7L28.5 29H23.7L19.9 21.3H16.2V29H12V11ZM16.2 14.5V17.9H21.7C23.1 17.9 23.9 17.2 23.9 16.2C23.9 15.1 23.1 14.5 21.7 14.5H16.2Z" fill="#F4F4F5" />
    <circle cx="31" cy="11" r="2.5" fill="#22D3EE" />
  </svg>
);

export const RiffanLoaderR: React.FC<{ size?: number; className?: string; label?: string }> = ({
  size = 36,
  className = '',
  label,
}) => (
  <div className={`inline-flex flex-col items-center gap-2 ${className}`}>
    <div
      style={{ width: size, height: size }}
      className="rounded-full border-2 border-violet-500/30 border-t-violet-400 animate-spin"
    />
    {label && <span className="text-xs text-zinc-400">{label}</span>}
  </div>
);

export const RiffanSpinner: React.FC<{ size?: number; className?: string }> = ({
  size = 20,
  className = '',
}) => (
  <span
    style={{ width: size, height: size }}
    className={`inline-block rounded-full border-2 border-white/20 border-t-violet-400 animate-spin ${className}`}
    aria-hidden="true"
  />
);

export const RiffanDotsLoader: React.FC<{ className?: string }> = ({ className = '' }) => (
  <span className={`inline-flex items-center gap-1 ${className}`} aria-hidden="true">
    <span className="w-1.5 h-1.5 rounded-full bg-violet-400" />
    <span className="w-1.5 h-1.5 rounded-full bg-cyan-400" />
    <span className="w-1.5 h-1.5 rounded-full bg-violet-400" />
  </span>
);

export const RiffanProgressBar: React.FC<{ value?: number; className?: string }> = ({
  value = 50,
  className = '',
}) => (
  <div className={`w-full h-1.5 rounded-full bg-white/10 overflow-hidden ${className}`}>
    <div
      className="h-full bg-violet-500 transition-all duration-200"
      style={{ width: `${Math.max(0, Math.min(100, value))}%` }}
    />
  </div>
);

export const RiffanVideoLoading: React.FC<{ label?: string; className?: string }> = ({
  label = 'Cargando vídeo...',
  className = '',
}) => (
  <div className={`inline-flex items-center gap-2 text-xs text-zinc-200 ${className}`}>
    <RiffanSpinner size={16} />
    <span>{label}</span>
  </div>
);

export const RiffanPosterSkeleton: React.FC<{ className?: string }> = ({ className = '' }) => (
  <div className={`aspect-[2/3] w-full rounded-xl bg-white/[0.06] border border-white/[0.06] ${className}`} />
);

export const RiffanPlayIcon = wrap(Play);
export const RiffanPauseIcon = wrap(Pause);
export const RiffanNextEpisodeIcon = wrap(SkipForward);
export const RiffanFullscreenIcon = wrap(Maximize2);
export const RiffanExitFullscreenIcon = wrap(Minimize2);
export const RiffanVolumeIcon = wrap(Volume2);
export const RiffanSubtitlesIcon = wrap(Subtitles);
export const RiffanExternalLinkIcon = wrap(ExternalLink);
export const RiffanRetryIcon = wrap(RotateCcw);
export const RiffanCastIcon = wrap(Cast);
export const RiffanVoiceCallIcon = wrap(PhoneCall);
export const RiffanChatIcon = wrap(MessageSquare);
export const RiffanSlidersIcon = wrap(SlidersHorizontal);
export const RiffanChevronDownIcon = wrap(ChevronDown);
export const RiffanChevronUpIcon = wrap(ChevronUp);
export const RiffanChevronLeftIcon = wrap(ChevronLeft);
export const RiffanChevronRightIcon = wrap(ChevronRight);
export const RiffanBackIcon = wrap(ArrowLeft);

export const RiffanMoviesIcon = wrap(Film);
export const RiffanSeriesIcon = wrap(Tv);
export const RiffanSurpriseIcon = wrap(Sparkles);
export const RiffanStarIcon = wrap(Star);
export const RiffanAddIcon = wrap(Plus);
export const RiffanScheduleIcon = wrap(Calendar);
export const RiffanChannelsIcon = wrap(Tv2);
export const RiffanClockIcon = wrap(Clock);
export const RiffanLiveIcon = wrap(Radio);
export const RiffanUsersIcon = wrap(Users);
export const RiffanLanguageIcon = wrap(Globe);
export const RiffanMobileIcon = wrap(Smartphone);
export const RiffanMonitorIcon = wrap(Monitor);
export const RiffanTvRemoteIcon = wrap(Tv);
export const RiffanRoomKeyIcon = wrap(KeyRound);
export const RiffanShuffleIcon = wrap(Shuffle);
export const RiffanShareIcon = wrap(Share2);
export const RiffanLogoutIcon = wrap(LogOut);

export const RiffanSyncIcon = wrap(RefreshCw);
export const RiffanWarningIcon = wrap(AlertTriangle);
export const RiffanInfoIcon = wrap(Info);
export const RiffanErrorIcon = wrap(AlertCircle);
export const RiffanUnavailableIcon = wrap(WifiOff);
export const RiffanWifiIcon = wrap(Wifi);
export const RiffanSearchIcon = wrap(Search);
export const RiffanMenuIcon = wrap(Menu);
export const RiffanCloseIcon = wrap(X);
export const RiffanHomeIcon = wrap(Home);
export const RiffanUserIcon = wrap(User);
export const RiffanMailIcon = wrap(Mail);
export const RiffanCartIcon = wrap(ShoppingCart);
export const RiffanLockIcon = wrap(Lock);
export const RiffanCheckCircleIcon = wrap(CheckCircle2);
export const RiffanHeartIcon = wrap(Heart);
export const RiffanBellIcon = wrap(Bell);
export const RiffanSettingsGearIcon = wrap(Settings);
export const RiffanArrowRightIcon = wrap(ArrowRight);
export const RiffanDownloadIcon = wrap(Download);

export const RiffanFootballIcon = wrap(Circle);
export const RiffanTrophyIcon = wrap(Trophy);
export const RiffanGamesIcon = wrap(Gamepad2);
export const RiffanBilliardsIcon = wrap(Circle);
export const RiffanDiceIcon = wrap(Dices);
export const RiffanCardsIcon = wrap(Spade);
export const RiffanContinueWatchingIcon = wrap(Play);
export const RiffanBookmarkIcon = wrap(Bookmark);
export const RiffanYouTubeIcon = wrap(Youtube);
export const RiffanDevicesIcon = wrap(Monitor);
export const RiffanVoiceMicIcon = wrap(Mic);
