import React, { useState } from 'react';
import { Check, Disc3, X } from 'lucide-react';
import { useMusicStore } from '../../store/useMusicStore';

export const SpotifyYtmImportModal: React.FC = () => {
  const showImportModal = useMusicStore((s) => s.showImportModal);
  const setShowImportModal = useMusicStore((s) => s.setShowImportModal);
  const importTasteProfile = useMusicStore((s) => s.importTasteProfile);
  const tasteProfile = useMusicStore((s) => s.tasteProfile);

  const [artistsInput, setArtistsInput] = useState(
    tasteProfile.favoriteArtists.join(', ')
  );
  const [genresInput, setGenresInput] = useState(
    tasteProfile.favoriteGenres.join(', ')
  );
  const [savedBanner, setSavedBanner] = useState(false);

  if (!showImportModal) return null;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const artists = artistsInput
      .split(/[,;\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const genres = genresInput
      .split(/[,;\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    importTasteProfile(artists, genres);
    setSavedBanner(true);
    window.setTimeout(() => {
      setSavedBanner(false);
      setShowImportModal(false);
    }, 650);
  };

  return (
    <div
      className="fixed inset-0 z-[120] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={() => setShowImportModal(false)}
    >
      <div
        className="w-full max-w-md rounded-2xl bg-[#11131D] border border-white/12 p-5 shadow-2xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Disc3 className="w-5 h-5 text-[#60A5FA]" />
            <h3 className="text-base font-bold text-white">
              Importar gustos musicales
            </h3>
          </div>
          <button
            type="button"
            onClick={() => setShowImportModal(false)}
            aria-label="Cerrar"
            className="w-8 h-8 rounded-full bg-white/[0.06] hover:bg-white/[0.12] flex items-center justify-center text-zinc-300 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="space-y-3">
          <label className="block space-y-1">
            <span className="text-xs font-semibold text-zinc-300">
              Artistas favoritos (separados por comas)
            </span>
            <textarea
              rows={2}
              value={artistsInput}
              onChange={(e) => setArtistsInput(e.target.value)}
              placeholder="Ej: Bad Bunny, Quevedo, Rosalía, Daft Punk"
              className="w-full rounded-xl bg-white/[0.05] border border-white/12 px-3 py-2 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#3B82F6]"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-semibold text-zinc-300">
              Géneros favoritos
            </span>
            <input
              type="text"
              value={genresInput}
              onChange={(e) => setGenresInput(e.target.value)}
              placeholder="Ej: Pop, Urbano, Rock, Electrónica"
              className="w-full rounded-xl bg-white/[0.05] border border-white/12 px-3 py-2 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#3B82F6]"
            />
          </label>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowImportModal(false)}
              className="min-h-10 px-4 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-xs font-bold text-zinc-300 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="min-h-10 px-4 rounded-xl rtv-cta-primary text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Check className="w-4 h-4" />
              <span>{savedBanner ? 'Guardado' : 'Guardar gustos'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
