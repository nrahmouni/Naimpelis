import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MutableRefObject,
} from 'react';
import type { VoicePeerState } from '../shared/protocol';

export interface PeerConnectionEntry {
  pc: RTCPeerConnection;
  isInitiator: boolean;
  makingOffer: boolean;
  ignoreOffer: boolean;
  pendingCandidates: RTCIceCandidateInit[];
  audioEl: HTMLAudioElement;
  pooledAudio: boolean;
  joinedAt: number;
  remoteStream: MediaStream | null;
  fallbackGain: GainNode | null;
  iceDisconnectTimer: ReturnType<typeof setTimeout> | null;
}

export interface AudioMeterEntry {
  source: MediaStreamAudioSourceNode;
  analyser: AnalyserNode;
  data: Uint8Array<ArrayBuffer>;
}

const SPEAKING_THRESHOLD = 0.045;
const SPEAKING_HOLD_MS = 450;
const METER_INTERVAL_MS = 100;
const AUDIO_POOL_SIZE = 4;

type AudioContextCtor = typeof AudioContext;

function getAudioContextConstructor(): AudioContextCtor | null {
  if (typeof AudioContext !== 'undefined') return AudioContext;
  if (typeof window === 'undefined') return null;
  const win = window as Window & { webkitAudioContext?: AudioContextCtor };
  return win.webkitAudioContext ?? null;
}

export function createHiddenAudioElement(): HTMLAudioElement {
  const audio = document.createElement('audio');
  audio.autoplay = true;
  audio.setAttribute('playsinline', 'true');
  audio.setAttribute('webkit-playsinline', 'true');
  audio.volume = 1;
  audio.muted = false;
  audio.style.display = 'none';
  if (typeof document !== 'undefined' && document.body) {
    document.body.appendChild(audio);
  }
  return audio;
}

export function useVoiceAudioPipeline(params: {
  isJoined: boolean;
  currentUserIdRef: MutableRefObject<string>;
  isMutedRef: MutableRefObject<boolean>;
  peerEntriesRef: MutableRefObject<Map<string, PeerConnectionEntry>>;
  voicePeersRef: MutableRefObject<VoicePeerState[]>;
}) {
  const { isJoined, currentUserIdRef, isMutedRef, peerEntriesRef, voicePeersRef } = params;

  const [audioPlaybackBlocked, setAudioPlaybackBlocked] = useState(false);
  const [speakingUserIds, setSpeakingUserIds] = useState<string[]>([]);
  const [localAudioLevel, setLocalAudioLevel] = useState(0);
  const [audioLevels, setAudioLevels] = useState<Record<string, number>>({});

  const audioCtxRef = useRef<AudioContext | null>(null);
  const unlockedAudioPoolRef = useRef<HTMLAudioElement[]>([]);
  const metersRef = useRef<Map<string, AudioMeterEntry>>(new Map());
  const lastSpokenAtRef = useRef<Map<string, number>>(new Map());

  const ensureAudioContext = useCallback((): AudioContext | null => {
    if (typeof window === 'undefined') return null;
    try {
      if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
        const Ctor = getAudioContextConstructor();
        if (!Ctor) return null;
        audioCtxRef.current = new Ctor();
      }
      if (audioCtxRef.current.state === 'suspended') {
        void audioCtxRef.current.resume().catch(() => {});
      }
      return audioCtxRef.current;
    } catch {
      return null;
    }
  }, []);

  const primeAudioPoolOnGesture = useCallback(() => {
    if (typeof document === 'undefined') return;
    while (unlockedAudioPoolRef.current.length < AUDIO_POOL_SIZE) {
      const el = createHiddenAudioElement();
      el.muted = true;
      void el.play().catch(() => {});
      el.pause();
      el.muted = false;
      unlockedAudioPoolRef.current.push(el);
    }
  }, []);

  const detachFallbackGain = useCallback(
    (entry: PeerConnectionEntry, meter?: AudioMeterEntry) => {
      if (!entry.fallbackGain) return;
      try {
        if (meter) {
          meter.source.disconnect(entry.fallbackGain);
        }
      } catch {
        // ignore disconnect race
      }
      try {
        entry.fallbackGain.disconnect();
      } catch {
        // ignore
      }
      entry.fallbackGain = null;
    },
    []
  );

  const attachFallbackGain = useCallback(
    (peerUserId: string, entry: PeerConnectionEntry) => {
      const ctx = ensureAudioContext();
      const meter = metersRef.current.get(peerUserId);
      if (!ctx || !meter || entry.fallbackGain) return;
      try {
        const gain = ctx.createGain();
        gain.gain.value = 1;
        meter.source.connect(gain);
        gain.connect(ctx.destination);
        entry.fallbackGain = gain;
      } catch {
        entry.fallbackGain = null;
      }
    },
    [ensureAudioContext]
  );

  const tryPlayRemoteAudio = useCallback(
    async (peerUserId: string): Promise<void> => {
      const entry = peerEntriesRef.current.get(peerUserId);
      if (!entry || !entry.remoteStream) return;
      try {
        if (entry.audioEl.srcObject !== entry.remoteStream) {
          entry.audioEl.srcObject = entry.remoteStream;
        }
        entry.audioEl.muted = false;
        entry.audioEl.volume = 1;
        await entry.audioEl.play();
        detachFallbackGain(entry, metersRef.current.get(peerUserId));
        setAudioPlaybackBlocked(false);
      } catch {
        attachFallbackGain(peerUserId, entry);
        setAudioPlaybackBlocked(true);
      }
    },
    [attachFallbackGain, detachFallbackGain, peerEntriesRef]
  );

  const resumeRemoteAudio = useCallback(() => {
    ensureAudioContext();
    setAudioPlaybackBlocked(false);
    for (const peerUserId of peerEntriesRef.current.keys()) {
      void tryPlayRemoteAudio(peerUserId);
    }
  }, [ensureAudioContext, peerEntriesRef, tryPlayRemoteAudio]);

  const detachMeter = useCallback((userId: string) => {
    const existing = metersRef.current.get(userId);
    if (!existing) return;
    metersRef.current.delete(userId);
    lastSpokenAtRef.current.delete(userId);
    try {
      existing.source.disconnect();
    } catch {
      // ignore
    }
    try {
      existing.analyser.disconnect();
    } catch {
      // ignore
    }
  }, []);

  const attachMeter = useCallback(
    (userId: string, stream: MediaStream) => {
      detachMeter(userId);
      const ctx = ensureAudioContext();
      if (!ctx || stream.getAudioTracks().length === 0) return;
      try {
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.65;
        source.connect(analyser);
        const data = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
        metersRef.current.set(userId, { source, analyser, data });
      } catch {
        // ignore meter failure on restricted webviews
      }
    },
    [detachMeter, ensureAudioContext]
  );

  // Sample audio levels periodically while joined
  useEffect(() => {
    if (!isJoined) {
      setSpeakingUserIds([]);
      setLocalAudioLevel(0);
      setAudioLevels({});
      return;
    }

    const timer = setInterval(() => {
      const now = Date.now();
      const nextLevels: Record<string, number> = {};
      const nextSpeaking: string[] = [];
      const localId = currentUserIdRef.current;
      const mutedPeerIds = new Set(
        voicePeersRef.current.filter((p) => p.isMuted).map((p) => p.userId)
      );

      metersRef.current.forEach((meter, userId) => {
        const isSelf = userId === localId;
        if ((isSelf && isMutedRef.current) || (!isSelf && mutedPeerIds.has(userId))) {
          nextLevels[userId] = 0;
          lastSpokenAtRef.current.delete(userId);
          return;
        }
        meter.analyser.getByteTimeDomainData(meter.data);
        let sumSq = 0;
        for (let i = 0; i < meter.data.length; i += 1) {
          const normalized = (meter.data[i] - 128) / 128;
          sumSq += normalized * normalized;
        }
        const rms = Math.sqrt(sumSq / Math.max(1, meter.data.length));
        const level = Math.min(1, Math.round(rms * 320) / 100);
        nextLevels[userId] = level;

        if (rms >= SPEAKING_THRESHOLD) {
          lastSpokenAtRef.current.set(userId, now);
          nextSpeaking.push(userId);
        } else {
          const lastAt = lastSpokenAtRef.current.get(userId) ?? 0;
          if (now - lastAt < SPEAKING_HOLD_MS) {
            nextSpeaking.push(userId);
          }
        }
      });

      setLocalAudioLevel(nextLevels[localId] ?? 0);
      setAudioLevels(nextLevels);
      setSpeakingUserIds((prev) => {
        if (prev.length === nextSpeaking.length && prev.every((id, idx) => id === nextSpeaking[idx])) {
          return prev;
        }
        return nextSpeaking;
      });
    }, METER_INTERVAL_MS);

    return () => {
      clearInterval(timer);
    };
  }, [currentUserIdRef, isJoined, isMutedRef, voicePeersRef]);

  // Clean up pooled audio elements and AudioContext on unmount
  useEffect(() => {
    return () => {
      for (const userId of Array.from(metersRef.current.keys())) {
        detachMeter(userId);
      }
      for (const el of unlockedAudioPoolRef.current) {
        try {
          el.pause();
          el.srcObject = null;
          el.remove();
        } catch {
          // ignore
        }
      }
      unlockedAudioPoolRef.current = [];
      if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
        void audioCtxRef.current.close().catch(() => {});
      }
      audioCtxRef.current = null;
    };
  }, [detachMeter]);

  return {
    audioPlaybackBlocked,
    setAudioPlaybackBlocked,
    speakingUserIds,
    setSpeakingUserIds,
    localAudioLevel,
    setLocalAudioLevel,
    audioLevels,
    setAudioLevels,
    unlockedAudioPoolRef,
    metersRef,
    lastSpokenAtRef,
    ensureAudioContext,
    primeAudioPoolOnGesture,
    detachFallbackGain,
    tryPlayRemoteAudio,
    resumeRemoteAudio,
    attachMeter,
    detachMeter,
  };
}
