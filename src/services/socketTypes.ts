import type { RestoredRoomBlueprint } from '../types';

export interface SocketEvent {
  type: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  payload?: any;
}

export type Listener = (event: SocketEvent) => void;

export interface ConnectRoomOptions {
  pin?: string;
  tvAuthToken?: string;
  restoredBlueprint?: RestoredRoomBlueprint;
}

export const NON_QUEUEABLE_TYPES = new Set<string>([
  'PING',
  'PONG',
  'TYPING_STATE',
  'GYRO_INPUT',
  'RACING_TELEMETRY',
  'VOICE_SIGNAL',
  'SYNC_REQUEST',
]);
