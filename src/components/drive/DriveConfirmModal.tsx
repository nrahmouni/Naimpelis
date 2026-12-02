import React, { useEffect } from 'react';
import { AlertTriangle, FileWarning, Trash2, X } from 'lucide-react';
import { useDriveStore } from '../../store/useDriveStore';

/**
 * Custom React confirmation modal for Google Drive destructive/mutating actions (delete, overwrite).
 * Never uses window.confirm/alert (iFrame-safe).
 */
export const DriveConfirmModal: React.FC = () => {
  const pendingConfirm = useDriveStore((s) => s.pendingConfirm);
  const resolvePendingConfirm = useDriveStore((s) => s.resolvePendingConfirm);

  useEffect(() => {
    if (!pendingConfirm) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        resolvePendingConfirm(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pendingConfirm, resolvePendingConfirm]);

  if (!pendingConfirm) return null;

  const isDelete = pendingConfirm.action === 'delete';

  return (
    <div
      className="fixed inset-0 z-[150] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="drive-confirm-title"
    >
      <div className="w-full max-w-md rounded-2xl bg-[#0D0F16] border border-white/15 shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                isDelete
                  ? 'bg-rose-500/20 border border-rose-400/40 text-rose-300'
                  : 'bg-amber-500/20 border border-amber-400/40 text-amber-300'
              }`}
            >
              {isDelete ? (
                <Trash2 className="w-4 h-4" />
              ) : (
                <AlertTriangle className="w-4 h-4" />
              )}
            </span>
            <h3 id="drive-confirm-title" className="text-sm font-bold text-white truncate">
              {pendingConfirm.title}
            </h3>
          </div>
          <button
            type="button"
            onClick={() => resolvePendingConfirm(false)}
            aria-label="Cerrar confirmación"
            className="w-8 h-8 rounded-lg hover:bg-white/10 text-zinc-400 hover:text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-3.5">
          <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
            {pendingConfirm.message}
          </p>

          {pendingConfirm.fileNames.length > 0 && (
            <div className="rounded-xl bg-black/50 border border-white/[0.08] p-3 space-y-1.5 max-h-40 overflow-y-auto custom-scrollbar">
              {pendingConfirm.fileNames.map((name, i) => (
                <div key={`${name}-${i}`} className="flex items-center gap-2 text-xs text-zinc-200">
                  <FileWarning className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span className="truncate font-mono text-[11px]">{name}</span>
                </div>
              ))}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => resolvePendingConfirm(false)}
              className="min-h-10 px-4 rounded-xl bg-white/[0.07] hover:bg-white/[0.14] border border-white/10 text-xs font-semibold text-zinc-200 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => resolvePendingConfirm(true)}
              className={`min-h-10 px-4 rounded-xl text-xs font-bold text-white cursor-pointer transition-colors ${
                isDelete
                  ? 'bg-rose-600 hover:bg-rose-500 border border-rose-400/50'
                  : 'bg-[#9146FF] hover:bg-[#7C3AED] border border-[#A78BFA]/50'
              }`}
            >
              {pendingConfirm.confirmLabel}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
