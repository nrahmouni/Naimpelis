import type Hls from 'hls.js';
import type { Events, FragLoadedData } from 'hls.js';

export interface BufferedHlsSegment {
  id: string;
  sn: number;
  type: 'main' | 'audio';
  level: number;
  trackKey: string;
  startSec: number;
  durationSec: number;
  receivedAtMs: number;
  bytes: Uint8Array;
  isMpegTs: boolean;
  byteLength: number;
}

export interface ExtractedHlsWindow {
  blob: Blob;
  mimeType: string;
  inputFormat: 'ts' | 'fmp4';
  startOffsetSec: number;
  actualDurationSec: number;
  rangeDurationSec: number;
  centerTimestampMs: number;
}

const DVR_DB_NAME = 'riffan_dvr_segments_v1';
const DVR_STORE_NAME = 'chunks';
const MAX_WINDOW_MS = 600_000; // 10 minutes
const MAX_RAM_BYTES = 135 * 1024 * 1024;
const MAX_IDB_BYTES = 180 * 1024 * 1024;

function isMpegTsBuffer(bytes: Uint8Array): boolean {
  if (bytes.length < 4) return false;
  if (bytes[0] !== 0x47) return false;
  if (bytes.length >= 189 && bytes[188] !== 0x47) {
    // Check 192-byte M2TS or fMP4 box fallback
    if (
      bytes.length >= 8 &&
      bytes[4] === 0x66 &&
      bytes[5] === 0x74 &&
      bytes[6] === 0x79 &&
      bytes[7] === 0x70
    ) {
      return false;
    }
  }
  return true;
}

function concatUint8Arrays(parts: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const p of parts) total += p.byteLength;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.byteLength;
  }
  return out;
}

function buildDemuxedRiffanAvPacket(videoBytes: Uint8Array, audioBytes: Uint8Array): Uint8Array {
  const header = new Uint8Array(16);
  const view = new DataView(header.buffer);
  header[0] = 0x52; // R
  header[1] = 0x46; // F
  header[2] = 0x41; // A
  header[3] = 0x56; // V
  view.setUint32(4, videoBytes.byteLength, false);
  view.setUint32(8, audioBytes.byteLength, false);
  view.setUint32(12, 0, false);

  const out = new Uint8Array(16 + videoBytes.byteLength + audioBytes.byteLength);
  out.set(header, 0);
  out.set(videoBytes, 16);
  out.set(audioBytes, 16 + videoBytes.byteLength);
  return out;
}

interface StoredDvrChunkRow {
  id: string;
  streamKey: string;
  sn: number;
  type: 'main' | 'audio';
  level: number;
  trackKey: string;
  startSec: number;
  durationSec: number;
  receivedAtMs: number;
  isMpegTs: boolean;
  byteLength: number;
  bytes: ArrayBuffer;
}

function openDvrIndexedDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DVR_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(DVR_STORE_NAME)) {
          const store = db.createObjectStore(DVR_STORE_NAME, { keyPath: 'id' });
          store.createIndex('receivedAtMs', 'receivedAtMs', { unique: false });
          store.createIndex('streamKey', 'streamKey', { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

/**
 * Pure helper to slice and sort HLS chunks cleanly around a timestamp window.
 */
export function selectSegmentsForTimeWindow(
  segments: BufferedHlsSegment[],
  windowStartMs: number,
  windowEndMs: number
): BufferedHlsSegment[] {
  const mainSegments = segments.filter((s) => s.type === 'main');
  if (mainSegments.length === 0) return [];

  const matched = mainSegments.filter((s) => {
    const segStartMs = s.receivedAtMs - Math.max(1000, s.durationSec * 1000);
    const segEndMs = s.receivedAtMs + 500;
    return segEndMs >= windowStartMs - 1_500 && segStartMs <= windowEndMs + 1_500;
  });

  const sorted = (matched.length > 0 ? matched : mainSegments.slice(-8)).sort(
    (a, b) => a.sn - b.sn || a.receivedAtMs - b.receivedAtMs
  );

  // Deduplicate by sn (keep latest ABR attempt)
  const dedupedBySn = new Map<number, BufferedHlsSegment>();
  for (const seg of sorted) {
    dedupedBySn.set(seg.sn, seg);
  }
  return Array.from(dedupedBySn.values()).sort((a, b) => a.sn - b.sn);
}

/**
 * Zero-CPU HLS Fragment Ring Buffer + Mobile-Proof 10-Min DVR Spillover Cache.
 * Captures original H.264/AAC MPEG-TS or fMP4 segments straight from hls.js downloads
 * without continuous MediaRecorder/captureStream encoding.
 */
export class HlsSegmentDvrBuffer {
  private readonly streamKey: string;
  private readonly maxWindowMs: number;
  private readonly maxRamBytes: number;
  private mainSegments: BufferedHlsSegment[] = [];
  private audioSegments: BufferedHlsSegment[] = [];
  private initSegments = new Map<string, Uint8Array>();
  private ramBytesUsed = 0;
  private dbPromise: Promise<IDBDatabase | null> | null = null;
  private unbindFn: (() => void) | null = null;
  private evictedToIdbIds = new Set<string>();
  private disposed = false;

  constructor(streamKey: string, maxWindowSec = 600) {
    this.streamKey = streamKey.slice(0, 120);
    this.maxWindowMs = Math.max(60, maxWindowSec) * 1000;
    this.maxRamBytes = MAX_RAM_BYTES;
    if (typeof indexedDB !== 'undefined') {
      this.dbPromise = openDvrIndexedDb();
      void this.pruneOldIdbChunks();
    }
  }

  public attachToHls(hls: Hls): void {
    this.detach();

    const handleFragLoaded = (_evt: Events.FRAG_LOADED, data: FragLoadedData) => {
      if (this.disposed || !data?.frag || !data?.payload) return;
      const frag = data.frag as FragLoadedData['frag'] & {
        initSegment?: { data?: ArrayBuffer | ArrayBufferView | null };
      };
      const fragType = frag.type === 'audio' ? 'audio' : frag.type === 'main' ? 'main' : null;
      if (!fragType) return;

      const rawPayload: unknown = data.payload;
      const payloadBytes =
        rawPayload instanceof ArrayBuffer
          ? new Uint8Array(rawPayload.slice(0))
          : ArrayBuffer.isView(rawPayload)
          ? new Uint8Array(
              rawPayload.buffer.slice(
                rawPayload.byteOffset,
                rawPayload.byteOffset + rawPayload.byteLength
              )
            )
          : null;
      if (!payloadBytes || payloadBytes.byteLength === 0) return;

      const level = typeof frag.level === 'number' ? frag.level : 0;
      const trackKey = `${fragType}:${level}`;

      if (frag.sn === 'initSegment') {
        this.initSegments.set(trackKey, payloadBytes);
        return;
      }

      if (frag.initSegment?.data) {
        const initRaw: unknown = frag.initSegment.data;
        const initCopy =
          initRaw instanceof ArrayBuffer
            ? new Uint8Array(initRaw.slice(0))
            : ArrayBuffer.isView(initRaw)
            ? new Uint8Array(
                initRaw.buffer.slice(initRaw.byteOffset, initRaw.byteOffset + initRaw.byteLength)
              )
            : null;
        if (initCopy && initCopy.byteLength > 0) {
          this.initSegments.set(trackKey, initCopy);
        }
      }

      const snNum = Number(frag.sn);
      if (!Number.isFinite(snNum)) return;

      const startSec = Number.isFinite(Number(frag.start)) ? Number(frag.start) : 0;
      const durationSec =
        Number.isFinite(Number(frag.duration)) && Number(frag.duration) > 0
          ? Number(frag.duration)
          : 4;
      const receivedAtMs = Date.now();
      const seg: BufferedHlsSegment = {
        id: `${this.streamKey}_${fragType}_${snNum}_${receivedAtMs}`,
        sn: snNum,
        type: fragType,
        level,
        trackKey,
        startSec,
        durationSec,
        receivedAtMs,
        bytes: payloadBytes,
        isMpegTs: isMpegTsBuffer(payloadBytes),
        byteLength: payloadBytes.byteLength,
      };

      this.ingestSegment(seg);
    };

    const fragLoadedEvent = 'hlsFragLoaded' as Events.FRAG_LOADED;
    hls.on(fragLoadedEvent, handleFragLoaded);
    this.unbindFn = () => {
      try {
        hls.off(fragLoadedEvent, handleFragLoaded);
      } catch {
        // ignore if destroyed
      }
    };
  }

  public ingestSegment(seg: BufferedHlsSegment): void {
    const targetList = seg.type === 'audio' ? this.audioSegments : this.mainSegments;
    targetList.push(seg);
    this.ramBytesUsed += seg.byteLength;

    // Persist asynchronously to IndexedDB for mobile MSE eviction resilience
    void this.persistChunkToIdb(seg);
    this.enforceBounds();
  }

  private enforceBounds(): void {
    const cutoffMs = Date.now() - Math.min(this.maxWindowMs, MAX_WINDOW_MS);

    while (this.mainSegments.length > 0 && this.mainSegments[0].receivedAtMs < cutoffMs) {
      const removed = this.mainSegments.shift()!;
      this.ramBytesUsed = Math.max(0, this.ramBytesUsed - removed.byteLength);
    }
    while (this.audioSegments.length > 0 && this.audioSegments[0].receivedAtMs < cutoffMs) {
      const removed = this.audioSegments.shift()!;
      this.ramBytesUsed = Math.max(0, this.ramBytesUsed - removed.byteLength);
    }

    // Enforce strict RAM limit on mobile devices (chunks remain queryable in IndexedDB up to 10 min)
    while (this.ramBytesUsed > this.maxRamBytes && (this.mainSegments.length > 6 || this.audioSegments.length > 6)) {
      const oldestMain = this.mainSegments[0];
      const oldestAudio = this.audioSegments[0];
      if (
        oldestAudio &&
        (!oldestMain || oldestAudio.receivedAtMs <= oldestMain.receivedAtMs)
      ) {
        const removed = this.audioSegments.shift()!;
        this.ramBytesUsed = Math.max(0, this.ramBytesUsed - removed.byteLength);
      } else if (oldestMain) {
        const removed = this.mainSegments.shift()!;
        this.ramBytesUsed = Math.max(0, this.ramBytesUsed - removed.byteLength);
      } else {
        break;
      }
    }
  }

  private async persistChunkToIdb(seg: BufferedHlsSegment): Promise<void> {
    if (!this.dbPromise || this.disposed) return;
    const db = await this.dbPromise;
    if (!db || this.disposed) return;

    this.evictedToIdbIds.add(seg.id);
    try {
      const tx = db.transaction(DVR_STORE_NAME, 'readwrite');
      const store = tx.objectStore(DVR_STORE_NAME);
      const copyBuf = new Uint8Array(seg.bytes).buffer;
      const row: StoredDvrChunkRow = {
        id: seg.id,
        streamKey: this.streamKey,
        sn: seg.sn,
        type: seg.type,
        level: seg.level,
        trackKey: seg.trackKey,
        startSec: seg.startSec,
        durationSec: seg.durationSec,
        receivedAtMs: seg.receivedAtMs,
        isMpegTs: seg.isMpegTs,
        byteLength: seg.byteLength,
        bytes: copyBuf,
      };
      store.put(row);
    } catch {
      // ignore IndexedDB quota errors
    }
  }

  private async pruneOldIdbChunks(): Promise<void> {
    if (!this.dbPromise) return;
    const db = await this.dbPromise;
    if (!db) return;

    const cutoffMs = Date.now() - MAX_WINDOW_MS - 30_000;
    try {
      const tx = db.transaction(DVR_STORE_NAME, 'readwrite');
      const store = tx.objectStore(DVR_STORE_NAME);
      const idx = store.index('receivedAtMs');
      const req = idx.openCursor(undefined, 'prev');
      let accumulatedBytes = 0;

      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) return;
        const val = cursor.value as StoredDvrChunkRow;
        accumulatedBytes += val.byteLength || 0;
        if (val.receivedAtMs < cutoffMs || accumulatedBytes > MAX_IDB_BYTES) {
          cursor.delete();
        }
        cursor.continue();
      };
    } catch {
      // ignore IDB maintenance error
    }
  }

  private async loadIdbSegmentsForStream(type: 'main' | 'audio'): Promise<BufferedHlsSegment[]> {
    if (!this.dbPromise) return [];
    const db = await this.dbPromise;
    if (!db) return [];

    return new Promise((resolve) => {
      try {
        const tx = db.transaction(DVR_STORE_NAME, 'readonly');
        const store = tx.objectStore(DVR_STORE_NAME);
        const idx = store.index('streamKey');
        const req = idx.getAll(this.streamKey);
        req.onsuccess = () => {
          const rows = Array.isArray(req.result) ? (req.result as StoredDvrChunkRow[]) : [];
          const cutoffMs = Date.now() - this.maxWindowMs;
          const mapped: BufferedHlsSegment[] = rows
            .filter((r) => r.type === type && r.receivedAtMs >= cutoffMs)
            .map((r) => ({
              id: r.id,
              sn: r.sn,
              type: r.type,
              level: r.level,
              trackKey: r.trackKey,
              startSec: r.startSec,
              durationSec: r.durationSec,
              receivedAtMs: r.receivedAtMs,
              bytes: new Uint8Array(r.bytes),
              isMpegTs: r.isMpegTs,
              byteLength: r.byteLength,
            }));
          resolve(mapped);
        };
        req.onerror = () => resolve([]);
      } catch {
        resolve([]);
      }
    });
  }

  public getBufferedSeconds(): number {
    if (this.mainSegments.length === 0) return 0;
    let total = 0;
    for (const s of this.mainSegments) total += s.durationSec;
    return Math.min(600, Math.round(total));
  }

  public getMediaRange(): { startSec: number; endSec: number } | null {
    if (this.mainSegments.length === 0) return null;
    const first = this.mainSegments[0];
    const last = this.mainSegments[this.mainSegments.length - 1];
    const endSec = last.startSec + last.durationSec;
    if (!Number.isFinite(endSec) || endSec <= first.startSec) return null;
    return {
      startSec: Math.max(first.startSec, endSec - 600),
      endSec,
    };
  }

  public hasMediaTime(targetSec: number): boolean {
    if (this.mainSegments.length === 0) return false;
    return this.mainSegments.some(
      (s) => targetSec >= s.startSec - 1 && targetSec <= s.startSec + s.durationSec + 1
    );
  }

  public async extractWindowBlob(opts: {
    centerTimestampMs?: number;
    centerMediaTimeSec?: number;
    preSec?: number;
    postSec?: number;
    fromEndSec?: number;
    targetMediaTimeSec?: number;
    durationSec?: number;
  }): Promise<ExtractedHlsWindow> {
    let allMain = [...this.mainSegments];
    let allAudio = [...this.audioSegments];

    // Hydrate from IndexedDB if RAM cache rolled older mobile chunks out
    const oldestRamMs = allMain[0]?.receivedAtMs || Date.now();
    const oldestRamMediaSec = allMain[0]?.startSec ?? Number.POSITIVE_INFINITY;
    const requestedStartCheck =
      typeof opts.centerTimestampMs === 'number'
        ? opts.centerTimestampMs - (opts.preSec ?? 18) * 1000
        : Date.now() - (opts.fromEndSec ?? 28) * 1000;
    const requestedMediaStartCheck =
      typeof opts.centerMediaTimeSec === 'number'
        ? Math.max(0, opts.centerMediaTimeSec - (opts.preSec ?? 18))
        : typeof opts.targetMediaTimeSec === 'number'
        ? opts.targetMediaTimeSec
        : null;

    if (
      this.evictedToIdbIds.size > 0 &&
      (allMain.length === 0 ||
        requestedStartCheck < oldestRamMs + 2000 ||
        (requestedMediaStartCheck !== null && requestedMediaStartCheck < oldestRamMediaSec + 2))
    ) {
      const [idbMain, idbAudio] = await Promise.all([
        this.loadIdbSegmentsForStream('main'),
        allAudio.length > 0 || this.initSegments.size > 0
          ? this.loadIdbSegmentsForStream('audio')
          : Promise.resolve([]),
      ]);
      if (idbMain.length > 0) {
        const mergedMain = new Map<number, BufferedHlsSegment>();
        for (const s of idbMain) mergedMain.set(s.sn, s);
        for (const s of allMain) mergedMain.set(s.sn, s);
        allMain = Array.from(mergedMain.values()).sort((a, b) => a.sn - b.sn);
      }
      if (idbAudio.length > 0) {
        const mergedAudio = new Map<number, BufferedHlsSegment>();
        for (const s of idbAudio) mergedAudio.set(s.sn, s);
        for (const s of allAudio) mergedAudio.set(s.sn, s);
        allAudio = Array.from(mergedAudio.values()).sort((a, b) => a.sn - b.sn);
      }
    }

    if (allMain.length === 0) {
      throw new Error('HLS segment buffer has no captured fragments yet');
    }

    const nowMs = Date.now();
    const latestMs = allMain[allMain.length - 1].receivedAtMs;

    let selectedMain: BufferedHlsSegment[] = [];
    let centerTimestampMs: number;
    let requestedSpanSec = 28;
    let explicitStartOffsetSec: number | null = null;

    if (typeof opts.centerMediaTimeSec === 'number' && Number.isFinite(opts.centerMediaTimeSec)) {
      const pre = Math.max(4, opts.preSec ?? 18);
      const post = Math.max(4, opts.postSec ?? 10);
      requestedSpanSec = Math.round(pre + post);
      const winStartMedia = Math.max(0, opts.centerMediaTimeSec - pre);
      const winEndMedia = opts.centerMediaTimeSec + post;

      const matchedByMedia = allMain.filter(
        (s) => s.startSec + s.durationSec >= winStartMedia - 0.5 && s.startSec <= winEndMedia + 0.5
      );
      if (matchedByMedia.length > 0) {
        const deduped = new Map<number, BufferedHlsSegment>();
        for (const s of matchedByMedia) deduped.set(s.sn, s);
        selectedMain = Array.from(deduped.values()).sort((a, b) => a.sn - b.sn);
        explicitStartOffsetSec = Math.max(0, winStartMedia - selectedMain[0].startSec);
      }
    }

    let windowStartMs = 0;
    let windowEndMs = 0;

    if (selectedMain.length > 0) {
      centerTimestampMs =
        typeof opts.centerTimestampMs === 'number'
          ? Math.min(nowMs, opts.centerTimestampMs)
          : Math.round(
              (selectedMain[0].receivedAtMs + selectedMain[selectedMain.length - 1].receivedAtMs) / 2
            );
    } else if (typeof opts.targetMediaTimeSec === 'number') {
      const dur = Math.max(6, Math.min(180, opts.durationSec ?? 45));
      requestedSpanSec = dur;
      const matchedByMedia = allMain.filter(
        (s) => s.startSec + s.durationSec >= opts.targetMediaTimeSec! - 0.5 && s.startSec <= opts.targetMediaTimeSec! + dur + 0.5
      );
      if (matchedByMedia.length === 0) {
        throw new Error('Requested DVR time not found in segment ring');
      }
      const deduped = new Map<number, BufferedHlsSegment>();
      for (const s of matchedByMedia) deduped.set(s.sn, s);
      selectedMain = Array.from(deduped.values()).sort((a, b) => a.sn - b.sn);
      explicitStartOffsetSec = Math.max(0, opts.targetMediaTimeSec - selectedMain[0].startSec);
      centerTimestampMs = Math.round(
        (selectedMain[0].receivedAtMs + selectedMain[selectedMain.length - 1].receivedAtMs) / 2
      );
    } else {
      if (typeof opts.centerTimestampMs === 'number') {
        const pre = Math.max(4, opts.preSec ?? 18);
        const post = Math.max(4, opts.postSec ?? 10);
        requestedSpanSec = Math.round(pre + post);
        centerTimestampMs = Math.min(nowMs, opts.centerTimestampMs);
        windowStartMs = centerTimestampMs - pre * 1000;
        windowEndMs = Math.min(nowMs, centerTimestampMs + post * 1000);
      } else {
        const fromEnd = Math.min(300, Math.max(5, opts.fromEndSec ?? 28));
        requestedSpanSec = fromEnd;
        windowEndMs = latestMs;
        windowStartMs = windowEndMs - fromEnd * 1000;
        centerTimestampMs = Math.round((windowStartMs + windowEndMs) / 2);
      }

      selectedMain = selectSegmentsForTimeWindow(allMain, windowStartMs, windowEndMs);
      if (selectedMain.length === 0) {
        throw new Error('No HLS main segments overlapped requested window');
      }
    }

    const firstMain = selectedMain[0];
    const lastMain = selectedMain[selectedMain.length - 1];
    const actualSpanSec = selectedMain.reduce((acc, s) => acc + s.durationSec, 0);

    // Calculate relative seek offset inside the stitched segments so exact window starts cleanly
    let rawOffsetSec: number;
    if (explicitStartOffsetSec !== null) {
      rawOffsetSec = explicitStartOffsetSec;
    } else {
      const firstSegApproxStartMs = firstMain.receivedAtMs - firstMain.durationSec * 1000;
      rawOffsetSec = Math.max(0, (windowStartMs - firstSegApproxStartMs) / 1000);
    }
    const startOffsetSec =
      actualSpanSec > requestedSpanSec + 1.5 && rawOffsetSec < actualSpanSec - 3
        ? Number(rawOffsetSec.toFixed(2))
        : 0;

    const allTs = selectedMain.every((s) => s.isMpegTs);
    let mainBytes: Uint8Array;
    const inputFormat: 'ts' | 'fmp4' = allTs ? 'ts' : 'fmp4';

    if (allTs) {
      mainBytes = concatUint8Arrays(selectedMain.map((s) => s.bytes));
    } else {
      // fMP4 requires consistent track initSegment matching the dominant level in this slice
      const dominantTrackKey = lastMain.trackKey;
      const levelMatched = selectedMain.filter((s) => s.trackKey === dominantTrackKey);
      const chosen = levelMatched.length >= Math.max(1, Math.floor(selectedMain.length / 2))
        ? levelMatched
        : selectedMain;
      const initBytes = this.initSegments.get(chosen[0].trackKey);
      mainBytes = concatUint8Arrays([
        ...(initBytes ? [initBytes] : []),
        ...chosen.map((s) => s.bytes),
      ]);
    }

    // Check matching separate HLS audio segments if present
    let finalBytes = mainBytes;
    let mimeType = allTs ? 'video/mp2t' : 'video/mp4';

    if (allAudio.length > 0) {
      const matchedAudio = allAudio
        .filter(
          (a) =>
            (a.sn >= firstMain.sn - 1 && a.sn <= lastMain.sn + 1) ||
            (a.startSec + a.durationSec >= firstMain.startSec - 1 &&
              a.startSec <= lastMain.startSec + lastMain.durationSec + 1)
        )
        .sort((a, b) => a.sn - b.sn);
      if (matchedAudio.length > 0) {
        const audioInit = matchedAudio[0].isMpegTs
          ? undefined
          : this.initSegments.get(matchedAudio[0].trackKey);
        const audioBytes = concatUint8Arrays([
          ...(audioInit ? [audioInit] : []),
          ...matchedAudio.map((s) => s.bytes),
        ]);
        finalBytes = buildDemuxedRiffanAvPacket(mainBytes, audioBytes);
        mimeType = 'application/x-riffan-av';
      }
    }

    return {
      blob: new Blob([new Uint8Array(finalBytes)], { type: mimeType }),
      mimeType,
      inputFormat,
      startOffsetSec,
      actualDurationSec: Math.min(requestedSpanSec, Math.round(actualSpanSec)),
      rangeDurationSec: Math.round(actualSpanSec),
      centerTimestampMs,
    };
  }

  public detach(): void {
    if (this.unbindFn) {
      this.unbindFn();
      this.unbindFn = null;
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.detach();
    this.mainSegments = [];
    this.audioSegments = [];
    this.initSegments.clear();
    this.ramBytesUsed = 0;
  }
}
