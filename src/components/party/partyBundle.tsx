/**
 * @module src/components/party/partyBundle
 * @description Consolidated Watch Party sidebar header, chat, friends, queue, room & moderation sheets.
 */
import React from 'react';
import { ListVideo, MessageSquare, Settings, ShieldAlert, Users, X } from 'lucide-react';

export const PartySidebarHeader: React.FC<{
  activeTab?: string;
  onSelectTab?: (tab: string) => void;
  viewerCount?: number;
  roomName?: string;
  onClose?: () => void;
  [key: string]: any;
}> = ({ activeTab = 'chat', onSelectTab, viewerCount = 1, roomName, onClose }) => (
  <div className="flex items-center justify-between gap-2 border-b border-white/10 px-3 py-2.5">
    <div className="min-w-0">
      <div className="text-xs font-bold text-white truncate">{roomName || 'Sala Watch Party'}</div>
      <div className="text-[10px] text-slate-400">{viewerCount} conectados</div>
    </div>
    <div className="flex items-center gap-1">
      {['chat', 'room', 'friends', 'queue'].map((tab) => (
        <button
          key={tab}
          type="button"
          onClick={() => onSelectTab?.(tab)}
          className={`px-2 py-1 rounded-lg text-[10px] font-semibold uppercase ${
            activeTab === tab ? 'bg-violet-600 text-white' : 'text-slate-400 hover:bg-white/10'
          }`}
        >
          {tab}
        </button>
      ))}
      {onClose && (
        <button type="button" onClick={onClose} className="p-1 text-slate-400 hover:text-white">
          <X className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  </div>
);

export const PartyChatTab: React.FC<{
  messages?: Array<Record<string, any>>;
  onSendMessage?: (text: string) => void;
  [key: string]: any;
}> = ({ messages = [], onSendMessage }) => {
  const [draft, setDraft] = React.useState('');
  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="flex-1 overflow-y-auto p-3 space-y-2">
        {messages.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-8 text-xs text-slate-500 gap-1.5">
            <MessageSquare className="w-4 h-4" />
            <span>Sin mensajes todavía</span>
          </div>
        ) : (
          messages.map((m, idx) => (
            <div key={String(m.id || idx)} className="rounded-xl bg-white/[0.04] px-2.5 py-1.5 text-xs">
              <span className="font-bold text-violet-300 mr-1.5">{m.sender || m.user || 'Usuario'}:</span>
              <span className="text-slate-200">{m.text || m.message || ''}</span>
            </div>
          ))
        )}
      </div>
      {onSendMessage && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!draft.trim()) return;
            onSendMessage(draft.trim());
            setDraft('');
          }}
          className="border-t border-white/10 p-2 flex gap-1.5"
        >
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Escribe en la sala..."
            className="flex-1 rounded-xl bg-white/5 border border-white/10 px-2.5 py-1.5 text-xs text-white outline-none"
          />
          <button type="submit" className="rounded-xl bg-violet-600 px-3 py-1.5 text-xs font-bold text-white">
            Enviar
          </button>
        </form>
      )}
    </div>
  );
};

export const PartyRoomTab: React.FC<{ participants?: Array<Record<string, any>>; [key: string]: any }> = ({
  participants = [],
}) => (
  <div className="p-3 space-y-2">
    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-300">
      <Users className="w-3.5 h-3.5 text-violet-400" />
      <span>Participantes ({participants.length})</span>
    </div>
    {participants.map((p, i) => (
      <div key={String(p.id || i)} className="flex items-center justify-between rounded-xl bg-white/[0.04] px-3 py-2 text-xs text-white">
        <span className="truncate">{p.name || p.username || 'Invitado'}</span>
        {p.isHost && <span className="text-[10px] font-bold text-amber-300">HOST</span>}
      </div>
    ))}
  </div>
);

export const PartyFriendsTab: React.FC<{ friends?: Array<Record<string, any>>; [key: string]: any }> = ({
  friends = [],
}) => (
  <div className="p-3 space-y-2 text-xs text-slate-400">
    {friends.length === 0 ? (
      <p className="text-center py-6">Invita amigos compartiendo el enlace de la sala.</p>
    ) : (
      friends.map((f, i) => (
        <div key={String(f.id || i)} className="rounded-xl bg-white/[0.04] px-3 py-2 text-white">
          {f.name || 'Amigo'}
        </div>
      ))
    )}
  </div>
);

export const PartyQueuePanel: React.FC<{ queue?: Array<Record<string, any>>; [key: string]: any }> = ({
  queue = [],
}) => (
  <div className="p-3 space-y-2">
    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-300">
      <ListVideo className="w-3.5 h-3.5 text-cyan-400" />
      <span>Cola de reproducción ({queue.length})</span>
    </div>
    {queue.map((item, i) => (
      <div key={String(item.id || i)} className="rounded-xl bg-white/[0.04] px-3 py-2 text-xs text-white truncate">
        {item.title || item.name || 'Elemento'}
      </div>
    ))}
  </div>
);

export const PartyModerationSheets: React.FC<{ isOpen?: boolean; onClose?: () => void; [key: string]: any }> = ({
  isOpen,
  onClose,
}) => {
  if (!isOpen) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="w-full max-w-sm rounded-2xl border border-white/10 bg-[#121623] p-4 space-y-3">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-white">
            <ShieldAlert className="w-4 h-4 text-amber-400" /> Moderación de sala
          </span>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white"><X className="w-4 h-4" /></button>
        </div>
      </div>
    </div>
  );
};

export const PartySalaOptionsSheet: React.FC<{ isOpen?: boolean; onClose?: () => void; [key: string]: any }> = ({
  isOpen,
  onClose,
}) => {
  if (!isOpen) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="w-full max-w-sm rounded-2xl border border-white/10 bg-[#121623] p-4 space-y-3">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-white">
            <Settings className="w-4 h-4 text-violet-400" /> Opciones de sala
          </span>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white"><X className="w-4 h-4" /></button>
        </div>
      </div>
    </div>
  );
};
