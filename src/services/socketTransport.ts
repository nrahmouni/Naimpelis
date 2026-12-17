import {
  Participant,
  RoomRole,
  TvRemoteCommandType,
  VideoState,
} from '../types';
import type { VoiceSignalPayload } from '../shared/protocol';
import { auth } from '../firebase';
import {
  FORCE_OFFLINE_CHANGED_EVENT,
  isForceOfflineEnabled,
} from '../utils/offlineModeManager';
import {
  type ConnectRoomOptions,
  type Listener,
  NON_QUEUEABLE_TYPES,
  type SocketEvent,
} from './socketTypes';

const MAX_PENDING_MESSAGES = 50;
const MAX_WS_BUFFERED_BYTES = 512 * 1024;

export class SocketTransport {
  protected ws: WebSocket | null = null;
  private listeners: Set<Listener> = new Set();
  protected roomId = '';
  protected roomName = '';
  protected user: Participant | null = null;
  protected connectOptions: ConnectRoomOptions = {};
  private reconnectAttempts = 0;
  private hasConnectedOnce = false;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private backpressureFlushTimer: ReturnType<typeof setTimeout> | null = null;
  private lastPongAt = 0;
  private burstTimers: Array<ReturnType<typeof setTimeout>> = [];
  private pingSamples: Array<{ rtt: number; offsetMs: number }> = [];
  private pendingMessages: Array<{ type: string; payload: unknown }> = [];
  private intentionalClose = false;
  private pausedByOfflineMode = false;
  private destroyed = false;
  private cachedIdToken: { uid: string; token: string; fetchedAt: number } | null = null;
  private boundForceOfflineHandler: ((ev: Event) => void) | null = null;
  private boundOnlineHandler: (() => void) | null = null;
  private boundVisibilityHandler: (() => void) | null = null;
  private authUnsubscribe: (() => void) | null = null;
  public latencyMs = 24;
  public serverClockOffsetMs = 0;

  constructor() {
    if (typeof window !== 'undefined') {
      this.boundForceOfflineHandler = (ev: Event) => {
        const enabled = Boolean((ev as CustomEvent<{ enabled?: boolean }>).detail?.enabled);
        if (enabled) {
          this.pauseForForceOffline();
        } else {
          this.resumeFromForceOffline();
        }
      };
      this.boundOnlineHandler = () => {
        this.forceImmediateReconnect();
      };
      window.addEventListener(FORCE_OFFLINE_CHANGED_EVENT, this.boundForceOfflineHandler);
      window.addEventListener('online', this.boundOnlineHandler);
      if (typeof document !== 'undefined') {
        this.boundVisibilityHandler = () => {
          if (document.visibilityState === 'visible') {
            if (this.ws && this.ws.readyState === WebSocket.OPEN) {
              this.lastPongAt = Date.now();
              this.sendRaw('PING', { clientTs: Date.now() });
            } else {
              this.forceImmediateReconnect();
            }
          }
        };
        document.addEventListener('visibilitychange', this.boundVisibilityHandler);
      }
    }
    try {
      const maybeAuth = auth as {
        onAuthStateChanged?: (
          cb: (u: { uid: string; getIdToken: () => Promise<string> } | null) => void
        ) => (() => void) | void;
      } | null;
      const unsub = maybeAuth?.onAuthStateChanged?.((u) => {
        if (!u) {
          this.cachedIdToken = null;
          return;
        }
        void u
          .getIdToken()
          .then((token) => {
            if (token) {
              this.cachedIdToken = { uid: u.uid, token, fetchedAt: Date.now() };
            }
          })
          .catch(() => {});
      });
      if (typeof unsub === 'function') {
        this.authUnsubscribe = unsub;
      }
    } catch {
      // ignore in environments without Firebase auth initialized
    }
  }

  public forceImmediateReconnect(): void {
    if (this.intentionalClose || this.pausedByOfflineMode || isForceOfflineEnabled()) return;
    if (!this.user) return;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.reconnectAttempts = 0;
    if (this.roomId) {
      this.connect(this.roomId, this.user, this.roomName, this.connectOptions);
    } else {
      this.connectPresenceOnly(this.user);
    }
  }

  public getDiagnostics() {
    return {
      connected: Boolean(this.ws && this.ws.readyState === WebSocket.OPEN),
      state: this.getConnectionState(),
      latencyMs: this.latencyMs,
      queuedCount: this.pendingMessages.length,
      reconnectAttempts: this.reconnectAttempts,
    };
  }

  public getConnectionState(): 'open' | 'connecting' | 'paused_offline' | 'closed' {
    if (this.pausedByOfflineMode) return 'paused_offline';
    if (!this.ws) return 'closed';
    if (this.ws.readyState === WebSocket.OPEN) return 'open';
    if (this.ws.readyState === WebSocket.CONNECTING) return 'connecting';
    return 'closed';
  }

  private pauseForForceOffline() {
    this.pausedByOfflineMode = true;
    this.stopHeartbeat();
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.onclose = null;
      this.ws.close();
      this.ws = null;
    }
    this.notifyListeners({ type: 'CONNECTION_STATUS', payload: { connected: false } });
  }

  private resumeFromForceOffline() {
    if (!this.pausedByOfflineMode) return;
    this.pausedByOfflineMode = false;
    if (this.intentionalClose || isForceOfflineEnabled()) return;
    if (this.roomId && this.user) {
      this.connect(this.roomId, this.user, this.roomName, this.connectOptions);
    } else if (this.user) {
      this.connectPresenceOnly(this.user);
    }
  }

  protected async resolveFirebaseIdToken(maxWaitMs = 250): Promise<string | undefined> {
    try {
      const current = auth?.currentUser;
      if (!current) {
        this.cachedIdToken = null;
        return undefined;
      }
      const now = Date.now();
      if (
        this.cachedIdToken &&
        this.cachedIdToken.uid === current.uid &&
        now - this.cachedIdToken.fetchedAt < 45 * 60 * 1000
      ) {
        return this.cachedIdToken.token;
      }
      const freshPromise = current.getIdToken().then((token) => {
        if (token) {
          this.cachedIdToken = { uid: current.uid, token, fetchedAt: Date.now() };
          return token;
        }
        return undefined;
      });
      if (maxWaitMs <= 0) {
        return await freshPromise;
      }
      const winner = await Promise.race([
        freshPromise,
        new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), maxWaitMs)),
      ]);
      if (winner) return winner;
      if (this.cachedIdToken && this.cachedIdToken.uid === current.uid) {
        return this.cachedIdToken.token;
      }
      return undefined;
    } catch {
      return undefined;
    }
  }

  private scheduleBackpressureFlush() {
    if (this.backpressureFlushTimer || this.intentionalClose || this.destroyed) return;
    this.backpressureFlushTimer = setTimeout(() => {
      this.backpressureFlushTimer = null;
      this.flushPendingMessages();
    }, 150);
  }

  private flushPendingMessages() {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const queued = this.pendingMessages.splice(0, 20);
    for (let i = 0; i < queued.length; i += 1) {
      const item = queued[i];
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
        this.pendingMessages.unshift(...queued.slice(i));
        if (this.pendingMessages.length > MAX_PENDING_MESSAGES) {
          this.pendingMessages.length = MAX_PENDING_MESSAGES;
        }
        return;
      }
      const buffered = typeof this.ws.bufferedAmount === 'number' ? this.ws.bufferedAmount : 0;
      if (buffered >= MAX_WS_BUFFERED_BYTES) {
        this.pendingMessages.unshift(...queued.slice(i));
        if (this.pendingMessages.length > MAX_PENDING_MESSAGES) {
          this.pendingMessages.length = MAX_PENDING_MESSAGES;
        }
        this.scheduleBackpressureFlush();
        return;
      }
      try {
        this.ws.send(JSON.stringify(item));
      } catch {
        this.pendingMessages.unshift(...queued.slice(i));
        if (this.pendingMessages.length > MAX_PENDING_MESSAGES) {
          this.pendingMessages.length = MAX_PENDING_MESSAGES;
        }
        this.scheduleBackpressureFlush();
        return;
      }
    }
  }

  private dispatchJoinOrPresence(firebaseIdToken?: string) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    if (this.roomId && this.user) {
      this.sendRaw('JOIN_ROOM', {
        roomId: this.roomId,
        roomName: this.roomName,
        user: this.user,
        pin: this.connectOptions.pin,
        tvAuthToken: this.connectOptions.tvAuthToken,
        firebaseIdToken,
        restoredBlueprint: this.connectOptions.restoredBlueprint,
      });
    } else if (this.user) {
      this.sendRaw('REGISTER_PRESENCE', {
        user: this.user,
        firebaseIdToken,
      });
    }
  }

  connect(
    roomId: string,
    user: Participant,
    roomName?: string,
    options?: ConnectRoomOptions
  ) {
    this.intentionalClose = false;
    this.roomId = roomId.trim().toLowerCase();
    this.roomName = roomName || `Sala ${this.roomId.toUpperCase()}`;
    this.user = user;
    if (options) {
      this.connectOptions = options;
    }

    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    if (isForceOfflineEnabled()) {
      this.pausedByOfflineMode = true;
      this.stopHeartbeat();
      if (this.ws) {
        this.ws.onclose = null;
        this.ws.close();
        this.ws = null;
      }
      this.notifyListeners({ type: 'CONNECTION_STATUS', payload: { connected: false } });
      return;
    }
    this.pausedByOfflineMode = false;

    // Fast path: reuse an already open WebSocket (e.g., transitioning from lobby presence to a room)
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      const targetSocket = this.ws;
      const syncToken = this.cachedIdToken && auth?.currentUser?.uid === this.cachedIdToken.uid
        ? this.cachedIdToken.token
        : undefined;
      if (syncToken || !auth?.currentUser) {
        this.dispatchJoinOrPresence(syncToken);
        this.flushPendingMessages();
        this.notifyListeners({ type: 'CONNECTION_STATUS', payload: { connected: true } });
        if (!this.pingTimer) this.startHeartbeat();
      } else {
        void this.resolveFirebaseIdToken(250).then((firebaseIdToken) => {
          if (!this.ws || this.ws !== targetSocket || targetSocket.readyState !== WebSocket.OPEN) return;
          this.dispatchJoinOrPresence(firebaseIdToken);
          this.flushPendingMessages();
          this.notifyListeners({ type: 'CONNECTION_STATUS', payload: { connected: true } });
          if (!this.pingTimer) this.startHeartbeat();
        });
      }
      return;
    }

    // Fast path: socket is already handshaking — let its onopen handler pick up updated roomId/user/options
    if (this.ws && this.ws.readyState === WebSocket.CONNECTING) {
      return;
    }

    if (this.ws) {
      this.ws.onclose = null;
      this.ws.close();
      this.ws = null;
    }

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws`;

    try {
      const socket = new WebSocket(wsUrl);
      this.ws = socket;

      socket.onopen = async () => {
        const wasReconnect = this.hasConnectedOnce && this.reconnectAttempts > 0;
        this.hasConnectedOnce = true;
        this.reconnectAttempts = 0;
        const firebaseIdToken = await this.resolveFirebaseIdToken(250);
        if (!this.ws || this.ws !== socket || socket.readyState !== WebSocket.OPEN) return;

        this.dispatchJoinOrPresence(firebaseIdToken);
        if (this.roomId && wasReconnect) {
          this.requestSync();
        }

        this.flushPendingMessages();
        this.notifyListeners({ type: 'CONNECTION_STATUS', payload: { connected: true } });
        this.startHeartbeat();
      };

      socket.onmessage = (event) => {
        try {
          const message = JSON.parse(String(event.data)) as SocketEvent;
          if (message.type === 'PONG' && message.payload?.clientTs) {
            const now = Date.now();
            this.lastPongAt = now;
            const rtt = Math.max(4, now - Number(message.payload.clientTs));
            if (rtt < 5000 && typeof message.payload.serverTs === 'number') {
              const offsetMs = message.payload.serverTs + Math.round(rtt / 2) - now;
              this.pingSamples.push({ rtt, offsetMs });
              if (this.pingSamples.length > 8) {
                this.pingSamples.shift();
              }
              let best = this.pingSamples[0];
              for (const s of this.pingSamples) {
                if (s.rtt < best.rtt) best = s;
              }
              this.latencyMs = Math.min(best.rtt, 9999);
              this.serverClockOffsetMs = best.offsetMs;
            } else {
              this.latencyMs = Math.min(rtt, 9999);
            }
            this.notifyListeners({
              type: 'LATENCY_UPDATED',
              payload: { latencyMs: this.latencyMs, serverClockOffsetMs: this.serverClockOffsetMs },
            });
            return;
          }
          this.notifyListeners(message);
        } catch {
          // Ignore malformed non-JSON frame safely
        }
      };

      socket.onclose = () => {
        this.stopHeartbeat();
        this.notifyListeners({ type: 'CONNECTION_STATUS', payload: { connected: false } });
        if (!this.intentionalClose) {
          this.reconnectAttempts += 1;
          const stepDelays = [150, 400, 900, 1800, 3500, 6000];
          const baseDelay =
            stepDelays[Math.min(this.reconnectAttempts - 1, stepDelays.length - 1)] || 6000;
          const jitter = Math.floor(Math.random() * 180);
          const delay = baseDelay + jitter;
          this.reconnectTimer = setTimeout(() => {
            if (this.roomId && this.user) {
              this.connect(this.roomId, this.user, this.roomName, this.connectOptions);
            } else if (this.user) {
              this.connectPresenceOnly(this.user);
            }
          }, delay);
        }
      };

      socket.onerror = () => {
        // Reconnection triggered by onclose
      };
    } catch {
      this.notifyListeners({ type: 'CONNECTION_STATUS', payload: { connected: false } });
    }
  }

  connectPresenceOnly(user: Participant) {
    this.user = user;
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      void this.resolveFirebaseIdToken(250).then((firebaseIdToken) => {
        this.sendRaw('REGISTER_PRESENCE', {
          user,
          roomId: this.roomId || undefined,
          roomName: this.roomName || undefined,
          firebaseIdToken,
        });
      });
      return;
    }
    this.connect('', user, '');
  }

  private startHeartbeat() {
    this.stopHeartbeat();
    this.lastPongAt = Date.now();
    this.sendRaw('PING', { clientTs: Date.now() });
    this.burstTimers.push(
      setTimeout(() => this.sendRaw('PING', { clientTs: Date.now() }), 120),
      setTimeout(() => this.sendRaw('PING', { clientTs: Date.now() }), 240)
    );
    this.pingTimer = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) {
        return;
      }
      const now = Date.now();
      if (this.ws && this.ws.readyState === WebSocket.OPEN && this.lastPongAt > 0 && now - this.lastPongAt > 24_000) {
        try {
          this.ws.close();
        } catch {
          // reconnect triggered by onclose
        }
        return;
      }
      this.sendRaw('PING', { clientTs: now });
    }, 6000);
  }

  private stopHeartbeat() {
    for (const t of this.burstTimers) clearTimeout(t);
    this.burstTimers = [];
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  disconnect() {
    this.intentionalClose = true;
    this.hasConnectedOnce = false;
    this.roomId = '';
    this.roomName = '';
    this.pendingMessages = [];
    this.stopHeartbeat();
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.backpressureFlushTimer) {
      clearTimeout(this.backpressureFlushTimer);
      this.backpressureFlushTimer = null;
    }
    if (this.ws) {
      this.ws.onclose = null;
      this.ws.close();
      this.ws = null;
    }
  }

  public destroy(): void {
    this.destroyed = true;
    this.disconnect();
    this.listeners.clear();
    if (typeof window !== 'undefined') {
      if (this.boundForceOfflineHandler) {
        window.removeEventListener(FORCE_OFFLINE_CHANGED_EVENT, this.boundForceOfflineHandler);
        this.boundForceOfflineHandler = null;
      }
      if (this.boundOnlineHandler) {
        window.removeEventListener('online', this.boundOnlineHandler);
        this.boundOnlineHandler = null;
      }
    }
    if (typeof document !== 'undefined' && this.boundVisibilityHandler) {
      document.removeEventListener('visibilitychange', this.boundVisibilityHandler);
      this.boundVisibilityHandler = null;
    }
    if (this.authUnsubscribe) {
      try {
        this.authUnsubscribe();
      } catch {
        // ignore auth unsubscribe error
      }
      this.authUnsubscribe = null;
    }
  }

  subscribe(listener: Listener) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  isConnected(): boolean {
    return Boolean(this.ws && this.ws.readyState === WebSocket.OPEN);
  }

  emitLocal(event: SocketEvent) {
    this.notifyListeners(event);
  }

  private notifyListeners(event: SocketEvent) {
    this.listeners.forEach((listener) => {
      try {
        listener(event);
      } catch {
        // Isolate subscriber failure so other listeners still receive room/game updates
      }
    });
  }

  protected sendRaw(type: string, payload: unknown) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(JSON.stringify({ type, payload }));
      } catch {
        // ignore raw control frame failure
      }
    }
  }

  protected send(type: string, payload: unknown) {
    const canSendNow =
      this.ws &&
      this.ws.readyState === WebSocket.OPEN &&
      (typeof this.ws.bufferedAmount !== 'number' || this.ws.bufferedAmount < MAX_WS_BUFFERED_BYTES);
    if (canSendNow && this.ws) {
      try {
        this.ws.send(JSON.stringify({ type, payload }));
        return;
      } catch {
        // Fall through to pending queue on send error
      }
    }
    if (!NON_QUEUEABLE_TYPES.has(type) && !this.intentionalClose && !this.destroyed) {
      this.pendingMessages.push({ type, payload });
      if (this.pendingMessages.length > MAX_PENDING_MESSAGES) {
        this.pendingMessages.shift();
      }
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.scheduleBackpressureFlush();
      }
    }
  }

  requestSync() {
    if (!this.roomId) return;
    this.sendRaw('SYNC_REQUEST', {
      roomId: this.roomId,
    });
  }

  syncVideoState(
    action: 'play' | 'pause' | 'seek' | 'change_url',
    videoState: VideoState,
    updatedBy: string
  ) {
    this.send('SYNC_VIDEO_STATE', {
      roomId: this.roomId,
      action,
      videoState,
      updatedBy,
    });
  }

  sendChatMessage(user: Participant, text: string) {
    this.send('SEND_CHAT', {
      roomId: this.roomId,
      text,
      user,
    });
  }

  pinChatMessage(messageId: string) {
    if (!this.roomId || !messageId) return;
    this.send('PIN_CHAT_MESSAGE', {
      roomId: this.roomId,
      messageId,
    });
  }

  unpinChatMessage() {
    if (!this.roomId) return;
    this.send('UNPIN_CHAT_MESSAGE', {
      roomId: this.roomId,
    });
  }

  sendTypingState(user: Participant, isTyping: boolean) {
    if (!this.roomId) return;
    this.send('TYPING_STATE', {
      roomId: this.roomId,
      userId: user.id,
      userName: user.name,
      isTyping,
    });
  }

  sendReaction(user: Participant, emoji: string) {
    this.send('SEND_REACTION', {
      roomId: this.roomId,
      emoji,
      user,
    });
  }

  transferHost(newHostId: string) {
    this.send('TRANSFER_HOST', {
      roomId: this.roomId,
      newHostId,
    });
  }

  setParticipantRole(targetUserId: string, role: RoomRole) {
    this.send('SET_PARTICIPANT_ROLE', {
      roomId: this.roomId,
      targetUserId,
      role,
    });
  }

  updateProfile(userId: string, userName: string, userAvatar: string, userColor: string) {
    if (this.user && this.user.id === userId) {
      this.user = {
        ...this.user,
        name: userName,
        avatar: userAvatar,
        color: userColor,
      };
    }
    this.send('UPDATE_PROFILE', {
      roomId: this.roomId,
      userId,
      userName,
      userAvatar,
      userColor,
    });
  }

  startCloudBrowser(url: string, updatedBy: string) {
    this.send('CLOUD_BROWSER_START', {
      roomId: this.roomId,
      url,
      updatedBy,
    });
  }

  sendCloudBrowserInput(
    input:
      | { type: 'click'; x: number; y: number }
      | { type: 'scroll'; deltaY: number }
      | { type: 'type'; text: string }
      | { type: 'key'; key: string }
      | { type: 'navigate'; url: string }
      | { type: 'back' }
      | { type: 'reload' }
  ) {
    this.send('CLOUD_BROWSER_INPUT', {
      roomId: this.roomId,
      input,
    });
  }

  stopCloudBrowser() {
    this.send('CLOUD_BROWSER_STOP', {
      roomId: this.roomId,
    });
  }

  addToQueue(item: unknown) {
    this.send('QUEUE_ADD', {
      roomId: this.roomId,
      item,
    });
  }

  removeFromQueue(itemId: string) {
    this.send('QUEUE_REMOVE', {
      roomId: this.roomId,
      itemId,
    });
  }

  promoteQueueItem(itemId: string) {
    this.send('QUEUE_PROMOTE', {
      roomId: this.roomId,
      itemId,
    });
  }

  reorderQueueItem(itemId: string, direction?: 'up' | 'down', targetIndex?: number) {
    if (!this.roomId || !itemId) return;
    this.send('QUEUE_REORDER', {
      roomId: this.roomId,
      itemId,
      direction,
      targetIndex,
    });
  }

  voteQueueItem(itemId: string, userId: string) {
    this.send('QUEUE_VOTE', {
      roomId: this.roomId,
      itemId,
      userId,
    });
  }

  setHostLock(hostOnlyControl: boolean) {
    this.send('SET_HOST_LOCK', {
      roomId: this.roomId,
      hostOnlyControl,
    });
  }

  startPoll(question: string, options: unknown[], durationSec = 25) {
    this.send('POLL_START', {
      roomId: this.roomId,
      question,
      options,
      durationSec,
    });
  }

  votePoll(pollId: string, optionId: string) {
    this.send('POLL_VOTE', {
      roomId: this.roomId,
      pollId,
      optionId,
    });
  }

  closePoll(pollId: string) {
    this.send('POLL_CLOSE', {
      roomId: this.roomId,
      pollId,
    });
  }

  submitRoomPin(pin: string) {
    this.connectOptions = { ...this.connectOptions, pin };
    if (this.ws && this.ws.readyState === WebSocket.OPEN && this.user) {
      void this.resolveFirebaseIdToken().then((firebaseIdToken) => {
        this.sendRaw('JOIN_ROOM', {
          roomId: this.roomId,
          roomName: this.roomName,
          user: this.user,
          pin,
          firebaseIdToken,
        });
      });
    } else if (this.roomId && this.user) {
      this.connect(this.roomId, this.user, this.roomName, this.connectOptions);
    }
  }

  setRoomPin(pinCode: string) {
    if (pinCode && /^[0-9]{4}$/.test(pinCode)) {
      this.connectOptions = { ...this.connectOptions, pin: pinCode };
    }
    this.send('SET_ROOM_PIN', {
      roomId: this.roomId,
      pinCode,
    });
  }

  renameRoom(roomName: string) {
    const trimmed = roomName.trim().slice(0, 60);
    if (!trimmed) return;
    this.roomName = trimmed;
    this.send('RENAME_ROOM', {
      roomId: this.roomId,
      roomName: trimmed,
    });
  }

  claimTvPairingCode(code: string, roomName: string, claimedBy: string) {
    this.send('TV_CLAIM_CODE', {
      code: code.trim(),
      roomId: this.roomId,
      roomName,
      claimedBy,
    });
  }

  sendTvRemoteCommand(command: TvRemoteCommandType, senderName: string) {
    this.send('TV_REMOTE_COMMAND', {
      roomId: this.roomId,
      command,
      senderName,
    });
  }

  sendRoomInvite(params: {
    toUserId: string;
    toFriendCode?: string;
    toUserName?: string;
    fromUser: { id: string; name: string; avatar: string; color: string };
    roomId: string;
    roomName: string;
    mediaTitle?: string;
  }) {
    this.send('SEND_ROOM_INVITE', params);
  }

  notifyFriendAdded(params: {
    toUserId: string;
    toFriendCode?: string;
    fromUser: { id: string; name: string; avatar: string; color: string };
  }) {
    this.send('NOTIFY_FRIEND_ADDED', params);
  }

  joinVoiceCall() {
    if (!this.roomId) return;
    this.send('VOICE_JOIN', { roomId: this.roomId });
  }

  leaveVoiceCall() {
    if (!this.roomId) return;
    this.send('VOICE_LEAVE', { roomId: this.roomId });
  }

  updateVoiceMute(isMuted: boolean) {
    if (!this.roomId) return;
    this.send('VOICE_STATE_UPDATE', { roomId: this.roomId, isMuted });
  }

  sendVoiceSignal(payload: Omit<VoiceSignalPayload, 'roomId'>) {
    if (!this.roomId) return;
    this.send('VOICE_SIGNAL', {
      roomId: this.roomId,
      ...payload,
    });
  }
}
