import { buildAuthHeaders } from '../../firebase';

const endpoint = '/api/cinestudio/ai/tokenlab-script';

interface TokenLabJobResponse {
  status?: 'pending' | 'ready' | 'failed' | 'cancelled';
  script?: string;
  error?: string;
}

export async function requestTokenLabScript(
  prompt: string,
  signal: AbortSignal,
  isEn = false,
  model?: string,
  force = false
): Promise<string> {
  const id = crypto.randomUUID();
  const url = endpoint + '/' + id;
  const cancel = () => {
    void fetch(url, { method: 'DELETE', headers: buildAuthHeaders(), keepalive: true }).catch(() => {});
  };
  signal.addEventListener('abort', cancel, { once: true });
  const deadline = Date.now() + 180_000;
  let accepted = false;
  try {
    while (Date.now() < deadline) {
      signal.throwIfAborted();
      let response: Response;
      try {
        const requestSignal = AbortSignal.any([signal, AbortSignal.timeout(9000)]);
        response = accepted
          ? await fetch(url, { headers: buildAuthHeaders(), signal: requestSignal })
          : await fetch(endpoint, {
            method: 'POST',
            headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify({ id, prompt, model, force }),
            signal: requestSignal,
          });
      } catch {
        signal.throwIfAborted();
        await new Promise(resolve => setTimeout(resolve, 2200));
        continue;
      }

      if ([502, 503, 504].includes(response.status)) {
        await new Promise(resolve => setTimeout(resolve, 2200));
        continue;
      }
      const result: TokenLabJobResponse = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(
          result.error || (isEn ? 'Could not poll script generation.' : 'No se pudo consultar la generación.')
        );
      }
      accepted = true;
      if (result.status === 'ready' && typeof result.script === 'string') return result.script;
      if (result.status === 'failed') {
        throw new Error(result.error || (isEn ? 'AMD could not generate the script.' : 'AMD no pudo generar el guion.'));
      }
      if (result.status === 'cancelled') {
        throw new Error(isEn ? 'Generation cancelled.' : 'Generación cancelada.');
      }
      await new Promise(resolve => setTimeout(resolve, 2200));
    }
    cancel();
    throw new Error(
      isEn
        ? 'Could not retrieve the result in time. You can try again.'
        : 'No se pudo recuperar el resultado a tiempo. Puedes volver a intentarlo.'
    );
  } finally {
    signal.removeEventListener('abort', cancel);
  }
}
