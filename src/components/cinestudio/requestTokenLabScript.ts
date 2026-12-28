import { buildAuthHeaders } from '../../firebase';

const endpoint = '/api/cinestudio/ai/tokenlab-script';

interface TokenLabJobResponse {
  status?: 'pending' | 'ready' | 'failed' | 'cancelled';
  progress?: {step:number;total:number;provider:string;model:string};
  script?: string;
  error?: string;
}

export async function requestTokenLabScript(
  prompt: string,
  signal: AbortSignal,
  isEn = false,
  model?: string,
  force = false,
  onProgress?:(progress:NonNullable<TokenLabJobResponse['progress']>)=>void
): Promise<string> {
  const id = crypto.randomUUID();
  const url = endpoint + '/' + id;
  const cancel = () => {
    void fetch(url, { method: 'DELETE', headers: buildAuthHeaders(), keepalive: true }).catch(() => {});
  };
  signal.addEventListener('abort', cancel, { once: true });
  const deadline = Date.now() + 265_000;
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
      if(result.progress)onProgress?.(result.progress);
      if (result.status === 'ready' && typeof result.script === 'string') return result.script;
      if (result.status === 'failed') {
        throw new Error(result.error || (isEn ? 'CineStudio could not generate the script.' : 'CineStudio no pudo generar el guion.'));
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
