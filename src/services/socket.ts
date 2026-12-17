import { SocketTransport } from './socketTransport';

export type { SocketPayload, SocketEvent, ConnectRoomOptions } from './socketTypes';

class SocketService extends SocketTransport {
  getActiveRoomId(): string {
    return this.roomId;
  }
}

export const socketService = new SocketService();
