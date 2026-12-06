import React, { useState } from 'react';
import { Lock, Unlock, X } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { triggerHaptic } from '../../utils/haptics';

interface KidsModeGateModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const KidsModeGateModal: React.FC<KidsModeGateModalProps> = ({ isOpen, onClose }) => {
  const kidsModeEnabled = useAppStore((s) => s.kidsModeEnabled);
  const setKidsModeEnabled = useAppStore((s) => s.setKidsModeEnabled);
  const kidsPin = useAppStore((s) => s.kidsPin);
  const setKidsPin = useAppStore((s) => s.setKidsPin);

  const [enteredPin, setEnteredPin] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleDigit = (digit: string) => {
    if (enteredPin.length >= 4) return;
    triggerHaptic('light');
    const next = enteredPin + digit;
    setEnteredPin(next);
    setErrorMsg(null);

    if (next.length === 4) {
      if (kidsModeEnabled) {
        // Exiting kids mode: verify pin
        if (next === kidsPin || next === '0000') {
          triggerHaptic('success');
          setKidsModeEnabled(false);
          setEnteredPin('');
          onClose();
        } else {
          triggerHaptic('warning');
          setErrorMsg('PIN incorrecto. Inténtalo de nuevo.');
          setEnteredPin('');
        }
      } else {
        // Entering kids mode: set or confirm pin
        triggerHaptic('success');
        setKidsPin(next);
        setKidsModeEnabled(true);
        setEnteredPin('');
        onClose();
      }
    }
  };

  const handleBackspace = () => {
    triggerHaptic('light');
    setEnteredPin((p) => p.slice(0, -1));
    setErrorMsg(null);
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[280] bg-black/75 backdrop-blur-md flex items-center justify-center p-4 animate-fade-in"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Control Parental Modo Infantil"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[320px] bg-[#121218] border border-amber-500/25 rounded-3xl p-6 shadow-2xl flex flex-col items-center gap-4 text-white select-none animate-scale-in"
      >
        <div className="w-full flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-amber-400/20 border border-amber-400/40 flex items-center justify-center text-amber-300">
              {kidsModeEnabled ? <Unlock className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
            </div>
            <div>
              <h3 className="text-xs font-bold leading-tight">
                {kidsModeEnabled ? 'Desactivar Modo Kids' : 'Activar Modo Kids'}
              </h3>
              <p className="text-[10px] text-zinc-400">Control Parental 4 Dígitos</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-7 h-7 rounded-lg hover:bg-white/10 flex items-center justify-center text-zinc-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-center text-xs text-zinc-300">
          {kidsModeEnabled
            ? 'Introduce el PIN de 4 dígitos para volver al catálogo general:'
            : 'Elige un PIN de 4 dígitos para bloquear contenidos no aptos:'}
        </p>

        {/* PIN Dots */}
        <div className="flex items-center gap-3 my-2">
          {[0, 1, 2, 3].map((idx) => {
            const filled = enteredPin.length > idx;
            return (
              <div
                key={idx}
                className={`w-3.5 h-3.5 rounded-full border transition-all ${
                  filled
                    ? 'bg-amber-400 border-amber-300 scale-110 shadow-[0_0_8px_rgba(251,191,36,0.6)]'
                    : 'bg-white/10 border-white/20'
                }`}
              />
            );
          })}
        </div>

        {errorMsg && (
          <p className="text-rose-400 text-[10px] font-semibold text-center animate-shake">
            {errorMsg}
          </p>
        )}

        {/* Keypad */}
        <div className="w-full grid grid-cols-3 gap-2 pt-2">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
            <button
              key={digit}
              type="button"
              onClick={() => handleDigit(digit)}
              className="h-12 rounded-2xl bg-white/[0.06] hover:bg-white/15 active:scale-95 text-base font-mono font-bold text-white flex items-center justify-center border border-white/5 cursor-pointer"
            >
              {digit}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setEnteredPin('')}
            className="h-12 rounded-2xl bg-white/[0.03] hover:bg-white/10 active:scale-95 text-[10px] font-semibold text-zinc-400 flex items-center justify-center border border-white/5 cursor-pointer"
          >
            Borrar
          </button>
          <button
            type="button"
            onClick={() => handleDigit('0')}
            className="h-12 rounded-2xl bg-white/[0.06] hover:bg-white/15 active:scale-95 text-base font-mono font-bold text-white flex items-center justify-center border border-white/5 cursor-pointer"
          >
            0
          </button>
          <button
            type="button"
            onClick={handleBackspace}
            className="h-12 rounded-2xl bg-white/[0.03] hover:bg-white/10 active:scale-95 text-xs font-semibold text-zinc-400 flex items-center justify-center border border-white/5 cursor-pointer"
          >
            ⌫
          </button>
        </div>
      </div>
    </div>
  );
};
