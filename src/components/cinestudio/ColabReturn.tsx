import { useState } from 'react';
import { buildAuthHeaders } from '../../firebase';

type Ticket = { id: string; code: string };
export function ColabReturn({
  movie,
  isEn,
  apply,
}: {
  movie: string;
  isEn: boolean;
  apply: (files: File[]) => Promise<void>;
}) {
  const [ticket, setTicket] = useState<Ticket>();
  const [srt, setSrt] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const t = (es: string, en: string) => (isEn ? en : es);
  async function transfer(action: 'create' | 'check' | 'cancel') {
    setBusy(true);
    setStatus('');
    try {
      const res = await fetch('/api/cinestudio/colab/transfer', {
        method: 'POST',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ movie, action, id: ticket?.id }),
        signal: AbortSignal.timeout(12000),
      });
      if (res.status === 404) {
        setTicket(undefined);
        setSrt('');
        setStatus(t('Código caducado o no disponible.', 'Code expired or unavailable.'));
        return;
      }
      if (!res.ok) throw Error();
      const data = await res.json();
      if (action === 'create') {
        setTicket(data);
      } else if (action === 'cancel') {
        setTicket(undefined);
        setSrt('');
      } else if (data.srt) {
        setSrt(data.srt);
      } else setStatus(t('Aún no se ha recibido el SRT.', 'Waiting for the SRT.'));
    } catch {
      setStatus(
        t(
          'No se pudo completar la operación. Puedes importar el SRT manualmente.',
          'Operation failed. You can import the SRT manually.',
        ),
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-2 border-t border-white/10 pt-3">
      {!ticket ? (
        <button
          type="button"
          className="cs-btn cs-btn-sm"
          disabled={busy}
          onClick={() => void transfer('create')}
        >
          {t('Recibir desde Colab', 'Receive from Colab')}
        </button>
      ) : (
        <>
          {!srt ? (
            <>
              <p>
                {t(
                  'Tras transcribir, activa la casilla de la última celda y ejecútala. Pega este código de un uso en el campo oculto antes de 5 minutos.',
                  'After transcribing, enable and run the last cell. Enter this single-use code in its hidden field within 5 minutes.',
                )}
              </p>
              <code className="block select-all break-all">{ticket.code}</code>
              <button
                type="button"
                className="cs-btn cs-btn-sm"
                disabled={busy}
                onClick={() => void transfer('check')}
              >
                {t('Comprobar', 'Check')}
              </button>
            </>
          ) : (
            <>
              <pre className="whitespace-pre-wrap break-all">{srt.slice(0, 200)}</pre>
              <button
                type="button"
                className="cs-btn cs-btn-sm"
                disabled={busy}
                onClick={async () => {
                  await apply([new File([srt], 'Colab.srt')]);
                  await transfer('cancel');
                }}
              >
                {t('Usar estos subtítulos', 'Use these subtitles')}
              </button>
            </>
          )}
          <button
            type="button"
            className="cs-btn cs-btn-sm"
            disabled={busy}
            onClick={() => void transfer('cancel')}
          >
            {t('Cancelar y eliminar', 'Cancel and delete')}
          </button>
        </>
      )}
      <p role="status">{status}</p>
    </div>
  );
}
