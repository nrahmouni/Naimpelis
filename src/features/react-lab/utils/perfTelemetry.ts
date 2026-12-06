import { useEffect, useState } from 'react';

export interface PerfSnapshot {
  longTaskCount: number;
  maxLongTaskMs: number;
  lastCompileMs: number | null;
  coldCompileMs: number | null;
  heapUsedMb: number | null;
}

interface MemoryPerformance extends Performance {
  memory?: {
    usedJSHeapSize: number;
    totalJSHeapSize: number;
  };
}

let sharedColdCompileMs: number | null = null;
let sharedLastCompileMs: number | null = null;
const compileListeners = new Set<() => void>();

export function recordLabCompileTiming(compileMs: number): void {
  if (sharedColdCompileMs === null) {
    sharedColdCompileMs = compileMs;
  }
  sharedLastCompileMs = compileMs;
  for (const listener of compileListeners) {
    listener();
  }
}

export function readJsHeapUsedMb(): number | null {
  if (typeof performance === 'undefined') return null;
  const mem = (performance as MemoryPerformance).memory;
  if (!mem || typeof mem.usedJSHeapSize !== 'number') return null;
  return Math.round((mem.usedJSHeapSize / (1024 * 1024)) * 10) / 10;
}

export function usePerfTelemetry(): PerfSnapshot {
  const [longTaskCount, setLongTaskCount] = useState<number>(0);
  const [maxLongTaskMs, setMaxLongTaskMs] = useState<number>(0);
  const [compileTimes, setCompileTimes] = useState<{
    cold: number | null;
    last: number | null;
  }>({ cold: sharedColdCompileMs, last: sharedLastCompileMs });
  const [heapUsedMb, setHeapUsedMb] = useState<number | null>(() => readJsHeapUsedMb());

  useEffect(() => {
    const syncCompile = () => {
      setCompileTimes({ cold: sharedColdCompileMs, last: sharedLastCompileMs });
      setHeapUsedMb(readJsHeapUsedMb());
    };
    compileListeners.add(syncCompile);

    let observer: PerformanceObserver | null = null;
    if (
      typeof PerformanceObserver !== 'undefined' &&
      Array.isArray(PerformanceObserver.supportedEntryTypes) &&
      PerformanceObserver.supportedEntryTypes.includes('longtask')
    ) {
      try {
        observer = new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            const dur = Math.round(entry.duration);
            if (dur > 50) {
              setLongTaskCount((c) => c + 1);
              setMaxLongTaskMs((prev) => Math.max(prev, dur));
            }
          }
        });
        observer.observe({ type: 'longtask', buffered: true });
      } catch {
        observer = null;
      }
    }

    const memInterval = setInterval(() => {
      setHeapUsedMb(readJsHeapUsedMb());
    }, 5000);

    return () => {
      compileListeners.delete(syncCompile);
      observer?.disconnect();
      clearInterval(memInterval);
    };
  }, []);

  return {
    longTaskCount,
    maxLongTaskMs,
    lastCompileMs: compileTimes.last,
    coldCompileMs: compileTimes.cold,
    heapUsedMb,
  };
}
