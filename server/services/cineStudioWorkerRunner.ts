/**
 * @module server/services/cineStudioWorkerRunner
 * @description Standalone private worker loop activated when CINESTUDIO_ROLE=worker.
 * Claims queued or lease-expired CineStudio Pro 3.0 jobs from the shared persistent queue
 * volume, renews leases/heartbeats, supports cooperative cancellation, and exits cleanly on SIGTERM.
 */

import {
  acquireJobLease,
  listQueuedOrStaleRefPackJobs,
  renewJobLease,
  writeWorkerHeartbeatFile,
} from './cineStudioJobQueueService';
import { generateProjectReferencePackV3 } from './cineStudioProjectService';

export async function runCineStudioWorkerLoop(): Promise<void> {
  let stopping = false;
  let activeController: AbortController | null = null;
  let activeJobId: string | null = null;

  const handleShutdown = () => {
    stopping = true;
    activeController?.abort();
    void writeWorkerHeartbeatFile('stopping', activeJobId).catch(() => {});
  };

  process.on('SIGTERM', handleShutdown);
  process.on('SIGINT', handleShutdown);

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
      } catch {
        // Error state and checkpoint are already persisted by generateProjectReferencePackV3
      } finally {
        clearInterval(leaseRenewTimer);
        activeController = null;
        activeJobId = null;
        await writeWorkerHeartbeatFile(stopping ? 'stopping' : 'healthy', null).catch(() => {});
      }
    }
  } finally {
    clearInterval(hbTimer);
    process.off('SIGTERM', handleShutdown);
    process.off('SIGINT', handleShutdown);
  }
}
