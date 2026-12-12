import { useCallback, useEffect, useRef, useState } from 'react';

export interface DirectDeviceGyroOptions {
  maxDeg?: number;
  pitchMaxDeg?: number;
  deadzoneDeg?: number;
}

export interface DirectGyroReading {
  active: boolean;
  steer: number;
  pitch: number;
  roll: number;
  swing: number;
  rawBeta: number;
  rawGamma: number;
  updatedAt: number;
}

export interface UseDirectDeviceGyroResult {
  supported: boolean;
  active: boolean;
  error: string | null;
  gyroRef: React.MutableRefObject<DirectGyroReading>;
  toggle: () => Promise<boolean>;
  enable: () => Promise<boolean>;
  disable: () => void;
  recenter: () => void;
}

type PermissionCapableEvent = {
  requestPermission?: () => Promise<'granted' | 'denied'>;
};

function clampUnit(value: number): number {
  return Math.max(-1, Math.min(1, value));
}

function applyDeadzone(deg: number, deadzone: number, maxDeg: number): number {
  const abs = Math.abs(deg);
  if (abs <= deadzone) return 0;
  const span = Math.max(1, maxDeg - deadzone);
  const normalized = (abs - deadzone) / span;
  return clampUnit(Math.sign(deg) * normalized);
}

export function useDirectDeviceGyro(
  options: DirectDeviceGyroOptions = {}
): UseDirectDeviceGyroResult {
  const maxDeg = Math.max(8, options.maxDeg ?? 26);
  const pitchMaxDeg = Math.max(8, options.pitchMaxDeg ?? 22);
  const deadzoneDeg = Math.max(0, options.deadzoneDeg ?? 2.5);

  const supported =
    typeof window !== 'undefined' &&
    ('DeviceOrientationEvent' in window || 'DeviceMotionEvent' in window);

  const [active, setActive] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const baselineRef = useRef<{ beta: number | null; gamma: number | null }>({
    beta: null,
    gamma: null,
  });
  const gyroRef = useRef<DirectGyroReading>({
    active: false,
    steer: 0,
    pitch: 0,
    roll: 0,
    swing: 0,
    rawBeta: 0,
    rawGamma: 0,
    updatedAt: 0,
  });

  const recenter = useCallback(() => {
    baselineRef.current = {
      beta: gyroRef.current.rawBeta,
      gamma: gyroRef.current.rawGamma,
    };
  }, []);

  const disable = useCallback(() => {
    setActive(false);
    gyroRef.current = {
      ...gyroRef.current,
      active: false,
      steer: 0,
      pitch: 0,
      roll: 0,
      swing: 0,
    };
  }, []);

  const enable = useCallback(async (): Promise<boolean> => {
    if (!supported) {
      setError('Giroscopio no disponible en este dispositivo.');
      return false;
    }
    setError(null);
    try {
      const orientationCtor = (
        window as unknown as { DeviceOrientationEvent?: PermissionCapableEvent }
      ).DeviceOrientationEvent;
      if (orientationCtor && typeof orientationCtor.requestPermission === 'function') {
        const perm = await orientationCtor.requestPermission();
        if (perm !== 'granted') {
          setError('Permiso de giroscopio denegado.');
          return false;
        }
      }
      const motionCtor = (
        window as unknown as { DeviceMotionEvent?: PermissionCapableEvent }
      ).DeviceMotionEvent;
      if (motionCtor && typeof motionCtor.requestPermission === 'function') {
        try {
          await motionCtor.requestPermission();
        } catch {
          // Orientation alone is still sufficient for tilt controls
        }
      }
      baselineRef.current = { beta: null, gamma: null };
      gyroRef.current.active = true;
      setActive(true);
      return true;
    } catch {
      setError('No se pudo activar el giroscopio.');
      return false;
    }
  }, [supported]);

  const toggle = useCallback(async (): Promise<boolean> => {
    if (active) {
      disable();
      return false;
    }
    return enable();
  }, [active, disable, enable]);

  useEffect(() => {
    if (!active || typeof window === 'undefined') return undefined;

    const handleOrientation = (ev: DeviceOrientationEvent) => {
      const beta = typeof ev.beta === 'number' && Number.isFinite(ev.beta) ? ev.beta : 0;
      const gamma = typeof ev.gamma === 'number' && Number.isFinite(ev.gamma) ? ev.gamma : 0;

      if (baselineRef.current.beta === null || baselineRef.current.gamma === null) {
        baselineRef.current = { beta, gamma };
      }

      const isLandscape = window.innerWidth > window.innerHeight;
      const deltaGamma = gamma - (baselineRef.current.gamma ?? 0);
      const deltaBeta = beta - (baselineRef.current.beta ?? 0);

      const steerDeg = isLandscape ? deltaBeta : deltaGamma;
      const pitchDeg = isLandscape ? -deltaGamma : deltaBeta;

      const steer = applyDeadzone(steerDeg, deadzoneDeg, maxDeg);
      const pitch = applyDeadzone(pitchDeg, deadzoneDeg, pitchMaxDeg);

      gyroRef.current = {
        ...gyroRef.current,
        active: true,
        steer,
        pitch,
        roll: steer,
        rawBeta: beta,
        rawGamma: gamma,
        updatedAt: Date.now(),
      };
    };

    const handleMotion = (ev: DeviceMotionEvent) => {
      const acc = ev.acceleration || ev.accelerationIncludingGravity;
      if (!acc) return;
      const ax = typeof acc.x === 'number' ? acc.x : 0;
      const ay = typeof acc.y === 'number' ? acc.y : 0;
      const az = typeof acc.z === 'number' ? acc.z : 0;
      const mag = Math.sqrt(ax * ax + ay * ay + az * az);
      const swing = Math.max(0, Math.min(3, (mag - 9.8) / 8));
      gyroRef.current = {
        ...gyroRef.current,
        swing: swing * 0.65 + gyroRef.current.swing * 0.35,
        updatedAt: Date.now(),
      };
    };

    window.addEventListener('deviceorientation', handleOrientation, true);
    window.addEventListener('devicemotion', handleMotion, true);
    return () => {
      window.removeEventListener('deviceorientation', handleOrientation, true);
      window.removeEventListener('devicemotion', handleMotion, true);
    };
  }, [active, deadzoneDeg, maxDeg, pitchMaxDeg]);

  return {
    supported,
    active,
    error,
    gyroRef,
    toggle,
    enable,
    disable,
    recenter,
  };
}
