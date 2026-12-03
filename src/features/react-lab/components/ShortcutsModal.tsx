import React, { useEffect } from 'react';

interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

const SHORTCUTS = [
  { keys: 'Ctrl / Cmd + Enter', action: 'Compilar en Worker, auditar AST y ejecutar tests' },
  { keys: 'Ctrl / Cmd + S', action: 'Guardar snapshot manual en Commits locales' },
  { keys: 'Ctrl / Cmd + K', action: 'Abrir paleta de comandos rápida' },
  { keys: 'Ctrl / Cmd + Z', action: 'Deshacer cambio en archivo activo' },
  { keys: 'Ctrl / Cmd + Shift + Z', action: 'Rehacer cambio en archivo activo' },
  { keys: 'Tab (en editor)', action: 'Insertar indentación de 2 espacios' },
  { keys: '?', action: 'Mostrar / ocultar esta guía de atajos' },
  { keys: 'Esc', action: 'Cerrar modales abiertos' },
];

export const ShortcutsModal: React.FC<ShortcutsModalProps> = ({ open, onClose }) => {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Atajos de teclado del laboratorio"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 px-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-lg border border-[#262626] bg-[#0A0A0A] p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#1F1F1F] pb-3">
          <h2 className="text-sm font-semibold text-[#F5F5F5]">Atajos de Teclado (IDE)</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded border border-[#1F1F1F] bg-[#000000] px-2 py-1 text-xs text-[#A3A3A3] hover:text-[#F5F5F5]"
          >
            Cerrar
          </button>
        </div>
        <div className="mt-3 space-y-2">
          {SHORTCUTS.map((item) => (
            <div
              key={item.keys}
              className="flex items-center justify-between gap-3 rounded border border-[#1F1F1F] bg-[#000000] px-3 py-2 text-xs"
            >
              <span className="text-[#D4D4D4]">{item.action}</span>
              <kbd className="shrink-0 rounded border border-[#262626] bg-[#0A0A0A] px-2 py-0.5 font-mono text-[11px] text-[#F5F5F5]">
                {item.keys}
              </kbd>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
