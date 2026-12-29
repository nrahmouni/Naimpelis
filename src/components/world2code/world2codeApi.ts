import { buildAuthHeaders } from '../../firebase';

export interface World2CodeCodeFileMeta {
  path: string;
  bytes: number;
  truncated: boolean;
}

export interface World2CodeCodeFile extends World2CodeCodeFileMeta {
  preview: string;
}

export interface World2CodeGenerateResponse {
  ok: boolean;
  html?: string;
  reply?: string;
  provider?: string;
  model?: string;
  usedFallback?: boolean;
  fallbackReason?: string;
  warnings?: string[];
  error?: string;
}

export class World2CodeApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function parseJson(res: Response): Promise<Record<string, unknown> | null> {
  try {
    return (await res.json()) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function toError(res: Response, json: Record<string, unknown> | null, fallback: string): World2CodeApiError {
  const message =
    (typeof json?.error === 'string' && json.error) ||
    (res.status === 429 ? 'Demasiadas peticiones. Espera un momento.' : fallback);
  return new World2CodeApiError(res.status, message);
}

export async function fetchWorld2CodePrompts(id: string, signal?: AbortSignal): Promise<unknown> {
  const res = await fetch(`/api/world2code/worlds/${encodeURIComponent(id)}/prompts`, {
    signal,
    credentials: 'same-origin',
  });
  const json = await parseJson(res);
  if (!res.ok || !json?.ok) throw toError(res, json, 'No se pudieron cargar los prompts.');
  return json.prompts;
}

export async function fetchWorld2CodeCodeFiles(
  id: string,
  signal?: AbortSignal
): Promise<World2CodeCodeFileMeta[]> {
  const res = await fetch(`/api/world2code/worlds/${encodeURIComponent(id)}/code`, {
    signal,
    credentials: 'same-origin',
  });
  const json = await parseJson(res);
  if (!res.ok || !json?.ok) throw toError(res, json, 'No se pudo cargar la lista de código.');
  return Array.isArray(json.files) ? (json.files as World2CodeCodeFileMeta[]) : [];
}

export async function fetchWorld2CodeCodeFile(
  id: string,
  path: string,
  signal?: AbortSignal
): Promise<World2CodeCodeFile> {
  const res = await fetch(
    `/api/world2code/worlds/${encodeURIComponent(id)}/code-file?path=${encodeURIComponent(path)}`,
    { signal, credentials: 'same-origin' }
  );
  const json = await parseJson(res);
  if (!res.ok || !json?.ok) throw toError(res, json, 'No se pudo cargar el archivo de código.');
  const file = json.file as World2CodeCodeFile | undefined;
  if (!file || typeof file.preview !== 'string') {
    throw new World2CodeApiError(500, 'Respuesta de código no válida.');
  }
  return file;
}

export async function requestWorld2CodeGeneration(input: {
  prompt: string;
  existingHtml?: string;
  mode: 'create' | 'edit';
  signal?: AbortSignal;
}): Promise<World2CodeGenerateResponse> {
  const res = await fetch('/api/world2code/generate', {
    method: 'POST',
    headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
    credentials: 'same-origin',
    body: JSON.stringify({
      prompt: input.prompt,
      existingHtml: input.mode === 'edit' ? input.existingHtml : undefined,
      mode: input.mode,
    }),
    signal: input.signal,
  });
  const json = await parseJson(res);
  if (res.status === 401) {
    throw new World2CodeApiError(401, 'Inicia sesión con tu cuenta propietaria para generar mundos con IA.');
  }
  if (res.status === 403) {
    throw new World2CodeApiError(403, 'El estudio de IA está reservado a las cuentas propietarias.');
  }
  if (!res.ok || !json?.ok) {
    throw toError(res, json, 'No se pudo generar el mundo.');
  }
  return json as unknown as World2CodeGenerateResponse;
}
