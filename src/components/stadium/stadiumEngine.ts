import * as THREE from 'three';
import Hls from 'hls.js';
import {
  CSS3DRenderer,
  CSS3DObject,
} from 'three/examples/jsm/renderers/CSS3DRenderer.js';
import {
  STADIUM_DIMENSIONS,
  clampHeadLook,
  getStadiumSeatById,
  type StadiumHeadLookPayload,
  type StadiumLightingMode,
  type StadiumQualityTier,
  type StadiumReactionType,
} from '../../shared/stadiumMode';
import type { VideoState } from '../../types';
import {
  applyPolyHavenHdri,
  create3dParticleBurstSystem,
  createResilientWebGlRenderer,
  createThreeFramePacer,
  detectSoftwareGl,
  getMaxSafeAnisotropy,
  initRoomEnvironment,
  observeHostResize,
} from '../games/arcade/threeProHelpers';
import {
  createDrsController,
  createProPostComposer,
  type ProPostComposerHandle,
} from '../games/arcade/threePostFxHelpers';
import { createStadiumSpatialAudio } from './stadiumAudio';
import {
  buildHyperRealisticStadium,
  type StadiumAvatarParticipant,
} from './stadiumGeometry';
import {
  createJumbotronStandbyBoard,
  createStadiumSkyTexture,
} from './stadiumTextures';

export interface StadiumScreenStatus {
  mode: 'standby' | 'video_texture' | 'css3d_iframe' | 'cors_fallback';
  vrCompatible: boolean;
  notice?: string | null;
}

export interface StadiumEngineDiagnostics {
  fps: number;
  isSoftwareGl: boolean;
  effectiveQuality: Exclude<StadiumQualityTier, 'auto'>;
  xrSupported: boolean;
  xrActive: boolean;
  screenStatus: StadiumScreenStatus;
}

export interface StadiumEngineOptions {
  container: HTMLElement;
  cssContainer: HTMLElement;
  roomName: string;
  initialLighting: StadiumLightingMode;
  initialQuality: StadiumQualityTier;
  initialSeatId: string | null;
  onPickSeat: (seatId: string) => void;
  onHeadLookChange: (yaw: number, pitch: number) => void;
  onContextUnavailable: (reason: string) => void;
  onDiagnosticsChange: (diag: StadiumEngineDiagnostics) => void;
}

export type StadiumCameraMode = 'seat' | 'screen' | 'pitch' | 'orbit';

export interface StadiumEngineHandle {
  setLighting: (mode: StadiumLightingMode) => void;
  setQuality: (tier: StadiumQualityTier) => void;
  setSeat: (seatId: string | null) => void;
  setScreenZoom: (zoomed: boolean) => void;
  setCameraMode: (mode: StadiumCameraMode) => void;
  nudgeLook: (deltaYaw: number, deltaPitch: number) => void;
  zoomBy: (delta: number) => void;
  resetView: () => void;
  setGyroEnabled: (enabled: boolean) => Promise<boolean>;
  setAmbientVolume: (vol01: number) => void;
  setAmbientMuted: (muted: boolean) => void;
  setMatchVolume: (vol01: number) => void;
  setMatchMuted: (muted: boolean) => void;
  syncVideoState: (vs: VideoState, serverClockOffsetMs: number) => void;
  syncRoomState: (params: {
    roomName: string;
    participants: StadiumAvatarParticipant[];
    occupiedSeatToUser: Map<string, string>;
    selfSeatId: string | null;
    crowdSurgeUntilMs: number;
    waveStartedAtMs: number;
    headLooks: Record<string, StadiumHeadLookPayload>;
  }) => void;
  triggerReaction: (userId: string, kind: StadiumReactionType, nowMs?: number) => void;
  unlockAudio: () => void;
  toggleVrSession: () => Promise<{ ok: boolean; message?: string }>;
  dispose: () => void;
}

const FOG_CONFIG: Record<StadiumLightingMode, { color: number; density: number; exposure: number }> = {
  day: { color: 0xb9d7ef, density: 0.0016, exposure: 1.06 },
  sunset: { color: 0xd98a64, density: 0.0023, exposure: 1.08 },
  night: { color: 0x0b1628, density: 0.0025, exposure: 1.15 },
};

function extractYoutubeEmbedUrl(rawUrl: string): string | null {
  try {
    const u = new URL(rawUrl);
    if (u.hostname.includes('youtu.be')) {
      const id = u.pathname.replace('/', '').trim();
      return id ? `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?autoplay=1&rel=0` : null;
    }
    if (u.hostname.includes('youtube.com')) {
      const v = u.searchParams.get('v');
      if (v) return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(v)}?autoplay=1&rel=0`;
      if (u.pathname.includes('/embed/')) return rawUrl;
    }
  } catch {
    // ignore malformed URL
  }
  return null;
}

export function createStadiumEngine(opts: StadiumEngineOptions): StadiumEngineHandle | null {
  const { container, cssContainer } = opts;
  const isSoftwareGl = detectSoftwareGl();

  const renderer = createResilientWebGlRenderer(isSoftwareGl, { exposure: 1.12 });
  if (!renderer) {
    opts.onContextUnavailable('Tu dispositivo no dispone de WebGL para el estadio 3D.');
    return null;
  }

  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.style.touchAction = 'none';
  renderer.domElement.setAttribute('aria-label', 'Estadio de fútbol 3D');
  container.innerHTML = '';
  container.appendChild(renderer.domElement);

  const cssRenderer = new CSS3DRenderer();
  cssRenderer.domElement.style.position = 'absolute';
  cssRenderer.domElement.style.inset = '0';
  cssRenderer.domElement.style.pointerEvents = 'none';
  cssContainer.innerHTML = '';
  cssContainer.appendChild(cssRenderer.domElement);

  const scene = new THREE.Scene();
  const cssScene = new THREE.Scene();
  const fog = new THREE.FogExp2(FOG_CONFIG.night.color, FOG_CONFIG.night.density);
  scene.fog = fog;

  const initW = Math.max(160, container.clientWidth || window.innerWidth || 960);
  const initH = Math.max(120, container.clientHeight || window.innerHeight || 540);
  const camera = new THREE.PerspectiveCamera(58, initW / initH, 0.25, 640);
  camera.rotation.order = 'YXZ';

  // Camera rig lets WebXR headsets track cleanly from the selected stadium seat
  const cameraRig = new THREE.Group();
  cameraRig.add(camera);
  scene.add(cameraRig);

  const envHandle = initRoomEnvironment(scene, renderer);
  // Silent optional upgrade if CDN serves Poly Haven HDR; RoomEnvironment stays active on 404
  const hdriHandle = applyPolyHavenHdri(
    scene,
    renderer,
    'assets/games/hdri/evening_road_01_1k.hdr',
    isSoftwareGl,
    { setBackground: false, envIntensity: 0.72 }
  );

  const anisotropy = getMaxSafeAnisotropy(renderer, isSoftwareGl);
  const initialMaxCrowd = isSoftwareGl ? 1400 : 4200;
  const stadium = buildHyperRealisticStadium(anisotropy, initialMaxCrowd);
  scene.add(stadium.root);

  const pyroBurst = create3dParticleBurstSystem(scene, 140);
  const standbyBoard = createJumbotronStandbyBoard();
  const spatialAudio = createStadiumSpatialAudio(0.32);

  // Sky dome textures cached per lighting mode
  const skyCache = new Map<StadiumLightingMode, THREE.CanvasTexture>();
  const getSky = (mode: StadiumLightingMode): THREE.CanvasTexture => {
    const existing = skyCache.get(mode);
    if (existing) return existing;
    const tex = createStadiumSkyTexture(mode);
    skyCache.set(mode, tex);
    return tex;
  };

  let currentLighting: StadiumLightingMode = opts.initialLighting;
  let currentQuality: StadiumQualityTier = opts.initialQuality;
  let effectiveQuality: Exclude<StadiumQualityTier, 'auto'> = isSoftwareGl ? 'low' : 'high';
  let composer: ProPostComposerHandle | null = null;
  let currentSeatId: string | null = opts.initialSeatId;
  let screenZoomed = false;
  let disposed = false;
  let contextLost = false;

  const drs = createDrsController(renderer, {
    minRatio: 0.75,
    maxRatio: isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2),
    isSoftwareGl,
    onScaleChange: () => {
      composer?.setSize(viewportW, viewportH);
    },
  });

  let viewportW = initW;
  let viewportH = initH;

  // Screen video texture + CSS3D iframe bridge
  const screenMat = stadium.screenMesh.material as THREE.MeshBasicMaterial;
  screenMat.map = standbyBoard.texture;
  screenMat.needsUpdate = true;

  let hlsInstance: Hls | null = null;
  let videoEl: HTMLVideoElement | null = null;
  let videoTexture: THREE.VideoTexture | null = null;
  let activeVideoUrl = '';
  let activeVideoMode: VideoState['mode'] = 'idle';
  let matchVolume = 0.85;
  let matchMuted = false;
  let cssObject: CSS3DObject | null = null;
  let cssIframeEl: HTMLIFrameElement | null = null;
  let screenStatus: StadiumScreenStatus = { mode: 'standby', vrCompatible: true, notice: null };

  // Room sync mirrors
  let latestRoomName = opts.roomName;
  let latestParticipants: StadiumAvatarParticipant[] = [];
  let latestOccupiedMap = new Map<string, string>();
  let latestHeadLooks: Record<string, StadiumHeadLookPayload> = {};
  let latestVideoState: VideoState | null = null;
  let crowdSurgeUntilMs = 0;
  let waveStartedAtMs = 0;
  let goalFlashUntilMs = 0;
  let reactionBannerText: string | null = null;
  let reactionBannerUntilMs = 0;
  let hoveredSeatId: string | null = null;

  const isMobileLike =
    typeof window !== 'undefined' &&
    ((typeof window.matchMedia === 'function' &&
      window.matchMedia('(pointer: coarse)').matches) ||
      /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || ''));

  // Camera look & orbit state
  let cameraMode: StadiumCameraMode = 'seat';
  let baseYaw = 0;
  let lookYaw = 0;
  let lookPitch = 0.04;
  let targetLookYaw = 0;
  let targetLookPitch = 0.04;
  let orbitYaw = 0.58;
  let orbitPitch = 0.52;
  let orbitRadius = 148;
  let targetOrbitYaw = 0.58;
  let targetOrbitPitch = 0.52;
  let targetOrbitRadius = 148;
  let lastLookEmitMs = 0;
  let lastEmittedYaw = 0;
  let lastEmittedPitch = 0.04;
  const screenTargetVec = new THREE.Vector3();
  const orbitFocusVec = new THREE.Vector3(0, 6, -4);
  const rigTargetPos = new THREE.Vector3();
  let gyroEnabled = false;
  let gyroBaselineAlpha: number | null = null;

  // Drag / click / multi-touch pinch state
  const activePointers = new Map<number, { x: number; y: number }>();
  let isDragging = false;
  let lastPointerX = 0;
  let lastPointerY = 0;
  let dragDistance = 0;
  let lastPinchDist = 0;
  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();

  // XR state
  let xrSupported = false;
  let xrActive = false;
  let xrSession: XRSession | null = null;

  const updateCameraPlacement = () => {
    const seat = getStadiumSeatById(currentSeatId);
    if (seat) {
      cameraRig.position.set(seat.eyePosition.x, seat.eyePosition.y, seat.eyePosition.z);
      baseYaw = seat.facingYaw;
    } else {
      cameraRig.position.set(0, 8.8, 46);
      baseYaw = 0;
    }
    if (xrActive) {
      cameraRig.rotation.set(0, baseYaw, 0);
    } else {
      cameraRig.rotation.set(0, 0, 0);
    }
  };
  updateCameraPlacement();

  const applyLightingMode = (mode: StadiumLightingMode) => {
    currentLighting = mode;
    const sky = getSky(mode);
    scene.background = sky;
    const cfg = FOG_CONFIG[mode];
    fog.color.setHex(cfg.color);
    fog.density = cfg.density;
    renderer.toneMappingExposure = cfg.exposure;
    stadium.applyLighting(mode);
  };
  applyLightingMode(currentLighting);

  const rebuildPostPipeline = () => {
    composer?.dispose();
    composer = null;
    // Skip HalfFloat MSAA EffectComposer on mobile/software GPUs to prevent bright tile blowout artifacts
    if (isSoftwareGl || xrActive || isMobileLike) return;
    if (effectiveQuality === 'ultra') {
      composer = createProPostComposer(renderer, scene, camera, {
        width: viewportW,
        height: viewportH,
        isSoftwareGl,
        bloom: {
          strength: currentLighting === 'night' ? 0.07 : 0.04,
          radius: 0.18,
          threshold: 1.65,
        },
        smaa: true,
      });
    }
  };

  const applyEffectiveQuality = (q: Exclude<StadiumQualityTier, 'auto'>) => {
    effectiveQuality = q;
    if (q === 'low') {
      renderer.setPixelRatio(1);
      renderer.shadowMap.enabled = false;
      stadium.setCrowdVisibleRatio(0.35);
    } else if (q === 'medium') {
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
      renderer.shadowMap.enabled = !isSoftwareGl;
      stadium.setCrowdVisibleRatio(0.6);
    } else if (q === 'high') {
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
      renderer.shadowMap.enabled = !isSoftwareGl;
      stadium.setCrowdVisibleRatio(0.85);
    } else {
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.shadowMap.enabled = !isSoftwareGl;
      stadium.setCrowdVisibleRatio(1);
    }
    rebuildPostPipeline();
    emitDiagnostics();
  };

  const refreshStandbyCanvas = (banner?: string | null) => {
    const title =
      latestVideoState && latestVideoState.mode !== 'idle'
        ? latestVideoState.title
        : 'Pantalla Gigante Lista';
    const subtitle =
      latestVideoState && latestVideoState.mode !== 'idle'
        ? latestVideoState.subtitle || ''
        : 'Pon un partido, canal o vídeo en la sala para verlo aquí en directo';
    standbyBoard.update({
      roomName: latestRoomName,
      title,
      subtitle,
      isLive: Boolean(latestVideoState?.isLive && latestVideoState?.mode !== 'idle'),
      participantCount: Math.max(1, latestParticipants.length),
      bannerText: banner ?? screenStatus.notice ?? null,
      reactionFlash: Date.now() < reactionBannerUntilMs ? reactionBannerText : null,
    });
  };

  const cleanupVideoSources = () => {
    if (hlsInstance) {
      hlsInstance.destroy();
      hlsInstance = null;
    }
    if (videoTexture) {
      videoTexture.dispose();
      videoTexture = null;
    }
    if (videoEl) {
      try {
        videoEl.pause();
        videoEl.removeAttribute('src');
        videoEl.load();
      } catch {
        // ignore
      }
      videoEl = null;
    }
    if (cssObject) {
      cssScene.remove(cssObject);
      cssObject = null;
    }
    if (cssIframeEl) {
      cssIframeEl.src = 'about:blank';
      cssIframeEl.remove();
      cssIframeEl = null;
    }
    activeVideoUrl = '';
    activeVideoMode = 'idle';
  };

  const attachCss3dIframe = (srcUrl: string, notice: string) => {
    cleanupVideoSources();
    const d = STADIUM_DIMENSIONS;
    const iframe = document.createElement('iframe');
    iframe.src = srcUrl;
    iframe.allow = 'autoplay; fullscreen; encrypted-media; picture-in-picture';
    iframe.setAttribute('allowfullscreen', 'true');
    iframe.referrerPolicy = 'no-referrer';
    // Match 16:9 pixel scale to CSS3D world units (1000px = 44m)
    iframe.style.width = '1120px';
    iframe.style.height = '630px';
    iframe.style.border = '0';
    iframe.style.background = '#000';
    iframe.style.pointerEvents = 'auto';

    const obj = new CSS3DObject(iframe);
    obj.position.set(d.screenCenter.x, d.screenCenter.y, d.screenCenter.z + 0.14);
    const scaleFactor = d.screenWidth / 1120;
    obj.scale.set(scaleFactor, scaleFactor, scaleFactor);
    cssScene.add(obj);

    cssIframeEl = iframe;
    cssObject = obj;
    screenMat.map = standbyBoard.texture;
    screenMat.needsUpdate = true;

    screenStatus = {
      mode: 'css3d_iframe',
      vrCompatible: false,
      notice,
    };
    refreshStandbyCanvas(notice);
    emitDiagnostics();
  };

  const attachVideoTextureStream = (vs: VideoState, serverClockOffsetMs: number) => {
    cleanupVideoSources();
    const v = document.createElement('video');
    v.crossOrigin = 'anonymous';
    v.playsInline = true;
    v.muted = matchMuted;
    v.volume = matchVolume;
    v.autoplay = true;
    v.preload = 'auto';

    const onCorsOrError = () => {
      if (disposed) return;
      screenStatus = {
        mode: 'cors_fallback',
        vrCompatible: false,
        notice:
          'Esta señal impide renderizarse como textura WebGL (CORS/DRM). Usa vista 2D o una fuente con CORS.',
      };
      screenMat.map = standbyBoard.texture;
      screenMat.needsUpdate = true;
      refreshStandbyCanvas(screenStatus.notice);
      emitDiagnostics();
    };

    v.addEventListener('error', onCorsOrError);

    if (vs.mode === 'hls' && Hls.isSupported()) {
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: vs.isLive,
      });
      hlsInstance = hls;
      hls.loadSource(vs.url);
      hls.attachMedia(v);
      hls.on(Hls.Events.ERROR, (_ev, data) => {
        if (data.fatal) onCorsOrError();
      });
    } else {
      v.src = vs.url;
    }

    const vTex = new THREE.VideoTexture(v);
    vTex.colorSpace = THREE.SRGBColorSpace;
    vTex.minFilter = THREE.LinearFilter;
    vTex.magFilter = THREE.LinearFilter;
    vTex.generateMipmaps = false;

    videoEl = v;
    videoTexture = vTex;
    activeVideoUrl = vs.url;
    activeVideoMode = vs.mode;

    screenMat.map = vTex;
    screenMat.needsUpdate = true;

    // Initial playback clock sync within <= 1s
    if (!vs.isLive && Number.isFinite(vs.currentTime)) {
      const elapsed = vs.isPlaying ? Math.max(0, (Date.now() + serverClockOffsetMs - vs.lastUpdated) / 1000) : 0;
      const target = Math.max(0, vs.currentTime + elapsed);
      try {
        v.currentTime = target;
      } catch {
        // will seek once metadata loads
      }
    }
    if (vs.isPlaying) {
      void v.play().catch(() => {});
    }

    screenStatus = {
      mode: 'video_texture',
      vrCompatible: true,
      notice: null,
    };
    emitDiagnostics();
  };

  let fps = isSoftwareGl ? 15 : 60;
  let fpsAccum = 0;
  let fpsFrames = 0;
  let lastDiagEmitMs = 0;

  const emitDiagnostics = () => {
    opts.onDiagnosticsChange({
      fps: Math.round(fps),
      isSoftwareGl,
      effectiveQuality,
      xrSupported,
      xrActive,
      screenStatus,
    });
  };

  if (typeof navigator !== 'undefined' && 'xr' in navigator && navigator.xr) {
    void navigator.xr
      .isSessionSupported('immersive-vr')
      .then((supported) => {
        if (!disposed) {
          xrSupported = Boolean(supported);
          emitDiagnostics();
        }
      })
      .catch(() => {});
  }

  // Initialize effective quality after diagnostics helper is ready
  applyEffectiveQuality(
    currentQuality === 'auto' ? (isSoftwareGl ? 'low' : 'high') : currentQuality
  );
  refreshStandbyCanvas();

  // Resize observer
  const unobserveResize = observeHostResize(container, (w, h) => {
    if (disposed) return;
    viewportW = w;
    viewportH = h;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    cssRenderer.setSize(w, h);
    composer?.setSize(w, h);
  });

  // WebGL context loss/restore protection
  const onContextLost = (ev: Event) => {
    ev.preventDefault();
    contextLost = true;
    opts.onContextUnavailable('Se perdió el contexto gráfico WebGL. Volviendo a vista 2D.');
  };
  const onContextRestored = () => {
    contextLost = false;
  };
  renderer.domElement.addEventListener('webglcontextlost', onContextLost);
  renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

  // Pointer drag look, touch pinch zoom & direct 3D seat picking
  const computePinchDist = (): number => {
    const pts = Array.from(activePointers.values());
    if (pts.length < 2) return 0;
    return Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
  };

  const applyViewZoomDelta = (delta: number) => {
    if (cameraMode === 'orbit') {
      targetOrbitRadius = Math.max(32, Math.min(215, targetOrbitRadius + delta * 0.14));
    } else if (delta < -12 && !screenZoomed) {
      screenZoomed = true;
    } else if (delta > 12 && screenZoomed) {
      screenZoomed = false;
    }
  };

  const onPointerDown = (ev: PointerEvent) => {
    if (ev.button !== 0 && ev.pointerType === 'mouse') return;
    activePointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (activePointers.size === 2) {
      lastPinchDist = computePinchDist();
      isDragging = false;
      return;
    }
    isDragging = true;
    lastPointerX = ev.clientX;
    lastPointerY = ev.clientY;
    dragDistance = 0;
    renderer.domElement.style.cursor = 'grabbing';
    try {
      renderer.domElement.setPointerCapture(ev.pointerId);
    } catch {
      // ignore if capture unsupported
    }
    spatialAudio.unlock();
  };

  const onPointerMove = (ev: PointerEvent) => {
    if (activePointers.has(ev.pointerId)) {
      activePointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    }
    if (activePointers.size === 2 && !xrActive) {
      const dist = computePinchDist();
      if (lastPinchDist > 0 && dist > 0) {
        const diff = lastPinchDist - dist;
        applyViewZoomDelta(diff * 0.85);
      }
      lastPinchDist = dist;
      return;
    }
    if (isDragging && !xrActive) {
      const dx = ev.clientX - lastPointerX;
      const dy = ev.clientY - lastPointerY;
      lastPointerX = ev.clientX;
      lastPointerY = ev.clientY;
      dragDistance += Math.abs(dx) + Math.abs(dy);
      if (cameraMode === 'orbit') {
        targetOrbitYaw -= dx * 0.0065;
        targetOrbitPitch = Math.max(0.08, Math.min(1.38, targetOrbitPitch + dy * 0.0052));
      } else {
        targetLookYaw -= dx * 0.0046;
        targetLookPitch -= dy * 0.004;
        const clamped = clampHeadLook(targetLookYaw, targetLookPitch);
        targetLookYaw = clamped.yaw;
        targetLookPitch = clamped.pitch;
      }
      return;
    }

    // Hover highlight on selectable seats (only when hovering with mouse in seat/pitch mode)
    if (cameraMode === 'orbit' || ev.pointerType !== 'mouse') return;
    const rect = renderer.domElement.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      pointerNdc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(stadium.seatPickMeshes, false);
      const hitSeatId = hits[0]?.object?.userData?.seatId as string | undefined;
      if (hitSeatId !== hoveredSeatId) {
        hoveredSeatId = hitSeatId ?? null;
        stadium.syncSeatColors(latestOccupiedMap, currentSeatId, hoveredSeatId);
        renderer.domElement.style.cursor = hoveredSeatId ? 'pointer' : 'grab';
      }
    }
  };

  const onPointerUp = (ev: PointerEvent) => {
    activePointers.delete(ev.pointerId);
    if (activePointers.size < 2) lastPinchDist = 0;
    try {
      renderer.domElement.releasePointerCapture(ev.pointerId);
    } catch {
      // ignore
    }
    if (!isDragging) return;
    isDragging = false;
    renderer.domElement.style.cursor = hoveredSeatId ? 'pointer' : 'grab';
    if (dragDistance < 8 && cameraMode !== 'orbit') {
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(stadium.seatPickMeshes, false);
      const hitSeatId = hits[0]?.object?.userData?.seatId as string | undefined;
      if (hitSeatId && !latestOccupiedMap.has(hitSeatId)) {
        opts.onPickSeat(hitSeatId);
      }
    }
  };

  const onWheel = (ev: WheelEvent) => {
    if (xrActive) return;
    ev.preventDefault();
    applyViewZoomDelta(ev.deltaY);
  };

  renderer.domElement.style.cursor = 'grab';
  renderer.domElement.addEventListener('pointerdown', onPointerDown);
  renderer.domElement.addEventListener('wheel', onWheel, { passive: false });
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerUp);

  // Mobile gyroscope look
  const onDeviceOrientation = (ev: DeviceOrientationEvent) => {
    if (!gyroEnabled || xrActive) return;
    if (typeof ev.alpha !== 'number' || typeof ev.beta !== 'number') return;
    if (gyroBaselineAlpha === null) gyroBaselineAlpha = ev.alpha;
    let deltaA = ev.alpha - gyroBaselineAlpha;
    if (deltaA > 180) deltaA -= 360;
    if (deltaA < -180) deltaA += 360;
    const clamped = clampHeadLook(
      THREE.MathUtils.degToRad(deltaA) * 0.75,
      THREE.MathUtils.degToRad(ev.beta - 72) * 0.65
    );
    targetLookYaw = clamped.yaw;
    targetLookPitch = clamped.pitch;
  };

  // Main render loop (shared between software-GL pacer and hardware rAF / WebXR)
  const pacer = createThreeFramePacer(renderer, isSoftwareGl);
  let lastFrameMs = performance.now();
  const startMs = lastFrameMs;

  const renderFrame = (nowMs: number) => {
    if (disposed || contextLost) return;
    const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastFrameMs) / 1000));
    lastFrameMs = nowMs;
    const elapsed = (nowMs - startMs) / 1000;
    const wallNow = Date.now();

    // Portrait-aware FOV so mobile vertical screens fit the entire pitch & giant screen
    const aspect = viewportW / Math.max(1, viewportH);
    const baseFov = aspect < 0.85 ? Math.min(82, 58 + (0.85 - aspect) * 44) : 56;
    const targetFov = cameraMode === 'screen' || screenZoomed ? (aspect < 0.85 ? 46 : 30) : baseFov;
    if (!xrActive && Math.abs(camera.fov - targetFov) > 0.05) {
      camera.fov = THREE.MathUtils.damp(camera.fov, targetFov, 7, dt);
      camera.updateProjectionMatrix();
    }

    if (!xrActive) {
      if (cameraMode === 'orbit') {
        orbitYaw = THREE.MathUtils.damp(orbitYaw, targetOrbitYaw, 8, dt);
        orbitPitch = THREE.MathUtils.damp(orbitPitch, targetOrbitPitch, 8, dt);
        orbitRadius = THREE.MathUtils.damp(orbitRadius, targetOrbitRadius, 8, dt);
        const horiz = Math.cos(orbitPitch) * orbitRadius;
        rigTargetPos.set(
          orbitFocusVec.x + Math.sin(orbitYaw) * horiz,
          orbitFocusVec.y + Math.sin(orbitPitch) * orbitRadius,
          orbitFocusVec.z + Math.cos(orbitYaw) * horiz
        );
        cameraRig.position.lerp(rigTargetPos, 1 - Math.exp(-8 * dt));
        cameraRig.updateMatrixWorld();
        camera.position.set(0, 0, 0);
        camera.lookAt(orbitFocusVec);
      } else {
        const seat = getStadiumSeatById(currentSeatId);
        if (cameraMode === 'pitch') {
          rigTargetPos.set(0, 14.5, 42);
          baseYaw = 0;
        } else if (cameraMode === 'screen') {
          rigTargetPos.set(0, 18.5, 6);
          baseYaw = 0;
        } else if (seat) {
          rigTargetPos.set(seat.eyePosition.x, seat.eyePosition.y, seat.eyePosition.z);
          baseYaw = seat.facingYaw;
        } else {
          rigTargetPos.set(0, 8.8, 46);
          baseYaw = 0;
        }
        cameraRig.position.lerp(rigTargetPos, 1 - Math.exp(-8 * dt));

        if (cameraMode === 'screen' || screenZoomed) {
          screenTargetVec.set(
            STADIUM_DIMENSIONS.screenCenter.x - cameraRig.position.x,
            STADIUM_DIMENSIONS.screenCenter.y - cameraRig.position.y,
            STADIUM_DIMENSIONS.screenCenter.z - cameraRig.position.z
          );
          const screenPitch = Math.atan2(
            screenTargetVec.y,
            Math.hypot(screenTargetVec.x, screenTargetVec.z)
          );
          targetLookPitch = THREE.MathUtils.damp(targetLookPitch, screenPitch, 4.5, dt);
          targetLookYaw = THREE.MathUtils.damp(targetLookYaw, 0, 4.5, dt);
        }

        lookYaw = THREE.MathUtils.damp(lookYaw, targetLookYaw, 10, dt);
        lookPitch = THREE.MathUtils.damp(lookPitch, targetLookPitch, 10, dt);
        const breathing = cameraMode === 'seat' ? Math.sin(elapsed * 1.15) * 0.01 : 0;
        camera.position.set(0, breathing, 0);
        camera.rotation.set(lookPitch, baseYaw + lookYaw, 0);
      }

      // Throttled broadcast of own head direction (~6 Hz, only when actually moving)
      if (
        cameraMode === 'seat' &&
        wallNow - lastLookEmitMs > 165 &&
        (Math.abs(lookYaw - lastEmittedYaw) > 0.015 ||
          Math.abs(lookPitch - lastEmittedPitch) > 0.015)
      ) {
        lastLookEmitMs = wallNow;
        lastEmittedYaw = lookYaw;
        lastEmittedPitch = lookPitch;
        opts.onHeadLookChange(lookYaw, lookPitch);
      }
    }

    const crowdSurgeActive = wallNow < crowdSurgeUntilMs;
    const goalFlash01 =
      wallNow < goalFlashUntilMs
        ? Math.max(0, Math.min(1, (goalFlashUntilMs - wallNow) / 2800))
        : 0;

    spatialAudio.setExcitement(crowdSurgeActive ? 0.92 : 0.18);
    stadium.update({
      elapsed,
      dt,
      crowdSurgeActive,
      waveStartedAtMs,
      goalFlash01,
      nowMs: wallNow,
    });
    stadium.syncAvatars(latestParticipants, latestHeadLooks, dt, wallNow);
    pyroBurst.update(dt);

    if (wallNow > reactionBannerUntilMs && reactionBannerText) {
      reactionBannerText = null;
      refreshStandbyCanvas();
    }

    // Render 3D scene
    if (composer && !xrActive) {
      composer.render();
    } else {
      renderer.render(scene, camera);
    }

    // Render aligned CSS3D iframe layer (disabled in active VR headset session)
    if (cssObject) {
      cssRenderer.domElement.style.display = xrActive ? 'none' : 'block';
      if (!xrActive) {
        cssRenderer.render(cssScene, camera);
      }
    } else {
      cssRenderer.domElement.style.display = 'none';
    }

    // Auto quality & DRS tracking
    fpsAccum += dt;
    fpsFrames += 1;
    if (fpsAccum >= 1.0) {
      fps = fpsFrames / fpsAccum;
      fpsAccum = 0;
      fpsFrames = 0;
      if (currentQuality === 'auto' && !isSoftwareGl && !xrActive) {
        if (fps < 26 && effectiveQuality !== 'low') {
          applyEffectiveQuality(effectiveQuality === 'ultra' ? 'high' : effectiveQuality === 'high' ? 'medium' : 'low');
        } else if (fps > 54 && effectiveQuality === 'medium') {
          applyEffectiveQuality('high');
        }
      }
      if (wallNow - lastDiagEmitMs > 1500) {
        lastDiagEmitMs = wallNow;
        emitDiagnostics();
      }
    }
    if (currentQuality === 'auto' || effectiveQuality === 'high' || effectiveQuality === 'ultra') {
      drs.sample(dt);
    }
  };

  const scheduleNext = () => {
    if (disposed || xrActive) return;
    pacer.schedule(() => {
      renderFrame(performance.now());
      scheduleNext();
    });
  };
  scheduleNext();

  return {
    setLighting: (mode) => {
      applyLightingMode(mode);
      rebuildPostPipeline();
    },
    setQuality: (tier) => {
      currentQuality = tier;
      const target =
        tier === 'auto' ? (isSoftwareGl ? 'low' : 'high') : tier;
      applyEffectiveQuality(target);
    },
    setSeat: (seatId) => {
      if (currentSeatId === seatId) return;
      currentSeatId = seatId;
      updateCameraPlacement();
      stadium.syncSeatColors(latestOccupiedMap, currentSeatId, hoveredSeatId);
    },
    setScreenZoom: (zoomed) => {
      screenZoomed = zoomed;
      if (zoomed && cameraMode === 'orbit') {
        cameraMode = 'seat';
      }
    },
    setCameraMode: (mode) => {
      cameraMode = mode;
      if (mode === 'screen') {
        screenZoomed = true;
      } else {
        screenZoomed = false;
      }
      if (mode === 'pitch') {
        targetLookYaw = 0;
        targetLookPitch = -0.06;
      } else if (mode === 'seat') {
        targetLookYaw = 0;
        targetLookPitch = 0.04;
      } else if (mode === 'orbit') {
        targetOrbitYaw = 0.58;
        targetOrbitPitch = 0.52;
        targetOrbitRadius = 148;
      }
    },
    nudgeLook: (deltaYaw, deltaPitch) => {
      if (cameraMode === 'orbit') {
        targetOrbitYaw += deltaYaw;
        targetOrbitPitch = Math.max(0.08, Math.min(1.38, targetOrbitPitch + deltaPitch));
      } else {
        const clamped = clampHeadLook(targetLookYaw + deltaYaw, targetLookPitch + deltaPitch);
        targetLookYaw = clamped.yaw;
        targetLookPitch = clamped.pitch;
      }
    },
    zoomBy: (delta) => {
      applyViewZoomDelta(delta);
    },
    resetView: () => {
      screenZoomed = false;
      if (cameraMode === 'orbit') {
        targetOrbitYaw = 0.58;
        targetOrbitPitch = 0.52;
        targetOrbitRadius = 148;
      } else {
        targetLookYaw = 0;
        targetLookPitch = cameraMode === 'pitch' ? -0.06 : 0.04;
      }
    },
    setGyroEnabled: async (enabled) => {
      if (!enabled) {
        gyroEnabled = false;
        gyroBaselineAlpha = null;
        window.removeEventListener('deviceorientation', onDeviceOrientation);
        return false;
      }
      if (typeof DeviceOrientationEvent === 'undefined') return false;
      const maybeReq = (
        DeviceOrientationEvent as unknown as {
          requestPermission?: () => Promise<'granted' | 'denied'>;
        }
      ).requestPermission;
      if (typeof maybeReq === 'function') {
        try {
          const perm = await maybeReq();
          if (perm !== 'granted') return false;
        } catch {
          return false;
        }
      }
      gyroEnabled = true;
      gyroBaselineAlpha = null;
      window.addEventListener('deviceorientation', onDeviceOrientation);
      return true;
    },
    setAmbientVolume: (vol01) => {
      spatialAudio.unlock();
      spatialAudio.setAmbientVolume(vol01);
    },
    setAmbientMuted: (muted) => {
      spatialAudio.unlock();
      spatialAudio.setMuted(muted);
    },
    setMatchVolume: (vol01) => {
      matchVolume = Math.max(0, Math.min(1, vol01));
      if (videoEl) videoEl.volume = matchVolume;
    },
    setMatchMuted: (muted) => {
      matchMuted = muted;
      if (videoEl) videoEl.muted = matchMuted;
    },
    syncVideoState: (vs, serverClockOffsetMs) => {
      latestVideoState = vs;
      if (!vs || vs.mode === 'idle' || !vs.url) {
        if (activeVideoMode !== 'idle' || cssObject) {
          cleanupVideoSources();
          screenMat.map = standbyBoard.texture;
          screenMat.needsUpdate = true;
          screenStatus = { mode: 'standby', vrCompatible: true, notice: null };
          emitDiagnostics();
        }
        refreshStandbyCanvas();
        return;
      }

      if (vs.mode === 'youtube' || vs.mode === 'embed' || vs.mode === 'cloud') {
        const embedUrl =
          vs.mode === 'youtube' ? extractYoutubeEmbedUrl(vs.url) || vs.url : vs.url;
        if (activeVideoUrl !== embedUrl || !cssObject) {
          activeVideoUrl = embedUrl;
          activeVideoMode = vs.mode;
          attachCss3dIframe(
            embedUrl,
            'Emisión embebida (iframe): visible en pantalla 3D. En gafas VR solo funcionan streams HLS/MP4 con CORS.'
          );
        }
        return;
      }

      // Direct MP4 / HLS stream -> WebGL VideoTexture
      if (vs.url !== activeVideoUrl || vs.mode !== activeVideoMode || !videoEl) {
        attachVideoTextureStream(vs, serverClockOffsetMs);
        return;
      }

      // Sync play/pause & keep drift <= 1s for non-live streams
      if (vs.isPlaying && videoEl.paused) {
        void videoEl.play().catch(() => {});
      } else if (!vs.isPlaying && !videoEl.paused) {
        videoEl.pause();
      }
      if (!vs.isLive && Number.isFinite(vs.currentTime) && Number.isFinite(videoEl.currentTime)) {
        const elapsed = vs.isPlaying
          ? Math.max(0, (Date.now() + serverClockOffsetMs - vs.lastUpdated) / 1000)
          : 0;
        const target = Math.max(0, vs.currentTime + elapsed);
        if (Math.abs(videoEl.currentTime - target) > 0.95) {
          try {
            videoEl.currentTime = target;
          } catch {
            // ignore seek before readyState
          }
        }
      }
    },
    syncRoomState: (params) => {
      latestRoomName = params.roomName;
      latestParticipants = params.participants;
      latestOccupiedMap = params.occupiedSeatToUser;
      latestHeadLooks = params.headLooks;
      crowdSurgeUntilMs = Math.max(crowdSurgeUntilMs, params.crowdSurgeUntilMs);
      waveStartedAtMs = Math.max(waveStartedAtMs, params.waveStartedAtMs);
      stadium.syncSeatColors(latestOccupiedMap, currentSeatId, hoveredSeatId);
      if (screenStatus.mode !== 'video_texture') {
        refreshStandbyCanvas();
      }
    },
    triggerReaction: (userId, kind, nowMs = Date.now()) => {
      spatialAudio.triggerReaction(kind, kind === 'goal' ? 0 : (Math.random() - 0.5) * 0.4);
      stadium.triggerAvatarReaction(userId, kind, nowMs);
      if (kind === 'goal') {
        crowdSurgeUntilMs = Math.max(crowdSurgeUntilMs, nowMs + 7500);
        waveStartedAtMs = nowMs;
        goalFlashUntilMs = nowMs + 2800;
        reactionBannerText = '¡GOOOOL!';
        reactionBannerUntilMs = nowMs + 2400;
        pyroBurst.emit(-18, 2.5, -35, 0x22c55e, 34, 8.5);
        pyroBurst.emit(0, 3.0, -35, 0xfacc15, 38, 9.5);
        pyroBurst.emit(18, 2.5, -35, 0x38bdf8, 34, 8.5);
        if (screenStatus.mode !== 'video_texture') {
          refreshStandbyCanvas();
        }
      } else if (kind === 'applause') {
        crowdSurgeUntilMs = Math.max(crowdSurgeUntilMs, nowMs + 3400);
      }
    },
    unlockAudio: () => {
      spatialAudio.unlock();
    },
    toggleVrSession: async () => {
      if (xrActive && xrSession) {
        await xrSession.end().catch(() => {});
        return { ok: true };
      }
      if (!navigator.xr || !xrSupported) {
        return {
          ok: false,
          message: 'Tu navegador o dispositivo no detecta gafas WebXR compatibles.',
        };
      }
      try {
        renderer.xr.enabled = true;
        const session = await navigator.xr.requestSession('immersive-vr', {
          optionalFeatures: ['local-floor', 'bounded-floor', 'hand-tracking'],
        });
        xrSession = session;
        xrActive = true;
        pacer.cancel();
        composer?.dispose();
        composer = null;
        await renderer.xr.setSession(session);
        updateCameraPlacement();
        session.addEventListener('end', () => {
          xrActive = false;
          xrSession = null;
          renderer.xr.enabled = false;
          updateCameraPlacement();
          rebuildPostPipeline();
          emitDiagnostics();
          scheduleNext();
        });
        renderer.setAnimationLoop((time) => {
          renderFrame(time);
        });
        emitDiagnostics();
        return {
          ok: true,
          message: !screenStatus.vrCompatible
            ? 'Aviso VR: este stream usa iframe/DRM y no puede proyectarse dentro del visor.'
            : undefined,
        };
      } catch {
        xrActive = false;
        xrSession = null;
        renderer.xr.enabled = false;
        return {
          ok: false,
          message: 'No se pudo iniciar la sesión WebXR en este dispositivo.',
        };
      }
    },
    dispose: () => {
      disposed = true;
      pacer.cancel();
      renderer.setAnimationLoop(null);
      if (xrSession) {
        void xrSession.end().catch(() => {});
        xrSession = null;
      }
      unobserveResize();
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      window.removeEventListener('deviceorientation', onDeviceOrientation);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('wheel', onWheel);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      cleanupVideoSources();
      spatialAudio.dispose();
      pyroBurst.dispose();
      standbyBoard.dispose();
      for (const tex of skyCache.values()) {
        tex.dispose();
      }
      skyCache.clear();
      stadium.dispose();
      composer?.dispose();
      hdriHandle.dispose();
      envHandle.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode) {
        renderer.domElement.parentNode.removeChild(renderer.domElement);
      }
      if (cssRenderer.domElement.parentNode) {
        cssRenderer.domElement.parentNode.removeChild(cssRenderer.domElement);
      }
    },
  };
}
