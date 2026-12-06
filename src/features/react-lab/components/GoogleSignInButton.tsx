import React, { useEffect, useRef, useState } from 'react';
import type { GoogleAccountBinding } from '../../../shared/reactLabMerge';

interface GoogleCredentialResponse {
  credential?: string;
}

interface GoogleAccountsNamespace {
  id: {
    initialize: (cfg: {
      client_id: string;
      callback: (res: GoogleCredentialResponse) => void;
    }) => void;
    renderButton: (
      el: HTMLElement,
      opts: {
        theme?: 'outline' | 'filled_blue' | 'filled_black';
        size?: 'large' | 'medium' | 'small';
        text?: 'signin_with' | 'signup_with' | 'continue_with';
        shape?: 'rectangular' | 'pill';
        width?: number;
      }
    ) => void;
  };
}

declare global {
  interface Window {
    google?: {
      accounts?: GoogleAccountsNamespace;
    };
  }
}

interface GoogleSignInButtonProps {
  googleAccount: GoogleAccountBinding | null | undefined;
  onCredential: (credential: string) => Promise<{ ok: boolean; error?: string }>;
}

const GSI_SCRIPT_ID = 'rtv-google-gsi-script';

export const GoogleSignInButton: React.FC<GoogleSignInButtonProps> = ({
  googleAccount,
  onCredential,
}) => {
  const clientId = (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)?.trim() || '';
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState<boolean>(false);

  const callbackRef = useRef(onCredential);
  callbackRef.current = onCredential;

  useEffect(() => {
    if (!clientId || googleAccount) return;

    let cancelled = false;
    const renderBtn = () => {
      if (cancelled || !containerRef.current || !window.google?.accounts?.id) return;
      containerRef.current.innerHTML = '';
      window.google.accounts.id.initialize({
        client_id: clientId,
        callback: (res) => {
          if (!res.credential) {
            setStatusMsg('Google no devolvió un token válido.');
            return;
          }
          setBusy(true);
          setStatusMsg(null);
          void callbackRef
            .current(res.credential)
            .then((result) => {
              if (!result.ok) {
                setStatusMsg(result.error || 'No se pudo verificar la sesión.');
              }
            })
            .finally(() => {
              setBusy(false);
            });
        },
      });
      window.google.accounts.id.renderButton(containerRef.current, {
        theme: 'filled_black',
        size: 'large',
        text: 'continue_with',
        shape: 'rectangular',
        width: 260,
      });
    };

    if (window.google?.accounts?.id) {
      renderBtn();
      return;
    }

    let script = document.getElementById(GSI_SCRIPT_ID) as HTMLScriptElement | null;
    if (!script) {
      script = document.createElement('script');
      script.id = GSI_SCRIPT_ID;
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.defer = true;
      document.head.appendChild(script);
    }
    const onLoad = () => renderBtn();
    const onError = () => {
      if (!cancelled) {
        setStatusMsg('No se pudo cargar Google Identity Services (modo offline o bloqueado).');
      }
    };
    script.addEventListener('load', onLoad);
    script.addEventListener('error', onError);

    return () => {
      cancelled = true;
      script?.removeEventListener('load', onLoad);
      script?.removeEventListener('error', onError);
      if (containerRef.current) {
        containerRef.current.innerHTML = '';
      }
      const gsi = window.google?.accounts?.id as { cancel?: () => void } | undefined;
      gsi?.cancel?.();
    };
  }, [clientId, googleAccount]);

  if (googleAccount) {
    return (
      <div className="flex items-center gap-3 rounded-lg border border-[#1F1F1F] bg-[#0A0A0A] px-3 py-2.5">
        {googleAccount.picture ? (
          <img
            src={googleAccount.picture}
            alt={googleAccount.name}
            referrerPolicy="no-referrer"
            className="h-8 w-8 rounded-full border border-[#262626] object-cover"
          />
        ) : (
          <div className="flex h-8 w-8 items-center justify-center rounded-full border border-[#262626] bg-[#141414] text-xs font-semibold text-[#F5F5F5]">
            {googleAccount.name.slice(0, 1).toUpperCase()}
          </div>
        )}
        <div className="min-w-0 flex-1">
          <div className="truncate text-xs font-medium text-[#F5F5F5]">{googleAccount.name}</div>
          <div className="truncate text-[11px] text-[#A3A3A3]">{googleAccount.email} · Google vinculado</div>
        </div>
      </div>
    );
  }

  if (!clientId) {
    return (
      <div className="rounded-lg border border-[#1F1F1F] bg-[#0A0A0A] px-3 py-2.5 text-xs text-[#A3A3A3]">
        Google Sign-In listo para activar configurando <span className="font-mono text-[#F5F5F5]">VITE_GOOGLE_CLIENT_ID</span>. Tu código portátil funciona 100% sin cuenta.
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div ref={containerRef} className="min-h-[42px]" />
      {busy && <div className="text-xs text-[#A3A3A3]">Verificando credencial Google en servidor...</div>}
      {statusMsg && <div className="text-xs text-[#EF4444]">{statusMsg}</div>}
    </div>
  );
};
