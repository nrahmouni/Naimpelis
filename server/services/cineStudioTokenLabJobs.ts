import {providerTimedOut} from './cineStudioFallbackAi.ts';
import type {ScriptProgress,NotifyScript} from './cineStudioSceneScript.ts';
import { createHash } from 'node:crypto';
import { generateTokenLabStudioScript, resolveTokenLabScriptModel } from './cineStudioTokenLab.ts';

type JobResult =
  | { status: 'pending';progress?:ScriptProgress }
  | { status: 'ready'; script: string }
  | { status: 'failed'; error: string }
  | { status: 'cancelled' };

interface Job {
  owner: string;
  controller: AbortController;
  result: JobResult;
  expiresAt: number;
  cacheKey: string;
}

export interface TokenLabJobStartOptions {
  model?: string;
  force?: boolean;
}

type GenerateFn = (prompt: string, signal: AbortSignal, model?: string,notify?:NotifyScript) => Promise<string>;

export function tokenLabJobCacheKey(owner: string, model: string, prompt: string): string {
  return createHash('sha256').update(owner + '\0' + model + '\0' + prompt).digest('hex');
}

export class CineStudioTokenLabJobs {
  private readonly jobs = new Map<string, Job>();
  private readonly aliases = new Map<string, string>();
  private readonly cache = new Map<string, string>();
  constructor(private readonly generate: GenerateFn = generateTokenLabStudioScript) {}

  start(owner: string, id: string, prompt: string, options: TokenLabJobStartOptions = {}): JobResult | null {
    this.expire();
    const existing = this.lookup(id);
    if (existing) return existing.job.owner === owner ? existing.job.result : null;

    const model = resolveTokenLabScriptModel(options.model || 'auto');
    const cacheKey = tokenLabJobCacheKey(owner, model, prompt);
    if (!options.force) {
      const cachedId = this.cache.get(cacheKey);
      const cached = cachedId ? this.jobs.get(cachedId) : undefined;
      if (cached && cached.owner === owner && cached.expiresAt > Date.now()
        && (cached.result.status === 'ready' || cached.result.status === 'pending')) {
        if (id !== cachedId) this.aliases.set(id, cachedId!);
        return cached.result;
      }
    }

    if (this.jobs.size >= 24 || [...this.jobs.values()].some(job => job.result.status === 'pending')) return null;

    const controller = new AbortController();
    const job: Job = {
      owner, controller, result: { status: 'pending' }, expiresAt: Date.now() + 10 * 60_000, cacheKey,
    };
    this.jobs.set(id, job);
    this.cache.set(cacheKey, id);
    void this.run(job, prompt, model);
    return job.result;
  }

  get(owner: string, id: string): JobResult | null {
    const found = this.lookup(id);
    return found?.job.owner === owner && found.job.expiresAt > Date.now() ? found.job.result : null;
  }

  cancel(owner: string, id: string): void {
    const found = this.lookup(id);
    if (!found || found.job.owner !== owner || found.job.result.status !== 'pending') return;
    found.job.result = { status: 'cancelled' };
    found.job.controller.abort();
    if (this.cache.get(found.job.cacheKey) === found.id) this.cache.delete(found.job.cacheKey);
  }

  private expire(): void {
    const now = Date.now();
    for (const [key, job] of this.jobs) {
      if (job.expiresAt <= now) {
        this.jobs.delete(key);
        if (this.cache.get(job.cacheKey) === key) this.cache.delete(job.cacheKey);
      }
    }
    for (const [alias, canonical] of this.aliases) {
      if (!this.jobs.has(canonical)) this.aliases.delete(alias);
    }
  }

  private lookup(id: string): { id: string; job: Job } | null {
    const canonical = this.aliases.get(id) || id;
    const job = this.jobs.get(canonical);
    return job ? { id: canonical, job } : null;
  }

  private async run(job: Job, prompt: string, model: string): Promise<void> {
    const timeout = AbortSignal.timeout(240_000);
    try {
      const script = await this.generate(prompt, AbortSignal.any([job.controller.signal, timeout]), model,progress=>{
        if(!job.controller.signal.aborted)job.result={status:'pending',progress};
      });
      if (!job.controller.signal.aborted) job.result = { status: 'ready', script };
    } catch (error) {
      if (job.controller.signal.aborted) return;
      const progress=job.result.status==='pending'?job.result.progress:undefined;
      const location=progress?' ('+progress.step+'/'+progress.total+' · '+progress.provider+')':'';
      let message = 'No se pudo completar el guion con los proveedores gratuitos.';
      if (timeout.aborted || providerTimedOut(error)) message = 'Se agotó el tiempo de generación. Vuelve a intentarlo.';
      else if (error instanceof Error && !(error instanceof TypeError) && error.name!=='ZodError' && !/https?:|Bearer|\n/i.test(error.message)) message = error.message.slice(0,200);
      job.result = { status: 'failed', error: message+location };
      const cachedId = this.cache.get(job.cacheKey);
      if (cachedId && this.jobs.get(cachedId) === job) this.cache.delete(job.cacheKey);
    }
  }
}
