export type TvRemoteAction =
  | 'UP'
  | 'DOWN'
  | 'LEFT'
  | 'RIGHT'
  | 'ENTER'
  | 'BACK'
  | 'PLAY_PAUSE'
  | 'PLAY'
  | 'PAUSE'
  | 'STOP'
  | 'REWIND'
  | 'FAST_FORWARD'
  | 'CHANNEL_UP'
  | 'CHANNEL_DOWN'
  | 'VOLUME_UP'
  | 'VOLUME_DOWN'
  | 'MUTE'
  | 'RED'
  | 'GREEN'
  | 'YELLOW'
  | 'BLUE';

interface TizenWindow extends Window {
  tizen?: {
    tvinputdevice?: unknown;
    power?: {
      request?: (resource: string, state: string) => void;
      release?: (resource: string) => void;
    };
  };
  webapis?: {
    appcommon?: {
      setScreenSaver?: (state: number) => void;
      AppCommonScreenSaverState?: {
        SCREEN_SAVER_ON: number;
        SCREEN_SAVER_OFF: number;
      };
    };
  };
}

export function isTizenTvRuntime(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const win = window as TizenWindow;
  if (win.tizen || win.webapis) return true;
  return /Tizen|SMART-TV|SamsungBrowser.*TV/i.test(navigator.userAgent || '');
}

export function isGoogleTvEnvironment(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (isTizenTvRuntime()) return true;
  if (/Web0S|webOS|NetCast/i.test(ua)) return true;
  if (/Android TV|GoogleTV|BRAVIA|AFTB|AFTT|AFTS|AFTM|MiBOX|SHIELD|RiffanTV-TV-APK/i.test(ua)) {
    return true;
  }
  const params = new URLSearchParams(window.location.search);
  return params.get('tv') === '1' || params.get('mode') === 'tv';
}

export function syncTizenScreenSaver(disableScreenSaver: boolean): void {
  if (typeof window === 'undefined') return;
  const win = window as TizenWindow;
  try {
    const appCommon = win.webapis?.appcommon;
    if (appCommon?.setScreenSaver) {
      const states = appCommon.AppCommonScreenSaverState;
      const onVal = states?.SCREEN_SAVER_ON ?? 1;
      const offVal = states?.SCREEN_SAVER_OFF ?? 0;
      appCommon.setScreenSaver(disableScreenSaver ? offVal : onVal);
    }
    if (win.tizen?.power) {
      if (disableScreenSaver) {
        win.tizen.power.request?.('SCREEN', 'SCREEN_NORMAL');
      } else {
        win.tizen.power.release?.('SCREEN');
      }
    }
  } catch {
    // ignore non-Tizen runtimes
  }
}

export function mapKeyboardEventToTvAction(e: KeyboardEvent): TvRemoteAction | null {
  const key = e.key || '';
  const code = e.keyCode || e.which || 0;

  if (key === 'ArrowUp' || code === 38) return 'UP';
  if (key === 'ArrowDown' || code === 40) return 'DOWN';
  if (key === 'ArrowLeft' || code === 37) return 'LEFT';
  if (key === 'ArrowRight' || code === 39) return 'RIGHT';
  if (key === 'Enter' || key === 'Select' || code === 13) return 'ENTER';
  if (
    key === 'Escape' ||
    key === 'Backspace' ||
    key === 'GoBack' ||
    key === 'BrowserBack' ||
    code === 10009 ||
    code === 461 ||
    code === 27
  ) {
    return 'BACK';
  }
  if (key === 'MediaPlayPause' || code === 10252 || code === 179) return 'PLAY_PAUSE';
  if (key === 'MediaPlay' || code === 415) return 'PLAY';
  if (key === 'MediaPause' || code === 19) return 'PAUSE';
  if (key === 'MediaStop' || code === 413) return 'STOP';
  if (key === 'MediaRewind' || code === 412) return 'REWIND';
  if (key === 'MediaFastForward' || code === 417) return 'FAST_FORWARD';
  if (key === 'ChannelUp' || key === 'PageUp' || code === 427) return 'CHANNEL_UP';
  if (key === 'ChannelDown' || key === 'PageDown' || code === 428) return 'CHANNEL_DOWN';
  if (key === 'AudioVolumeUp' || code === 447) return 'VOLUME_UP';
  if (key === 'AudioVolumeDown' || code === 448) return 'VOLUME_DOWN';
  if (key === 'AudioVolumeMute' || code === 449) return 'MUTE';
  if (key === 'ColorF0Red' || code === 403) return 'RED';
  if (key === 'ColorF1Green' || code === 404) return 'GREEN';
  if (key === 'ColorF2Yellow' || code === 405) return 'YELLOW';
  if (key === 'ColorF3Blue' || code === 406) return 'BLUE';
  return null;
}
