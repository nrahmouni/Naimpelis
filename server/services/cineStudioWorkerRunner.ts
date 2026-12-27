/**
 * @module server/services/cineStudioWorkerRunner
 * @description Standalone private worker loop activated when CINESTUDIO_ROLE=worker.
 * Claims queued or lease-expired CineStudio Pro 3.0 jobs from the shared persistent queue
 * volume, renews leases/heartbeats, supports cooperative cancellation, and exits cleanly on SIGTERM.
 */

import {
  acquireJobLease,
  listQueuedOrStaleRefPackJobs,
  readPersistedRefPackJobSync,
  renewJobLease,
  savePersistedRefPackJob,
  writeWorkerHeartbeatFile,
} from './cineStudioJobQueueService';
import { generateProjectReferencePackV3 } from './cineStudioProjectService';
import { isV4Enabled, startWorker as startV4Worker, stopWorker as stopV4Worker } from './cineStudioV4/queue.ts';

export async function runCineStudioWorkerLoop(): Promise<void> {
  let stopping = false;
  let activeController: AbortController | null = null;
  let activeJobId: string | null = null;

  const handleShutdown = () => {
    stopping = true;
    activeController?.abort();
    stopV4Worker();
    void writeWorkerHeartbeatFile('stopping', activeJobId).catch(() => {});
  };

  process.on('SIGTERM', handleShutdown);
  process.on('SIGINT', handleShutdown);

  if (isV4Enabled()) {
    startV4Worker();
  }

  const hbTimer = setInterval(() => {
    void writeWorkerHeartbeatFile(activeJobId ? 'busy' : 'healthy', activeJobId).catch(() => {});
  }, 10_000);

  await writeWorkerHeartbeatFile('healthy', null).catch(() => {});

  try {
    while (!stopping) {
      const pending = await listQueuedOrStaleRefPackJobs().catch(() => []);
      if (pending.length === 0) {
        await new Promise((r) => setTimeout(r, 1500));
        continue;
      }

      const next = pending[0];
      const leased = await acquireJobLease(next);
      if (!leased) {
        await new Promise((r) => setTimeout(r, 500));
        continue;
      }
      activeJobId = leased.jobId;
      const controller = new AbortController();
      activeController = controller;

      const leaseRenewTimer = setInterval(() => {
        void renewJobLease(leased.projectId)
          .then((res) => {
            if (res.cancelled) controller.abort();
          })
          .catch(() => {});
      }, 10_000);

      try {
        await writeWorkerHeartbeatFile('busy', leased.jobId).catch(() => {});
        const payload = leased.payload as Parameters<typeof generateProjectReferencePackV3>[1];
        await generateProjectReferencePackV3(
          leased.projectId,
          {
            ...payload,
            resumeFromCheckpoint: true,
          },
          controller
        );
      } catch (err) {
        // Ensure the persisted job transitions out of running/queued so it cannot loop indefinitely
        const current = readPersistedRefPackJobSync(leased.projectId);
        if (current && (current.status === 'running' || current.status === 'queued')) {
          const errMsg = err instanceof Error ? err.message : String(err);
          await savePersistedRefPackJob({
            ...current,
            status: controller.signal.aborted ? 'cancelled' : 'failed',
            phase: 'done',
            error: controller.signal.aborted ? undefined : errMsg,
            message: controller.signal.aborted
              ? 'Trabajo cancelado durante la ejecución del worker.'
              : `Error del worker: ${errMsg.slice(0, 260)}`,
            completedAt: Date.now(),
            updatedAt: Date.now(),
            leaseExpiresAt: undefined,
          }).catch(() => {});
        }
      } finally {
        clearInterval(leaseRenewTimer);
        activeController = null;
        activeJobId = null;
        await writeWorkerHeartbeatFile(stopping ? 'stopping' : 'healthy', null).catch(() => {});
      }
    }
  } finally {
    stopV4Worker();
    clearInterval(hbTimer);
    process.off('SIGTERM', handleShutdown);
    process.off('SIGINT', handleShutdown);
  }
}
