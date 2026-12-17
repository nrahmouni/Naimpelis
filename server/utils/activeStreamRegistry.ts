import type express from 'express';

const activeStreams = new Set<express.Response>();

export function registerActiveStreamResponse(res: express.Response): () => void {
  activeStreams.add(res);
  let removed = false;
  const cleanup = () => {
    if (removed) return;
    removed = true;
    activeStreams.delete(res);
  };
  res.once('close', cleanup);
  res.once('finish', cleanup);
  return cleanup;
}

export function closeAllActiveStreams(): number {
  let closed = 0;
  for (const res of Array.from(activeStreams)) {
    activeStreams.delete(res);
    try {
      if (!res.writableEnded && !res.destroyed) {
        res.end();
        closed += 1;
      }
    } catch {
      try {
        res.destroy();
      } catch {
        // ignore teardown errors
      }
    }
  }
  return closed;
}

export function getActiveStreamResponseCount(): number {
  return activeStreams.size;
}
