import React, { useEffect, useState } from 'react';
import { Lock, Mail, User as UserIcon, X } from 'lucide-react';
import {
  loginLocalAccount,
  onLocalAuthModalRequested,
  registerLocalAccount,
  resolveLocalAuthModal,
} from '../firebase';

export const LocalAuthModal: React.FC = () => {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    return onLocalAuthModalRequested((requestedMode) => {
      setMode(requestedMode);
      setError(null);
      setOpen(true);
    });
  }, []);

  if (!open) return null;

  const handleClose = () => {
    setOpen(false);
    setPassword('');
    setError(null);
    resolveLocalAuthModal(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);

    try {
      const result =
        mode === 'login'
          ? await loginLocalAccount(email, password)
          : await registerLocalAccount({ email, password, displayName });

      if (!result.ok) {
        setError(result.error);
        return;
      }

      setOpen(false);
      setPassword('');
      setError(null);
      resolveLocalAuthModal(result.user);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/75 backdrop-blur-md p-4"
      role="dialog"
      aria-modal="true"
      aria-label={mode === 'login' ? 'Iniciar sesión' : 'Crear cuenta'}
    >
      <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#0E1018] text-white shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
          <div>
            <h2 className="text-base font-semibold tracking-tight">
              {mode === 'login' ? 'Iniciar sesión en RiffanTV' : 'Crear cuenta en RiffanTV'}
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Sincroniza tu perfil, historial, favoritos y salas en este servidor.
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="p-2 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            aria-label="Cerrar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 pt-4">
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-white/[0.04] border border-white/10">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                mode === 'login'
                  ? 'bg-[var(--brand-primary)] text-white'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              Iniciar sesión
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
              }}
              className={`py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                mode === 'register'
                  ? 'bg-[var(--brand-primary)] text-white'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              Crear cuenta
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-3.5">
          {error && (
            <div className="p-3 rounded-xl border border-rose-500/30 bg-rose-500/10 text-xs text-rose-200">
              {error}
            </div>
          )}

          {mode === 'register' && (
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-zinc-300">Nombre visible</span>
              <div className="relative">
                <UserIcon className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  maxLength={40}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Tu nombre en sala"
                  className="w-full h-11 pl-9 pr-3 rounded-xl bg-[#07080D] border border-white/15 focus:border-[var(--brand-primary)] text-sm text-white outline-none"
                />
              </div>
            </label>
          )}

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-zinc-300">Correo electrónico</span>
            <div className="relative">
              <Mail className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="usuario@midominio.top"
                className="w-full h-11 pl-9 pr-3 rounded-xl bg-[#07080D] border border-white/15 focus:border-[var(--brand-primary)] text-sm text-white outline-none"
              />
            </div>
          </label>

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-zinc-300">Contraseña</span>
            <div className="relative">
              <Lock className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                required
                minLength={8}
                maxLength={128}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === 'login' ? 'Tu contraseña' : 'Mínimo 8 caracteres'}
                className="w-full h-11 pl-9 pr-3 rounded-xl bg-[#07080D] border border-white/15 focus:border-[var(--brand-primary)] text-sm text-white outline-none"
              />
            </div>
          </label>

          <button
            type="submit"
            disabled={busy}
            className="w-full h-11 rounded-xl bg-[var(--brand-primary)] hover:bg-[#772CE8] text-sm font-semibold text-white transition-colors disabled:opacity-50 cursor-pointer"
          >
            {busy
              ? 'Verificando...'
              : mode === 'login'
                ? 'Entrar en mi cuenta'
                : 'Crear cuenta y entrar'}
          </button>
        </form>
      </div>
    </div>
  );
};
