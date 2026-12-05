/**
 * @module src/components/music/musicBundle
 * @description Consolidated Riffan Music logo, spatial presets, language dropdown & modals.
 */
import React from 'react';
import { Globe, Music, X } from 'lucide-react';

export interface SpatialPresetConfig {
  id: string;
  label: string;
  gainDb: number;
  reverbMix: number;
  stereoWidth: number;
}

const SPATIAL_PRESETS: Record<string, SpatialPresetConfig> = {
  off: { id: 'off', label: 'Estéreo Natural', gainDb: 0, reverbMix: 0, stereoWidth: 1 },
  studio: { id: 'studio', label: 'Estudio Pro', gainDb: 1.5, reverbMix: 0.14, stereoWidth: 1.15 },
  cinema: { id: 'cinema', label: 'Cine 360°', gainDb: 2.5, reverbMix: 0.28, stereoWidth: 1.35 },
  arena: { id: 'arena', label: 'Estadio Live', gainDb: 3.0, reverbMix: 0.42, stereoWidth: 1.5 },
};

export function normalizeSpatialPresetId(raw?: string | null): string {
  const key = String(raw || 'off').trim().toLowerCase();
  return SPATIAL_PRESETS[key] ? key : 'off';
}

export function getSpatialPresetConfig(id?: string | null): SpatialPresetConfig {
  return SPATIAL_PRESETS[normalizeSpatialPresetId(id)];
}

export const RiffanMusicLogo: React.FC<{ className?: string; compact?: boolean }> = ({
  className = '',
  compact = false,
}) => (
  <span className={`inline-flex items-center gap-1.5 font-black tracking-tight text-white ${className}`}>
    <span className="inline-flex items-center justify-center w-6 h-6 rounded-lg bg-gradient-to-br from-pink-500 to-violet-600 text-white">
      <Music className="w-3.5 h-3.5" />
    </span>
    {!compact && <span className="text-sm">Riffan Music</span>}
  </span>
);

export const MusicLanguageDropdown: React.FC<{
  value?: string;
  onChange?: (lang: string) => void;
  [key: string]: any;
}> = ({ value = 'es', onChange }) => (
  <label className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-xs text-slate-200">
    <Globe className="w-3.5 h-3.5 text-pink-400" />
    <select
      value={value}
      onChange={(e) => onChange?.(e.target.value)}
      className="bg-transparent outline-none text-xs text-white"
    >
      <option value="es" className="bg-slate-900">Español</option>
      <option value="ca" className="bg-slate-900">Català</option>
      <option value="en" className="bg-slate-900">English</option>
    </select>
  </label>
);

export const RiffanMusicWorldView: React.FC<Record<string, any>> = () => (
  <div className="rounded-3xl border border-white/10 bg-[#0D111C] p-6 text-center space-y-3">
    <RiffanMusicLogo className="justify-center" />
    <p className="text-xs text-slate-400">
      Motor Hi-Fi con audio espacial listo. Selecciona cualquier pista o emisora para reproducir.
    </p>
  </div>
);

export const SpotifyYtmImportModal: React.FC<{
  isOpen?: boolean;
  onClose?: () => void;
  [key: string]: any;
}> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#121725] p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-white">Importar Playlist (Spotify / YouTube Music)</h3>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
        <p className="text-xs text-slate-400">Pega el enlace público de una playlist para sincronizar tus canciones.</p>
      </div>
    </div>
  );
};

export default RiffanMusicWorldView;
