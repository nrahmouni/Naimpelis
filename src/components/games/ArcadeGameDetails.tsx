import React from 'react';
import { Gamepad2, Heart, Play, Share2, Users } from 'lucide-react';
import type { AppLanguage } from '../../types';
import { pickLang } from '../../utils/i18n';
import { BottomSheet, PrimaryButton, SecondaryButton } from '../ui/DesignSystem';
import { GameLogoArtwork } from './GameLogos';
import type { GameCatalogEntry } from './GamesHubLobby';

interface Props {
  lang: AppLanguage;
  game: GameCatalogEntry | null;
  online: boolean;
  live: boolean;
  favorite: boolean;
  canInvite: boolean;
  onClose: () => void;
  onPlay: () => void;
  onFavorite: () => void;
  onInvite: () => void;
}
export function ArcadeGameDetails({lang, game, online, live, favorite, canInvite, onClose, onPlay, onFavorite, onInvite}: Props) {
  if (!game) return null;
  const category = game.category === 'arcade' ? 'Arcade' : game.category === 'party' ? pickLang(lang,{es:'Multijugador',ca:'Multijugador',en:'Party'}) : pickLang(lang,{es:'Mesa',ca:'Taula',en:'Board'});
  return <BottomSheet isOpen onClose={onClose} title={game.title} subtitle={category} lang={lang} maxWidth="sm:max-w-3xl"
    footer={<div className="rtv-game-detail-actions"><PrimaryButton onClick={onPlay} size="lg"><Play size={18} className="fill-current"/>{live ? pickLang(lang,{es:'Entrar ahora',ca:'Entrar ara',en:'Join now'}) : pickLang(lang,{es:'Jugar ahora',ca:'Jugar ara',en:'Play now'})}</PrimaryButton><SecondaryButton onClick={onFavorite} active={favorite} aria-pressed={favorite}><Heart size={18} fill={favorite ? 'currentColor':'none'}/>{pickLang(lang,{es:'Favorito',ca:'Preferit',en:'Favorite'})}</SecondaryButton>{canInvite && <SecondaryButton onClick={onInvite}><Share2 size={18}/>{pickLang(lang,{es:'Invitar',ca:'Convidar',en:'Invite'})}</SecondaryButton>}</div>}>
    <div className="rtv-game-detail">
      <div className="rtv-game-detail-art ring-1 ring-white/[0.07] shadow-[0_18px_48px_rgba(0,0,0,0.65)]"><GameLogoArtwork gameId={game.id}/></div>
      <div className="rtv-game-detail-copy">
        <div className="space-y-1.5">
          <p className="rtv-game-detail-category">{category}</p>
          <p className="text-base sm:text-lg font-medium text-[var(--text-primary)] leading-snug">{game.meta}</p>
        </div>
        <div className="rtv-game-detail-facts">
          <div><Gamepad2 size={20}/><span>{pickLang(lang,{es:'Modo seleccionado',ca:'Mode seleccionat',en:'Selected mode'})}</span><strong>{online ? 'Online' : pickLang(lang,{es:'Sin conexión',ca:'Sense connexió',en:'Offline'})}</strong></div>
          <div><Users size={20}/><span>{pickLang(lang,{es:'Características',ca:'Característiques',en:'Features'})}</span><strong>{game.playersHint}</strong></div>
        </div>
        {live && (
          <p role="status" className="inline-flex items-center gap-2 text-emerald-400 text-sm font-semibold">
            <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" aria-hidden="true" />
            <span>{pickLang(lang,{es:'Partida activa en la sala',ca:'Partida activa a la sala',en:'Active match in room'})}</span>
          </p>
        )}
      </div>
    </div>
  </BottomSheet>;
}
