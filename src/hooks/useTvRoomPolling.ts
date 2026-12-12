import { useCallback, useEffect } from 'react';
import { socketService } from '../services/socket';
import { safeFetchJson } from '../utils/safeFetchJson';
import { pickLang } from '../utils/i18n';
import type { AppLanguage, Participant, TvRemoteCommand, VideoState } from '../types';

interface UseTvRoomPollingOptions {
  inRoom: boolean;
  isTvMode: boolean;
  roomId: string;
  roomName: string;
  lang: AppLanguage;
  profileId: string;
  profileName: string;
  tvAuthToken: string;
  sessionPinMap: Record<string, string>;
  setRoomName: React.Dispatch<React.SetStateAction<string>>;
  setParticipants: React.Dispatch<React.SetStateAction<Participant[]>>;
  setVideoState: React.Dispatch<React.SetStateAction<VideoState>>;
  setPinPromptState: React.Dispatch<
    React.SetStateAction<{ open: boolean; roomName: string; invalidAttempt: boolean }>
  >;
  setTvClaimStatus: React.Dispatch<
    React.SetStateAction<{ type: 'success' | 'error'; message: string } | null>
  >;
  tvClaimTimerRef: React.MutableRefObject<ReturnType<typeof setTimeout> | null>;
}

export function useTvRoomPolling({
  inRoom,
  isTvMode,
  roomId,
  roomName,
  lang,
  profileId,
  profileName,
  tvAuthToken,
  sessionPinMap,
  setRoomName,
  setParticipants,
  setVideoState,
  setPinPromptState,
  setTvClaimStatus,
  tvClaimTimerRef,
}: UseTvRoomPollingOptions) {
  const showTvClaimMessage = useCallback(
    (type: 'success' | 'error', message: string) => {
      if (tvClaimTimerRef.current) {
        clearTimeout(tvClaimTimerRef.current);
      }
      setTvClaimStatus({ type, message });
      tvClaimTimerRef.current = setTimeout(() => {
        setTvClaimStatus(null);
      }, 4500);
    },
    [setTvClaimStatus, tvClaimTimerRef]
  );

  const handleClaimTvCode = useCallback(
    async (rawCode: string): Promise<boolean> => {
      const code = String(rawCode || '')
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '');
      if (!code || !roomId) {
        showTvClaimMessage(
          'error',
          pickLang(lang, {
            es: 'Introduce un código válido de Smart TV.',
            ca: 'Introdueix un codi vàlid de Smart TV.',
            en: 'Enter a valid Smart TV pairing code.',
          })
        );
        return false;
      }

      try {
        const res = await fetch('/api/tv/pair/claim', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            code,
            roomId,
            roomName: roomName || `Sala ${roomId.toUpperCase()}`,
            claimedBy: profileName,
            claimedById: profileId,
            pinCode: sessionPinMap[roomId.toLowerCase()] || undefined,
          }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          success?: boolean;
          error?: string;
        };
        if (!res.ok || data.error) {
          showTvClaimMessage(
            'error',
            data.error ||
              pickLang(lang, {
                es: 'Código de TV no encontrado o caducado.',
                ca: 'Codi de TV no trobat o caducat.',
                en: 'TV pairing code not found or expired.',
              })
          );
          return false;
        }

        socketService.claimTvPairingCode(code, roomName, profileName);
        showTvClaimMessage(
          'success',
          pickLang(lang, {
            es: 'Smart TV vinculada a tu sala.',
            ca: 'Smart TV vinculada a la teva sala.',
            en: 'Smart TV linked to your room.',
          })
        );
        return true;
      } catch {
        showTvClaimMessage(
          'error',
          pickLang(lang, {
            es: 'No se pudo vincular la Smart TV.',
            ca: 'No s’ha pogut vincular la Smart TV.',
            en: 'Failed to link Smart TV.',
          })
        );
        return false;
      }
    },
    [lang, profileId, profileName, roomId, roomName, sessionPinMap, showTvClaimMessage]
  );

  const handleSendTvRemoteCommand = useCallback(
    (command: TvRemoteCommand) => {
      socketService.sendTvRemoteCommand(command, profileName);
    },
    [profileName]
  );

  useEffect(() => {
    if (!isTvMode || !inRoom || !roomId) return undefined;

    let cancelled = false;
    let activeAbort: AbortController | null = null;

    const poll = async () => {
      if (cancelled || socketService.isConnected()) return;
      activeAbort?.abort();
      const ctrl = new AbortController();
      activeAbort = ctrl;
      try {
        const params = new URLSearchParams({ roomId });
        if (tvAuthToken) params.set('token', tvAuthToken);
        const data = await safeFetchJson<{
          roomName?: string;
          participants?: Participant[];
          videoState?: VideoState;
          pinRequired?: boolean;
        }>(`/api/tv/room-state?${params.toString()}`, { signal: ctrl.signal });
        if (cancelled || !data) return;
        if (data.pinRequired) {
          setPinPromptState({
            open: true,
            roomName: data.roomName || roomName,
            invalidAttempt: false,
          });
          return;
        }
        if (data.roomName) setRoomName(data.roomName);
        if (Array.isArray(data.participants)) setParticipants(data.participants);
        if (data.videoState) setVideoState(data.videoState);
      } catch {
        // Retry on next interval
      }
    };

    const timer = window.setInterval(() => {
      void poll();
    }, 5000);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      activeAbort?.abort();
    };
  }, [
    inRoom,
    isTvMode,
    roomId,
    roomName,
    setParticipants,
    setPinPromptState,
    setRoomName,
    setVideoState,
    tvAuthToken,
  ]);

  return {
    handleClaimTvCode,
    handleSendTvRemoteCommand,
  };
}
