import { useCallback, useEffect, useRef, useState } from 'react';
import { socketService } from '../services/socket';
import type { AppLanguage, VoicePeerInfo, VoiceSignalPayload } from '../types';
import { pickLang } from '../utils/i18n';

export interface GameVoiceChatState {
  status: 'idle' | 'requesting' | 'connected' | 'error';
  isJoined: boolean;
  isMuted: boolean;
  voicePeers: VoicePeerInfo[];
  speakingUserIds: string[];
  audioLevelsByUserId: Record<string, number>;
  localAudioLevel: number;
  audioPlaybackBlocked: boolean;
  errorMessage: string | null;
  joinVoice: () => Promise<void>;
  leaveVoice: () => void;
  toggleMute: () => void;
  resumeRemoteAudio: () => void;
}

interface UseGameVoiceChatOptions {
  roomId: string;
  currentUserId: string;
  lang: AppLanguage;
  enabled: boolean;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

export function useGameVoiceChat({
  roomId,
  currentUserId,
  lang,
  enabled,
}: UseGameVoiceChatOptions): GameVoiceChatState {
  const [status, setStatus] = useState<'idle' | 'requesting' | 'connected' | 'error'>('idle');
  const [isJoined, setIsJoined] = useState<boolean>(false);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [voicePeers, setVoicePeers] = useState<VoicePeerInfo[]>([]);
  const [speakingUserIds, setSpeakingUserIds] = useState<string[]>([]);
  const [audioLevelsByUserId, setAudioLevelsByUserId] = useState<Record<string, number>>({});
  const [localAudioLevel, setLocalAudioLevel] = useState<number>(0);
  const [audioPlaybackBlocked, setAudioPlaybackBlocked] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const localStreamRef = useRef<MediaStream | null>(null);
  const peerConnectionsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const remoteAudiosRef = useRef<Map<string, HTMLAudioElement>>(new Map());
  const audioContextRef = useRef<AudioContext | null>(null);
  const levelRafRef = useRef<number | null>(null);
  const isJoinedRef = useRef<boolean>(false);
  const isMutedRef = useRef<boolean>(false);
  isJoinedRef.current = isJoined;
  isMutedRef.current = isMuted;

  const closePeerConnection = useCallback((peerId: string) => {
    const pc = peerConnectionsRef.current.get(peerId);
    if (pc) {
      try {
        pc.onicecandidate = null;
        pc.ontrack = null;
        pc.close();
      } catch {
        // ignore
      }
      peerConnectionsRef.current.delete(peerId);
    }
    const audioEl = remoteAudiosRef.current.get(peerId);
    if (audioEl) {
      try {
        audioEl.pause();
        audioEl.srcObject = null;
      } catch {
        // ignore
      }
      remoteAudiosRef.current.delete(peerId);
    }
  }, []);

  const cleanupMediaAndPeers = useCallback(() => {
    if (levelRafRef.current !== null) {
      window.cancelAnimationFrame(levelRafRef.current);
      levelRafRef.current = null;
    }
    if (audioContextRef.current) {
      audioContextRef.current.close().catch(() => {});
      audioContextRef.current = null;
    }
    for (const peerId of Array.from(peerConnectionsRef.current.keys())) {
      closePeerConnection(peerId);
    }
    if (localStreamRef.current) {
      for (const track of localStreamRef.current.getTracks()) {
        try {
          track.stop();
        } catch {
          // ignore
        }
      }
      localStreamRef.current = null;
    }
    setLocalAudioLevel(0);
    setSpeakingUserIds([]);
    setAudioLevelsByUserId({});
    setAudioPlaybackBlocked(false);
  }, [closePeerConnection]);

  const ensurePeerConnection = useCallback(
    (peerId: string): RTCPeerConnection => {
      const existing = peerConnectionsRef.current.get(peerId);
      if (existing) return existing;

      const pc = new RTCPeerConnection(RTC_CONFIG);
      peerConnectionsRef.current.set(peerId, pc);

      if (localStreamRef.current) {
        for (const track of localStreamRef.current.getTracks()) {
          pc.addTrack(track, localStreamRef.current);
        }
      }

      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          socketService.sendVoiceSignal(peerId, { candidate: ev.candidate.toJSON() });
        }
      };

      pc.ontrack = (ev) => {
        const stream = ev.streams[0];
        if (!stream || typeof Audio === 'undefined') return;
        let audioEl = remoteAudiosRef.current.get(peerId);
        if (!audioEl) {
          audioEl = new Audio();
          audioEl.autoplay = true;
          remoteAudiosRef.current.set(peerId, audioEl);
        }
        audioEl.srcObject = stream;
        audioEl.play().catch(() => {
          setAudioPlaybackBlocked(true);
        });
      };

      return pc;
    },
    []
  );

  const leaveVoice = useCallback(() => {
    if (isJoinedRef.current) {
      socketService.leaveVoiceCall();
    }
    cleanupMediaAndPeers();
    setIsJoined(false);
    setIsMuted(false);
    setStatus('idle');
    setErrorMessage(null);
  }, [cleanupMediaAndPeers]);

  const joinVoice = useCallback(async () => {
    if (!enabled || !roomId) return;
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setStatus('error');
      setErrorMessage(
        pickLang(lang, {
          es: 'Tu navegador no permite usar el micrófono en esta vista.',
          ca: 'El navegador no permet usar el micròfon en aquesta vista.',
          en: 'Microphone access is unavailable in this browser context.',
        })
      );
      return;
    }

    setStatus('requesting');
    setErrorMessage(null);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });
      localStreamRef.current = stream;

      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          audioContextRef.current = ctx;
          const source = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          source.connect(analyser);
          const data = new Uint8Array(analyser.frequencyBinCount);

          let lastEmit = 0;
          const tick = () => {
            if (!isJoinedRef.current && !localStreamRef.current) return;
            const now = performance.now();
            if (now - lastEmit >= 90) {
              lastEmit = now;
              if (isMutedRef.current) {
                setLocalAudioLevel(0);
              } else {
                analyser.getByteTimeDomainData(data);
                let sum = 0;
                for (let i = 0; i < data.length; i += 1) {
                  const v = (data[i] - 128) / 128;
                  sum += v * v;
                }
                const rms = Math.min(1, Math.sqrt(sum / data.length) * 3.2);
                setLocalAudioLevel(rms);
                setAudioLevelsByUserId((prev) =>
                  prev[currentUserId] === rms ? prev : { ...prev, [currentUserId]: rms }
                );
                setSpeakingUserIds((prev) => {
                  const isTalking = rms > 0.08;
                  const hasMe = prev.includes(currentUserId);
                  if (isTalking && !hasMe) return [...prev, currentUserId];
                  if (!isTalking && hasMe) return prev.filter((id) => id !== currentUserId);
                  return prev;
                });
              }
            }
            levelRafRef.current = window.requestAnimationFrame(tick);
          };
          levelRafRef.current = window.requestAnimationFrame(tick);
        }
      } catch {
        // Optional audio meter
      }

      setIsJoined(true);
      setIsMuted(false);
      setStatus('connected');
      socketService.joinVoiceCall(false);
    } catch {
      cleanupMediaAndPeers();
      setStatus('error');
      setErrorMessage(
        pickLang(lang, {
          es: 'No se pudo acceder al micrófono. Revisa los permisos del navegador.',
          ca: 'No s’ha pogut accedir al micròfon. Revisa els permisos del navegador.',
          en: 'Could not access microphone. Check browser permissions.',
        })
      );
    }
  }, [cleanupMediaAndPeers, currentUserId, enabled, lang, roomId]);

  const toggleMute = useCallback(() => {
    const nextMuted = !isMutedRef.current;
    setIsMuted(nextMuted);
    if (localStreamRef.current) {
      for (const track of localStreamRef.current.getAudioTracks()) {
        track.enabled = !nextMuted;
      }
    }
    if (nextMuted) {
      setLocalAudioLevel(0);
    }
    if (isJoinedRef.current) {
      socketService.updateVoiceMute(nextMuted);
    }
  }, []);

  const resumeRemoteAudio = useCallback(() => {
    let anyBlocked = false;
    for (const audioEl of remoteAudiosRef.current.values()) {
      audioEl.play().catch(() => {
        anyBlocked = true;
      });
    }
    setAudioPlaybackBlocked(anyBlocked);
  }, []);

  useEffect(() => {
    if (!enabled) {
      leaveVoice();
      setVoicePeers([]);
      return undefined;
    }

    const unsub = socketService.subscribe((event) => {
      if (event.type === 'VOICE_PEERS_STATE' || event.type === 'ROOM_STATE') {
        const rawPeers = Array.isArray(event.payload.voicePeers)
          ? (event.payload.voicePeers as VoicePeerInfo[])
          : Array.isArray(event.payload.peers)
          ? (event.payload.peers as VoicePeerInfo[])
          : null;
        if (!rawPeers) return;

        setVoicePeers(rawPeers);
        const peerIds = new Set(rawPeers.map((p) => p.userId));
        for (const existingPeerId of Array.from(peerConnectionsRef.current.keys())) {
          if (!peerIds.has(existingPeerId)) {
            closePeerConnection(existingPeerId);
          }
        }

        if (isJoinedRef.current) {
          for (const peer of rawPeers) {
            if (peer.userId === currentUserId) continue;
            if (currentUserId < peer.userId && !peerConnectionsRef.current.has(peer.userId)) {
              const pc = ensurePeerConnection(peer.userId);
              pc.createOffer()
                .then((offer) => pc.setLocalDescription(offer).then(() => offer))
                .then((offer) => {
                  if (offer.sdp) {
                    socketService.sendVoiceSignal(peer.userId, {
                      sdp: { type: offer.type, sdp: offer.sdp },
                    });
                  }
                })
                .catch(() => {});
            }
          }
        }
      } else if (event.type === 'VOICE_SIGNAL' && isJoinedRef.current) {
        const fromUserId = String(event.payload.fromUserId || '');
        const signal = event.payload.signal as VoiceSignalPayload | undefined;
        if (!fromUserId || !signal || fromUserId === currentUserId) return;

        const pc = ensurePeerConnection(fromUserId);
        if (signal.sdp) {
          const desc = new RTCSessionDescription(signal.sdp);
          pc.setRemoteDescription(desc)
            .then(async () => {
              if (signal.sdp?.type === 'offer') {
                const answer = await pc.createAnswer();
                await pc.setLocalDescription(answer);
                if (answer.sdp) {
                  socketService.sendVoiceSignal(fromUserId, {
                    sdp: { type: answer.type, sdp: answer.sdp },
                  });
                }
              }
            })
            .catch(() => {});
        } else if (signal.candidate) {
          pc.addIceCandidate(new RTCIceCandidate(signal.candidate)).catch(() => {});
        }
      }
    });

    return () => {
      unsub();
    };
  }, [closePeerConnection, currentUserId, enabled, ensurePeerConnection, leaveVoice]);

  useEffect(() => {
    return () => {
      leaveVoice();
    };
  }, [leaveVoice, roomId]);

  return {
    status,
    isJoined,
    isMuted,
    voicePeers,
    speakingUserIds,
    audioLevelsByUserId,
    localAudioLevel,
    audioPlaybackBlocked,
    errorMessage,
    joinVoice,
    leaveVoice,
    toggleMute,
    resumeRemoteAudio,
  };
}
