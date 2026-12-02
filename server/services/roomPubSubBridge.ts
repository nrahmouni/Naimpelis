import crypto from 'crypto';
import { EventEmitter } from 'events';
import {
  isDistributedStoreEnabled,
  pushDistributedList,
  readDistributedList,
} from './distributedStore.ts';
import { logger } from '../utils/logger.ts';

export interface RoomSyncEnvelope {
  eventId?: string;
  originNodeId: string;
  roomId: string;
  eventType: string;
  payload: unknown;
  ts: number;
}

const NODE_ID = crypto.randomUUID().slice(0, 8);
const ROOM_QUEUE_KEY = 'pubsub:room-queue-v2';

class RoomPubSubBridge extends EventEmitter {
  private publishedCount = 0;
  private receivedCount = 0;
  private lastPublishedAt = 0;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private seenRemoteIds = new Set<string>();
  private seq = 0;

  getNodeId(): string {
    return NODE_ID;
  }

  startSyncLoop(): void {
    if (this.pollTimer || !isDistributedStoreEnabled()) return;
    this.pollTimer = setInterval(() => {
      void this.pullRemoteBusSignals().catch(() => {});
    }, 1500);
    this.pollTimer.unref?.();
  }

  stopSyncLoop(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  ingestRemoteBatch(envelopes: RoomSyncEnvelope[]): number {
    let delivered = 0;
    for (const env of envelopes) {
      if (!env || env.originNodeId === NODE_ID) continue;
      const eid = env.eventId || `${env.originNodeId}:${env.roomId}:${env.ts}:${env.eventType}`;
      if (this.seenRemoteIds.has(eid)) continue;
      this.seenRemoteIds.add(eid);
      if (this.seenRemoteIds.size > 400) {
        const oldest = this.seenRemoteIds.values().next().value;
        if (oldest) this.seenRemoteIds.delete(oldest);
      }
      this.receivedCount += 1;
      delivered += 1;
      this.emit('remote_room_event', env);
    }
    return delivered;
  }

  private async pullRemoteBusSignals(): Promise<void> {
    if (!isDistributedStoreEnabled()) return;
    const batch = await readDistributedList<RoomSyncEnvelope>(ROOM_QUEUE_KEY, -60, -1);
    if (batch.length > 0) {
      this.ingestRemoteBatch(batch);
    }
  }

  async publishRoomEvent(roomId: string, eventType: string, payload: unknown): Promise<void> {
    this.publishedCount += 1;
    this.lastPublishedAt = Date.now();
    this.seq += 1;
    const env: RoomSyncEnvelope = {
      eventId: `${NODE_ID}-${this.lastPublishedAt}-${this.seq}`,
      originNodeId: NODE_ID,
      roomId,
      eventType,
      payload,
      ts: this.lastPublishedAt,
    };
    this.emit('local_room_event', env);
    if (isDistributedStoreEnabled()) {
      await pushDistributedList(ROOM_QUEUE_KEY, env, 120, 300).catch((err) => {
        logger.debug({ err }, 'room_pubsub_remote_publish_failed');
      });
    }
  }

  getStats() {
    return {
      nodeId: NODE_ID,
      mode: isDistributedStoreEnabled() ? 'distributed-redis-queue' : 'single-node-bus',
      publishedCount: this.publishedCount,
      receivedCount: this.receivedCount,
      lastPublishedAt: this.lastPublishedAt,
    };
  }
}

export const roomPubSubBridge = new RoomPubSubBridge();
