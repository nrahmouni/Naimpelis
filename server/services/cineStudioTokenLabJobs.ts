import { generateTokenLabStudioScript } from './cineStudioTokenLab.ts';

type JobResult =
  | { status: 'pending' }
  | { status: 'ready'; script: string }
  | { status: 'failed'; error: string }
  | { status: 'cancelled' };

interface Job {
  owner: string;
  controller: AbortController;
  result: JobResult;
  expiresAt: number;
}

export class CineStudioTokenLabJobs {
  private readonly jobs = new Map<string, Job>();
  constructor(private readonly generate = generateTokenLabStudioScript) {}

  start(owner: string, id: string, prompt: string): JobResult | null {
    for (const [key, job] of this.jobs) {
      if (job.expiresAt <= Date.now()) this.jobs.delete(key);
    }
    const existing = this.jobs.get(id);
    if (existing) return existing.owner === owner ? existing.result : null;
    if (this.jobs.size >= 24 || [...this.jobs.values()].some(job => job.result.status === 'pending')) return null;

    const controller = new AbortController();
    const job: Job = {
      owner, controller, result: { status: 'pending' }, expiresAt: Date.now() + 10 * 60_000,
    };
    this.jobs.set(id, job);
    void this.run(job, prompt);
    return job.result;
  }

  get(owner: string, id: string): JobResult | null {
    const job = this.jobs.get(id);
    return job?.owner === owner && job.expiresAt > Date.now() ? job.result : null;
  }

  cancel(owner: string, id: string): void {
    const job = this.jobs.get(id);
    if (job?.owner !== owner || job.result.status !== 'pending') return;
    job.result = { status: 'cancelled' };
    job.controller.abort();
  }

  private async run(job: Job, prompt: string): Promise<void> {
    const timeout = AbortSignal.timeout(105_000);
    try {
      const script = await this.generate(prompt, AbortSignal.any([job.controller.signal, timeout]));
      if (!job.controller.signal.aborted) job.result = { status: 'ready', script };
    } catch (error) {
      if (job.controller.signal.aborted) return;
      let message = 'No se pudo completar la conexión con AMD. Inténtalo de nuevo.';
      if (timeout.aborted) message = 'AMD tardó demasiado. Prueba con un guion más corto.';
      else if (error instanceof Error && !(error instanceof TypeError)) message = error.message;
      job.result = { status: 'failed', error: message };
    }
  }
}
