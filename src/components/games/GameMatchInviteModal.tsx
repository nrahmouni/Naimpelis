import React from 'react';
import { Gamepad2, X } from 'lucide-react';
import type { RoomGameInvite } from '../../shared/protocol';
import type { AppLanguage } from '../../types';
import { pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';

interface GameMatchInviteModalProps {
  invite: RoomGameInvite | null;
  lang: AppLanguage;
  onAccept: (invite: RoomGameInvite) => void;
  onDismiss: () => void;
}

export const GameMatchInviteModal: React.FC<GameMatchInviteModalProps> = ({
  invite,
  lang,
  onAccept,
  onDismiss,
}) => {
  if (!invite) return null;

  return (
    <div
      className="fixed inset-0 z-[130] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onDismiss}
    >
      <div
        className="w-full max-w-sm rounded-2xl bg-[#11131D] border border-white/15 p-5 shadow-2xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-xl bg-fuchsia-500/20 border border-fuchsia-400/35 flex items-center justify-center text-fuchsia-300 shrink-0">
              <Gamepad2 className="w-5 h-5" />
            </span>
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-fuchsia-300">
                {pickLang(lang, {
                  es: 'Invitación a partida',
                  ca: 'Invitació a partida',
                  en: 'Match invitation',
                })}
              </p>
              <h3 className="text-base font-extrabold text-white capitalize">
                {invite.gameType}
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Cerrar"
            className="w-8 h-8 rounded-full bg-white/[0.06] hover:bg-white/[0.12] flex items-center justify-center text-zinc-300 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-sm text-zinc-300">
          <span className="font-bold text-white">{invite.inviterName}</span>{' '}
          {pickLang(lang, {
            es: `te ha invitado a jugar en ${invite.roomName || invite.roomId}.`,
            ca: `t’ha convidat a jugar a ${invite.roomName || invite.roomId}.`,
            en: `invited you to play in ${invite.roomName || invite.roomId}.`,
          })}
        </p>

        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              onDismiss();
            }}
            className="min-h-10 px-4 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-xs font-bold text-zinc-300 cursor-pointer"
          >
            {pickLang(lang, { es: 'Rechazar', ca: 'Rebutjar', en: 'Decline' })}
          </button>
          <button
            type="button"
            onClick={() => {
              triggerHaptic('medium');
              onAccept(invite);
            }}
            className="min-h-10 px-4 rounded-xl rtv-cta-primary text-xs font-bold cursor-pointer"
          >
            {pickLang(lang, { es: 'Aceptar y jugar', ca: 'Acceptar i jugar', en: 'Accept & play' })}
          </button>
        </div>
      </div>
    </div>
  );
};
