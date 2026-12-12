/**
 * Riffan OS v2 — Icon System
 * Single unified entrypoint: 12 custom Riffan brand/action SVG icons + Lucide standardized config.
 */
export {
  RiffanAnimatedLogo,
  RiffanLoaderR,
  RiffanSpinner,
  RiffanVideoLoading,
  RiffanPlayIcon,
  RiffanPauseIcon,
  RiffanNextEpisodeIcon,
  RiffanCastIcon,
  RiffanLiveIcon,
  RiffanFootballIcon,
  RiffanGamesIcon,
  RiffanMoviesIcon,
  RiffanSeriesIcon,
  RiffanSearchIcon,
  RiffanSettingsGearIcon,
  RiffanCloseIcon,
  type RiffanIconProps,
} from '../../components/ui/RiffanIcons';

export {
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Play,
  Pause,
  Plus,
  Check,
  Search,
  Sparkles,
  Tv,
  Film,
  Radio,
  Trophy,
  Music2,
  Gamepad2,
  Users,
  Baby,
  Share2,
  Command,
  Shield,
  SlidersHorizontal,
  Volume2,
  VolumeX,
  Subtitles,
  Maximize2,
  Minimize2,
  AlertCircle,
  Loader2,
  X,
} from 'lucide-react';

export const ICON_STROKE_WIDTH = 1.75;
export const ICON_SIZES = {
  xs: 14,
  sm: 16,
  md: 20,
  lg: 24,
  xl: 32,
} as const;

export { HomeMark, TvMark, FootballMark, CinemaMark, MusicMark, GamesMark } from '../../components/ui/icons/worldMarks';
