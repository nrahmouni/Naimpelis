import { SocketTransport } from './socketTransport';
import type { RoomGameInviteType } from '../shared/protocol';

class SocketService extends SocketTransport {
  public getActiveRoomId(): string {
    return this.roomId;
  }

  public joinGyroChannel(
    role: 'display' | 'controller' | string,
    deviceName?: string,
    roomId?: string,
    opts?: Record<string, unknown>
  ): void {
    this.send('GYRO_JOIN', {
      roomId: roomId || this.roomId,
      role,
      deviceName: deviceName || this.user?.name || 'Jugador',
      ...(opts || {}),
    });
  }

  public sendGyroInput(payload: Record<string, unknown>, roomId?: string): void {
    this.sendRaw('GYRO_INPUT', {
      roomId: roomId || this.roomId,
      ...payload,
    });
  }

  public sendRacingTelemetry(payload: Record<string, unknown>, roomId?: string): void {
    this.sendRaw('RACING_TELEMETRY', {
      roomId: roomId || this.roomId,
      ...payload,
    });
  }

  public respondToGameInvite(
    gameType: RoomGameInviteType | string,
    status: 'accepted' | 'declined',
    inviteId?: string
  ): void {
    this.send('GAME_INVITE_RESPONSE', {
      roomId: this.roomId,
      gameType,
      status,
      accepted: status === 'accepted',
      inviteId,
    });
  }

  public sendGameAction(type: string, payload: Record<string, unknown> = {}): void {
    if (!this.roomId) return;
    this.send(type, {
      roomId: this.roomId,
      ...payload,
    });
  }
}

export const socketService = new SocketService();
