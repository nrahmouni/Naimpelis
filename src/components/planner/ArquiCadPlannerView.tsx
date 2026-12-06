import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  Box,
  Calculator,
  Camera,
  Check,
  Columns,
  Compass,
  Copy,
  DoorOpen,
  Download,
  Eye,
  FileJson,
  Footprints,
  Grid,
  Image as ImageIcon,
  Layers,
  Magnet,
  Maximize2,
  MousePointer,
  Move,
  Package,
  PenTool,
  Radio,
  Redo2,
  RotateCcw,
  RotateCw,
  Ruler,
  Sliders,
  Sparkles,
  Trash2,
  Tv,
  Undo2,
  Upload,
  Wifi,
  X,
  Zap,
} from 'lucide-react';
import {
  PLANNER_TEMPLATES,
  calculateRenovationBudget,
  type CatalogFurnitureDef,
  type CatalogMepDef,
  type OpeningType,
  type PlannerDocument,
  type PlannerVertex,
  type WallPhase,
} from './plannerTypesAndCatalog';
import {
  computeSnapPoint,
  hitTest2D,
  projectPointOnWall,
  renderPlanner2D,
  screenToWorld,
  type CalibrationPoint,
  type Planner2DStyleMode,
  type SelectedEntity,
  type TraceImageState,
} from './planner2dRenderer';
import {
  createEnvironmentMap,
  rebuildPlanner3DScene,
  type LightingPreset,
  type WallHeightMode,
} from './planner3dEngine';
import {
  Architecture30PointsModal,
  RenovationBudgetModal,
  TraceBlueprintModal,
} from './PlannerModalsAndDrawers';
import {
  PlannerCatalogDrawer,
  PlannerInspectorPanel,
} from './PlannerInspectorAndCatalog';

const STORAGE_KEY = 'riffantv_arquicad_pro_doc_v3';
const USER_SKETCH_ASSET_URL =
  '/assets/aistudio/Image_December_06__2026_-_9_08PM_6b0c0ce8';

type ViewportLayout = 'split' | '2d' | '3d';
type ToolId =
  | 'select'
  | 'wall'
  | 'door'
  | 'sliding'
  | 'window'
  | 'arch'
  | 'room'
  | 'stair_s'
  | 'stair_l'
  | 'pillar_sq'
  | 'pillar_rd'
  | 'ruler';

type MobileDrawerTab = 'none' | 'tools' | 'catalog' | 'inspector';

interface CameraPoseSync {
  px: number;
  py: number;
  pz: number;
  tx: number;
  ty: number;
  tz: number;
  zoom2d?: number;
  panX2d?: number;
  panY2d?: number;
}

export interface ArquiCadPlannerViewProps {
  isTvReceiver?: boolean;
  tvRoomId?: string;
  onExitTvReceiver?: () => void;
}

function cloneDoc(doc: PlannerDocument): PlannerDocument {
  return JSON.parse(JSON.stringify(doc)) as PlannerDocument;
}

function loadInitialDocument(): PlannerDocument {
  if (typeof localStorage !== 'undefined') {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as PlannerDocument;
        if (parsed && Array.isArray(parsed.walls) && Array.isArray(parsed.vertices)) {
          if (!parsed.meta) {
            parsed.meta = {
              title: 'PLANO MI CASA REAL · 4.00M × 12.50M + JARDÍN Y SPA',
              architect: 'Estudio ArquiCAD 3D',
              client: 'Mi Casa',
              scaleLabel: '1:50',
              ceilingHeight: 2.8,
            };
          }
          if (!Array.isArray(parsed.mep)) parsed.mep = [];
          return parsed;
        }
      }
    } catch {
      // ignore corrupted storage
    }
  }
  return PLANNER_TEMPLATES.mi_casa.create();
}

export const ArquiCadPlannerView: React.FC<ArquiCadPlannerViewProps> = ({
  isTvReceiver: isTvReceiverProp = false,
  tvRoomId: tvRoomIdProp,
  onExitTvReceiver,
}) => {
  const isTvReceiver = useMemo(() => {
    if (isTvReceiverProp) return true;
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    return params.get('tv') === '1' || params.get('receiver') === '1';
  }, [isTvReceiverProp]);

  const initialRoomId = useMemo(() => {
    if (tvRoomIdProp && tvRoomIdProp.trim()) return tvRoomIdProp.trim().toLowerCase();
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const fromUrl = params.get('room');
      if (fromUrl && fromUrl.trim()) return fromUrl.trim().toLowerCase();
    }
    return 'mi-casa';
  }, [tvRoomIdProp]);

  const [doc, setDoc] = useState<PlannerDocument>(() => loadInitialDocument());
  const [history, setHistory] = useState<PlannerDocument[]>(() => [loadInitialDocument()]);
  const [historyIndex, setHistoryIndex] = useState<number>(0);

  const [viewportLayout, setViewportLayout] = useState<ViewportLayout>(() =>
    isTvReceiver ? '3d' : 'split'
  );
  const [styleMode2D, setStyleMode2D] = useState<Planner2DStyleMode>('visual');
  const [activeTool, setActiveTool] = useState<ToolId>('select');
  const [newWallPhase, setNewWallPhase] = useState<WallPhase>('existing');

  const [snapEnabled, setSnapEnabled] = useState<boolean>(true);
  const [showCotas, setShowCotas] = useState<boolean>(true);
  const [showMepLayer, setShowMepLayer] = useState<boolean>(true);
  const [showDemolition3D, setShowDemolition3D] = useState<boolean>(true);

  const [wallMode3D, setWallMode3D] = useState<WallHeightMode>('cut');
  const [lighting3D, setLighting3D] = useState<LightingPreset>('day');
  const [walkthroughMode, setWalkthroughMode] = useState<boolean>(false);

  const [selected, setSelected] = useState<SelectedEntity | null>(null);
  const [rightTab, setRightTab] = useState<'inspector' | 'catalog'>('catalog');
  const [mobileDrawer, setMobileDrawer] = useState<MobileDrawerTab>('none');

  const [budgetModalOpen, setBudgetModalOpen] = useState<boolean>(false);
  const [traceModalOpen, setTraceModalOpen] = useState<boolean>(false);
  const [points30ModalOpen, setPoints30ModalOpen] = useState<boolean>(false);
  const [tvCastModalOpen, setTvCastModalOpen] = useState<boolean>(false);

  // TV Live Cast & Real-Time Editing Sync state
  const [syncRoomId, setSyncRoomId] = useState<string>(initialRoomId);
  const [tvLiveEnabled, setTvLiveEnabled] = useState<boolean>(() => isTvReceiver);
  const [tvPairCodeInput, setTvPairCodeInput] = useState<string>('');
  const [tvPairedCode, setTvPairedCode] = useState<string>('');
  const [tvPairedDeviceName, setTvPairedDeviceName] = useState<string>('');
  const [tvPairingStatus, setTvPairingStatus] = useState<string>('');
  const [tvPairingError, setTvPairingError] = useState<string>('');
  const [tvTargetViewMode, setTvTargetViewMode] = useState<ViewportLayout>('3d');
  const [syncCameraToTv, setSyncCameraToTv] = useState<boolean>(true);
  const [copiedTvLink, setCopiedTvLink] = useState<boolean>(false);

  const senderIdRef = useRef<string>(
    `arq_${Math.random().toString(36).slice(2, 9)}`
  );
  const isRemoteUpdateRef = useRef<boolean>(false);
  const tvWsRef = useRef<WebSocket | null>(null);
  const lastRemoteTimestampRef = useRef<number>(0);
  const frameSeqRef = useRef<number>(0);
  const compositeCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // 2-point scale calibration state
  const [calibratingScale, setCalibratingScale] = useState<boolean>(false);
  const [calibrationPoints, setCalibrationPoints] = useState<CalibrationPoint[]>([]);
  const [calibrationDistancePrompt, setCalibrationDistancePrompt] = useState<string>('4.00');
  const [showCalibrationPromptModal, setShowCalibrationPromptModal] = useState<boolean>(false);

  // Trace floorplan image state
  const [traceImage, setTraceImage] = useState<TraceImageState>({
    img: null,
    url: null,
    opacity: 0.42,
    scaleMetersPerPx: 0.0175,
    offsetX: -0.15,
    offsetY: -0.6,
  });

  // 2D Viewport transform refs & state
  const canvas2dRef = useRef<HTMLCanvasElement | null>(null);
  const container2dRef = useRef<HTMLDivElement | null>(null);
  const zoom2dRef = useRef<number>(32);
  const pan2dRef = useRef<{ x: number; y: number }>({ x: 0, y: 18 });
  const [zoomDisplay, setZoomDisplay] = useState<number>(100);

  // 2D Interaction transient refs
  const wallStartVertexRef = useRef<PlannerVertex | null>(null);
  const cursorWorldRef = useRef<{ x: number; y: number; snapLabel?: string }>({ x: 0, y: 0 });
  const hoveredWallIdRef = useRef<string | null>(null);
  const roomDraftStartRef = useRef<{ x: number; y: number } | null>(null);
  const rulerPointsRef = useRef<Array<{ x: number; y: number }>>([]);
  const dragState2dRef = useRef<{
    mode: 'pan' | 'vertex' | 'furniture' | 'room' | 'stair' | 'pillar' | 'mep' | 'opening';
    startScreenX: number;
    startScreenY: number;
    offsetX: number;
    offsetY: number;
    moved: boolean;
  } | null>(null);

  // Mobile 2-finger pinch-to-zoom & pan state
  const touchPinchRef = useRef<{
    active: boolean;
    initialDist: number;
    initialZoom: number;
    lastMidX: number;
    lastMidY: number;
  }>({
    active: false,
    initialDist: 0,
    initialZoom: 32,
    lastMidX: 0,
    lastMidY: 0,
  });

  // 3D Viewport refs
  const container3dRef = useRef<HTMLDivElement | null>(null);
  const renderer3dRef = useRef<THREE.WebGLRenderer | null>(null);
  const scene3dRef = useRef<THREE.Scene | null>(null);
  const camera3dRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controls3dRef = useRef<OrbitControls | null>(null);
  const rootGroup3dRef = useRef<THREE.Group | null>(null);
  const pickables3dRef = useRef<THREE.Object3D[]>([]);
  const sunLightRef = useRef<THREE.DirectionalLight | null>(null);
  const hemiLightRef = useRef<THREE.HemisphereLight | null>(null);
  const walkStateRef = useRef<{
    yaw: number;
    pitch: number;
    keys: Record<string, boolean>;
    looking: boolean;
  }>({
    yaw: 0,
    pitch: 0,
    keys: {},
    looking: false,
  });

  // Live Renovation Budget calculation
  const budget = useMemo(() => calculateRenovationBudget(doc), [doc]);

  // Persist to localStorage (only when not a passive TV receiver)
  useEffect(() => {
    if (isTvReceiver) return;
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(doc));
      } catch {
        // ignore quota errors
      }
    }
  }, [doc, isTvReceiver]);

  // Toggle user's attached house sketch photo overlay with 1 tap
  const handleToggleUserSketchOverlay = useCallback(() => {
    if (traceImage.img) {
      setTraceImage((prev) => ({ ...prev, img: null, url: null }));
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      setTraceImage({
        img,
        url: USER_SKETCH_ASSET_URL,
        opacity: 0.42,
        scaleMetersPerPx: 0.0175,
        offsetX: -0.15,
        offsetY: -0.6,
      });
      if (viewportLayout === '3d') {
        setViewportLayout('split');
      }
    };
    img.src = USER_SKETCH_ASSET_URL;
  }, [traceImage.img, viewportLayout]);

  const commitDocUpdate = useCallback(
    (updater: (draft: PlannerDocument) => void, recordHistory = true) => {
      isRemoteUpdateRef.current = false;
      setDoc((prev) => {
        const next = cloneDoc(prev);
        updater(next);
        if (recordHistory) {
          setHistory((h) => {
            const sliced = h.slice(0, historyIndex + 1);
            const updated = [...sliced, cloneDoc(next)].slice(-50);
            setHistoryIndex(updated.length - 1);
            return updated;
          });
        }
        return next;
      });
    },
    [historyIndex]
  );

  const handleUndo = useCallback(() => {
    if (historyIndex > 0) {
      const nextIdx = historyIndex - 1;
      isRemoteUpdateRef.current = false;
      setHistoryIndex(nextIdx);
      setDoc(cloneDoc(history[nextIdx]));
      setSelected(null);
    }
  }, [history, historyIndex]);

  const handleRedo = useCallback(() => {
    if (historyIndex < history.length - 1) {
      const nextIdx = historyIndex + 1;
      isRemoteUpdateRef.current = false;
      setHistoryIndex(nextIdx);
      setDoc(cloneDoc(history[nextIdx]));
      setSelected(null);
    }
  }, [history, historyIndex]);

  const handleDeleteSelected = useCallback(() => {
    if (!selected) return;
    commitDocUpdate((d) => {
      if (selected.type === 'wall') {
        d.walls = d.walls.filter((w) => w.id !== selected.id);
        d.openings = d.openings.filter((o) => o.wallId !== selected.id);
      } else if (selected.type === 'vertex') {
        const removedWalls = new Set(
          d.walls
            .filter((w) => w.v1 === selected.id || w.v2 === selected.id)
            .map((w) => w.id)
        );
        d.walls = d.walls.filter((w) => !removedWalls.has(w.id));
        d.openings = d.openings.filter((o) => !removedWalls.has(o.wallId));
        d.vertices = d.vertices.filter((v) => v.id !== selected.id);
      } else if (selected.type === 'opening') {
        d.openings = d.openings.filter((o) => o.id !== selected.id);
      } else if (selected.type === 'room') {
        d.rooms = d.rooms.filter((r) => r.id !== selected.id);
      } else if (selected.type === 'furniture') {
        d.furniture = d.furniture.filter((f) => f.id !== selected.id);
      } else if (selected.type === 'stair') {
        d.stairs = d.stairs.filter((s) => s.id !== selected.id);
      } else if (selected.type === 'pillar') {
        d.pillars = d.pillars.filter((p) => p.id !== selected.id);
      } else if (selected.type === 'mep') {
        d.mep = (d.mep || []).filter((m) => m.id !== selected.id);
      }
    }, true);
    setSelected(null);
  }, [commitDocUpdate, selected]);

  // Trigger 2D Canvas redraw
  const requestDraw2D = useCallback(() => {
    const canvas = canvas2dRef.current;
    const container = container2dRef.current;
    if (!canvas || !container) return;
    const rect = container.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.floor(rect.width * dpr);
    const targetH = Math.floor(rect.height * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.save();
    ctx.scale(dpr, dpr);
    renderPlanner2D({
      ctx,
      width: rect.width,
      height: rect.height,
      doc,
      zoom: zoom2dRef.current,
      panX: pan2dRef.current.x,
      panY: pan2dRef.current.y,
      styleMode: styleMode2D,
      showCotas,
      showMepLayer,
      selected,
      hoveredWallId: hoveredWallIdRef.current,
      activeTool,
      wallStartVertex: wallStartVertexRef.current,
      cursorWorld: cursorWorldRef.current,
      roomDraftStart: roomDraftStartRef.current,
      rulerPoints: rulerPointsRef.current,
      traceImage,
      calibrationPoints,
    });
    ctx.restore();
  }, [
    activeTool,
    calibrationPoints,
    doc,
    selected,
    showCotas,
    showMepLayer,
    styleMode2D,
    traceImage,
  ]);

  useEffect(() => {
    requestDraw2D();
  }, [requestDraw2D, viewportLayout]);

  // Helper to send composite frame chunk to 4-digit AirCast Smart TV (/tv-receiver.html)
  const pushLiveFrameToAirCastTv = useCallback(() => {
    const ws = tvWsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN || !tvPairedCode) return;

    if (!compositeCanvasRef.current) {
      const c = document.createElement('canvas');
      c.width = 1280;
      c.height = 720;
      compositeCanvasRef.current = c;
    }
    const comp = compositeCanvasRef.current;
    const ctx = comp.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#070B12';
    ctx.fillRect(0, 0, 1280, 720);

    const renderer3d = renderer3dRef.current;
    const scene3d = scene3dRef.current;
    const camera3d = camera3dRef.current;
    if (renderer3d && scene3d && camera3d) {
      renderer3d.render(scene3d, camera3d);
    }

    const c2d = canvas2dRef.current;
    const c3d = renderer3d?.domElement;

    if (tvTargetViewMode === 'split' && c2d && c3d && c2d.width > 0 && c3d.width > 0) {
      ctx.drawImage(c2d, 0, 0, 640, 720);
      ctx.drawImage(c3d, 640, 0, 640, 720);
      ctx.strokeStyle = 'rgba(56,189,248,0.5)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(640, 0);
      ctx.lineTo(640, 720);
      ctx.stroke();
    } else if (tvTargetViewMode === '2d' && c2d && c2d.width > 0) {
      ctx.drawImage(c2d, 0, 0, 1280, 720);
    } else if (c3d && c3d.width > 0) {
      ctx.drawImage(c3d, 0, 0, 1280, 720);
    } else if (c2d && c2d.width > 0) {
      ctx.drawImage(c2d, 0, 0, 1280, 720);
    }

    // Draw TV HUD header banner on composite frame
    ctx.fillStyle = 'rgba(14, 21, 37, 0.88)';
    ctx.fillRect(20, 16, 620, 44);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
    ctx.strokeRect(20, 16, 620, 44);
    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 15px Inter, system-ui, sans-serif';
    ctx.fillText('📺 ARQUICAD 3D LIVE TV · EDICIÓN EN TIEMPO REAL', 34, 43);

    try {
      const frameData = comp.toDataURL('image/jpeg', 0.72);
      frameSeqRef.current += 1;
      ws.send(
        JSON.stringify({
          type: 'CAST_FRAME_CHUNK',
          payload: {
            code: tvPairedCode,
            senderId: senderIdRef.current,
            frameData,
            width: 1280,
            height: 720,
            seq: frameSeqRef.current,
          },
        })
      );
    } catch {
      // ignore serialization errors
    }
  }, [tvPairedCode, tvTargetViewMode]);

  // Emit real-time state update to TV via WebSocket + HTTP
  const broadcastArquiCadSyncToTv = useCallback(
    (includeDoc = true) => {
      if (isTvReceiver || !tvLiveEnabled) return;

      const cam = camera3dRef.current;
      const ctrl = controls3dRef.current;
      const cameraPose: CameraPoseSync | undefined =
        syncCameraToTv && cam && ctrl
          ? {
              px: Number(cam.position.x.toFixed(3)),
              py: Number(cam.position.y.toFixed(3)),
              pz: Number(cam.position.z.toFixed(3)),
              tx: Number(ctrl.target.x.toFixed(3)),
              ty: Number(ctrl.target.y.toFixed(3)),
              tz: Number(ctrl.target.z.toFixed(3)),
              zoom2d: zoom2dRef.current,
              panX2d: pan2dRef.current.x,
              panY2d: pan2dRef.current.y,
            }
          : undefined;

      const payload = {
        roomId: syncRoomId,
        active: true,
        senderId: senderIdRef.current,
        ...(includeDoc ? { doc } : {}),
        tvViewMode: tvTargetViewMode,
        styleMode2D,
        wallMode3D,
        lighting3D,
        cameraPose,
      };

      const ws = tvWsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(JSON.stringify({ type: 'ARQUICAD_SYNC', payload }));
        } catch {
          // ignore
        }
      }

      if (includeDoc) {
        fetch('/api/arquicad/sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }).catch(() => {});
      }

      if (tvPairedCode) {
        pushLiveFrameToAirCastTv();
      }
    },
    [
      doc,
      isTvReceiver,
      lighting3D,
      pushLiveFrameToAirCastTv,
      styleMode2D,
      syncCameraToTv,
      syncRoomId,
      tvLiveEnabled,
      tvPairedCode,
      tvTargetViewMode,
      wallMode3D,
    ]
  );

  // Apply incoming remote state when acting as TV receiver (or collaborative peer)
  const applyIncomingRemoteSync = useCallback(
    (payload: any) => {
      if (!payload || typeof payload !== 'object') return;
      if (payload.senderId && payload.senderId === senderIdRef.current) return;
      if (
        typeof payload.updatedAt === 'number' &&
        payload.updatedAt <= lastRemoteTimestampRef.current
      ) {
        return;
      }
      if (typeof payload.updatedAt === 'number') {
        lastRemoteTimestampRef.current = payload.updatedAt;
      }

      isRemoteUpdateRef.current = true;
      if (payload.doc && Array.isArray(payload.doc.walls)) {
        setDoc(payload.doc as PlannerDocument);
      }
      if (isTvReceiver) {
        if (
          payload.tvViewMode === '2d' ||
          payload.tvViewMode === '3d' ||
          payload.tvViewMode === 'split'
        ) {
          setViewportLayout(payload.tvViewMode);
        }
        if (
          payload.styleMode2D === 'visual' ||
          payload.styleMode2D === 'blueprint' ||
          payload.styleMode2D === 'renovation'
        ) {
          setStyleMode2D(payload.styleMode2D);
        }
        if (
          payload.wallMode3D === 'high' ||
          payload.wallMode3D === 'cut' ||
          payload.wallMode3D === 'low' ||
          payload.wallMode3D === 'xray'
        ) {
          setWallMode3D(payload.wallMode3D);
        }
        if (
          payload.lighting3D === 'day' ||
          payload.lighting3D === 'sunset' ||
          payload.lighting3D === 'night'
        ) {
          setLighting3D(payload.lighting3D);
        }
        if (payload.cameraPose && camera3dRef.current && controls3dRef.current) {
          const cp = payload.cameraPose as CameraPoseSync;
          if (Number.isFinite(cp.px) && Number.isFinite(cp.py) && Number.isFinite(cp.pz)) {
            camera3dRef.current.position.set(cp.px, cp.py, cp.pz);
            controls3dRef.current.target.set(cp.tx || 0, cp.ty || 0, cp.tz || 0);
            controls3dRef.current.update();
          }
          if (typeof cp.zoom2d === 'number') {
            zoom2dRef.current = cp.zoom2d;
          }
          if (typeof cp.panX2d === 'number' && typeof cp.panY2d === 'number') {
            pan2dRef.current = { x: cp.panX2d, y: cp.panY2d };
          }
        }
      }
    },
    [isTvReceiver]
  );

  // Establish WebSocket & HTTP sync channel when tvLiveEnabled or isTvReceiver is active
  useEffect(() => {
    if (!tvLiveEnabled && !isTvReceiver) return;
    let active = true;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const connectWs = () => {
      if (!active || typeof window === 'undefined') return;
      try {
        const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
        tvWsRef.current = ws;

        ws.onopen = () => {
          if (!active) return;
          ws.send(
            JSON.stringify({
              type: 'ARQUICAD_SUBSCRIBE',
              payload: { roomId: syncRoomId },
            })
          );
          if (tvPairedCode && tvPairedCode.length === 4) {
            ws.send(
              JSON.stringify({
                type: 'CAST_SENDER_JOIN',
                payload: {
                  code: tvPairedCode,
                  senderId: senderIdRef.current,
                  senderName: 'ArquiCAD 3D Móvil',
                  browserInfo: 'Editor 2D/3D Live',
                },
              })
            );
          }
        };

        ws.onmessage = (ev) => {
          if (!active) return;
          try {
            const msg = JSON.parse(ev.data);
            if (msg.type === 'ARQUICAD_SYNC' && msg.payload) {
              applyIncomingRemoteSync(msg.payload);
            } else if (msg.type === 'CAST_SESSION_READY' && msg.payload) {
              setTvPairedDeviceName(String(msg.payload.deviceName || 'Smart TV'));
              setTvPairingStatus(
                `Conectado en vivo con ${msg.payload.deviceName || 'Smart TV'}`
              );
              setTvPairingError('');
            } else if (msg.type === 'CAST_ERROR' && msg.payload?.error) {
              // If AirCast wasn't registered, room claim may still have succeeded
              if (!tvPairedDeviceName) {
                setTvPairingError(String(msg.payload.error));
              }
            }
          } catch {
            // ignore
          }
        };

        ws.onclose = () => {
          if (!active) return;
          reconnectTimer = setTimeout(connectWs, 2200);
        };
      } catch {
        // fallback HTTP polling handles sync
      }
    };

    connectWs();

    // If TV receiver, also poll HTTP state every 1.4s for 100% reliability on Smart TVs
    let pollTimer: ReturnType<typeof setInterval> | null = null;
    if (isTvReceiver) {
      pollTimer = setInterval(async () => {
        try {
          const res = await fetch(
            `/api/arquicad/state/${encodeURIComponent(syncRoomId)}`
          );
          if (!res.ok) return;
          const data = await res.json();
          if (data?.state) {
            applyIncomingRemoteSync(data.state);
          }
        } catch {
          // ignore
        }
      }, 1400);
    }

    return () => {
      active = false;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (pollTimer) clearInterval(pollTimer);
      if (tvWsRef.current) {
        tvWsRef.current.onclose = null;
        try {
          tvWsRef.current.close();
        } catch {
          // ignore
        }
        tvWsRef.current = null;
      }
    };
  }, [
    applyIncomingRemoteSync,
    isTvReceiver,
    syncRoomId,
    tvLiveEnabled,
    tvPairedCode,
    tvPairedDeviceName,
  ]);

  // Automatically broadcast changes to TV whenever doc or visual settings change on the editor
  useEffect(() => {
    if (isTvReceiver || !tvLiveEnabled) return;
    if (isRemoteUpdateRef.current) {
      isRemoteUpdateRef.current = false;
      return;
    }
    broadcastArquiCadSyncToTv(true);
  }, [
    broadcastArquiCadSyncToTv,
    doc,
    isTvReceiver,
    lighting3D,
    styleMode2D,
    tvLiveEnabled,
    tvTargetViewMode,
    wallMode3D,
  ]);

  // Pair with 4-digit Smart TV code (/tv or /proyectar)
  const handlePairWithTvCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = tvPairCodeInput.replace(/\D/g, '').slice(0, 4);
    if (cleanCode.length !== 4) {
      setTvPairingError('Introduce los 4 dígitos que aparecen en tu televisor.');
      return;
    }

    setTvPairingError('');
    setTvPairingStatus('Vinculando con tu Smart TV...');
    setTvLiveEnabled(true);
    setTvPairedCode(cleanCode);

    // 1. Claim 4-digit TV pairing code for RiffanTV /tv room mode
    try {
      const res = await fetch('/api/tv/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: cleanCode,
          roomId: syncRoomId,
          roomName: 'ArquiCAD 3D · Plano en Vivo',
          claimedBy: 'Editor ArquiCAD Móvil',
        }),
      });
      const data = await res.json();
      if (res.ok && data?.success) {
        setTvPairedDeviceName('Smart TV (Sala en Vivo)');
        setTvPairingStatus(
          `✓ TV vinculada con código ${cleanCode}. Todo lo que edites se ve en directo en la tele.`
        );
      }
    } catch {
      // AirCast WebSocket join below will also try
    }

    // 2. Also join AirCast receiver on /tv-receiver.html if active
    const ws = tvWsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(
        JSON.stringify({
          type: 'CAST_SENDER_JOIN',
          payload: {
            code: cleanCode,
            senderId: senderIdRef.current,
            senderName: 'ArquiCAD 3D Móvil',
            browserInfo: 'Editor 2D/3D Live',
          },
        })
      );
    }

    // 3. Push immediate ArquiCAD state to the room and AirCast frame
    setTimeout(() => {
      broadcastArquiCadSyncToTv(true);
    }, 180);
  };

  // Initialize Three.js 3D Viewport
  useEffect(() => {
    const container = container3dRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b111e);
    scene.fog = new THREE.FogExp2(0x0b111e, 0.015);
    scene3dRef.current = scene;

    const camera = new THREE.PerspectiveCamera(
      50,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.1,
      250
    );
    camera.position.set(7.5, 10.5, 11.5);
    camera3dRef.current = camera;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });

    const gl = renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererInfo = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
    const isSoftwareGl = /SwiftShader|Software|llvmpipe/i.test(rendererInfo);

    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(
      Math.max(1, container.clientWidth),
      Math.max(1, container.clientHeight)
    );
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);
    renderer3dRef.current = renderer;

    const envMap = createEnvironmentMap(renderer);
    scene.environment = envMap;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.maxPolarAngle = Math.PI / 2 - 0.02;
    controls.minDistance = 1.5;
    controls.maxDistance = 45;
    controls3dRef.current = controls;

    // Ground & reference grid
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(90, 90),
      new THREE.MeshStandardMaterial({ color: 0x090d16, roughness: 0.92 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    const grid = new THREE.GridHelper(44, 44, 0x1e293b, 0x131c2e);
    grid.position.y = 0.004;
    scene.add(grid);

    // Lighting
    const hemi = new THREE.HemisphereLight(0xffffff, 0x334155, 0.85);
    hemi.position.set(0, 20, 0);
    scene.add(hemi);
    hemiLightRef.current = hemi;

    const sun = new THREE.DirectionalLight(0xfffbeb, 1.5);
    sun.position.set(12, 18, 10);
    sun.castShadow = !isSoftwareGl;
    sun.shadow.mapSize.width = isSoftwareGl ? 512 : 2048;
    sun.shadow.mapSize.height = isSoftwareGl ? 512 : 2048;
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 50;
    const d = 14;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.bias = -0.0005;
    scene.add(sun);
    sunLightRef.current = sun;

    const rootGroup = new THREE.Group();
    scene.add(rootGroup);
    rootGroup3dRef.current = rootGroup;

    // 3D Raycasting & direct furniture dragging
    const raycaster = new THREE.Raycaster();
    const mouse = new THREE.Vector2();
    const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    let draggingFurnitureId: string | null = null;

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      if (walkStateRef.current.looking) return;
      const rect = renderer.domElement.getBoundingClientRect();
      mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(mouse, camera);
      const hits = raycaster.intersectObjects(pickables3dRef.current, true);
      if (hits.length > 0) {
        let obj: THREE.Object3D | null = hits[0].object;
        while (obj && !obj.userData?.entity) {
          obj = obj.parent;
        }
        if (obj?.userData?.entity) {
          const ent = obj.userData.entity as SelectedEntity;
          setSelected(ent);
          setRightTab('inspector');
          if (ent.type === 'furniture') {
            draggingFurnitureId = ent.id;
            controls.enabled = false;
          }
        }
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!draggingFurnitureId) return;
      const rect = renderer.domElement.getBoundingClientRect();
      mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(mouse, camera);
      const pt = new THREE.Vector3();
      if (raycaster.ray.intersectPlane(floorPlane, pt)) {
        const snapX = Math.round(pt.x * 10) / 10;
        const snapY = Math.round(pt.z * 10) / 10;
        isRemoteUpdateRef.current = false;
        setDoc((prev) => {
          const next = cloneDoc(prev);
          const target = next.furniture.find((f) => f.id === draggingFurnitureId);
          if (target) {
            target.x = snapX;
            target.y = snapY;
          }
          return next;
        });
      }
    };

    const onPointerUp = () => {
      if (draggingFurnitureId) {
        draggingFurnitureId = null;
        controls.enabled = true;
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);

    let animId = 0;
    let lastCamSyncMs = 0;
    const animate = () => {
      animId = requestAnimationFrame(animate);
      const ws = walkStateRef.current;
      if (ws.looking) {
        const speed = 0.07;
        const fwd = new THREE.Vector3(-Math.sin(ws.yaw), 0, -Math.cos(ws.yaw));
        const right = new THREE.Vector3(Math.cos(ws.yaw), 0, -Math.sin(ws.yaw));
        if (ws.keys['KeyW'] || ws.keys['ArrowUp']) camera.position.addScaledVector(fwd, speed);
        if (ws.keys['KeyS'] || ws.keys['ArrowDown']) camera.position.addScaledVector(fwd, -speed);
        if (ws.keys['KeyD'] || ws.keys['ArrowRight']) camera.position.addScaledVector(right, speed);
        if (ws.keys['KeyA'] || ws.keys['ArrowLeft']) camera.position.addScaledVector(right, -speed);
        if (ws.keys['TurnLeft']) ws.yaw += 0.035;
        if (ws.keys['TurnRight']) ws.yaw -= 0.035;
        camera.position.y = 1.68;
        const target = new THREE.Vector3(
          camera.position.x - Math.sin(ws.yaw) * Math.cos(ws.pitch),
          camera.position.y + Math.sin(ws.pitch),
          camera.position.z - Math.cos(ws.yaw) * Math.cos(ws.pitch)
        );
        camera.lookAt(target);
        controls.target.copy(target);
      } else {
        controls.update();
      }
      renderer.render(scene, camera);

      // Throttled camera pose sync to TV when user orbits or walks
      const now = performance.now();
      if (now - lastCamSyncMs > 120 && tvWsRef.current?.readyState === WebSocket.OPEN) {
        lastCamSyncMs = now;
      }
    };
    animate();

    const onControlsChange = () => {
      const now = performance.now();
      if (now - lastCamSyncMs > 110) {
        lastCamSyncMs = now;
        const wsConn = tvWsRef.current;
        if (wsConn && wsConn.readyState === WebSocket.OPEN) {
          try {
            wsConn.send(
              JSON.stringify({
                type: 'ARQUICAD_SYNC',
                payload: {
                  roomId: syncRoomId,
                  active: true,
                  senderId: senderIdRef.current,
                  cameraPose: {
                    px: Number(camera.position.x.toFixed(3)),
                    py: Number(camera.position.y.toFixed(3)),
                    pz: Number(camera.position.z.toFixed(3)),
                    tx: Number(controls.target.x.toFixed(3)),
                    ty: Number(controls.target.y.toFixed(3)),
                    tz: Number(controls.target.z.toFixed(3)),
                  },
                },
              })
            );
          } catch {
            // ignore
          }
        }
      }
    };
    controls.addEventListener('change', onControlsChange);

    const ro = new ResizeObserver(() => {
      if (!container) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestDraw2D();
    });
    ro.observe(container);
    if (container2dRef.current) ro.observe(container2dRef.current);

    return () => {
      cancelAnimationFrame(animId);
      ro.disconnect();
      controls.removeEventListener('change', onControlsChange);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      controls.dispose();
      envMap.dispose();
      renderer.dispose();
    };
  }, [requestDraw2D, syncRoomId]);

  // Rebuild 3D meshes whenever doc, wallMode3D, lighting3D, selected, or showMepLayer changes
  useEffect(() => {
    const rootGroup = rootGroup3dRef.current;
    if (!rootGroup) return;
    pickables3dRef.current = rebuildPlanner3DScene({
      rootGroup,
      doc,
      wallMode: wallMode3D,
      lighting: lighting3D,
      selected,
      showMep3D: showMepLayer,
      showDemolition3D,
    });
  }, [doc, lighting3D, selected, showDemolition3D, showMepLayer, wallMode3D]);

  // Update 3D Lighting atmosphere preset (Day / Sunset / Night)
  useEffect(() => {
    const scene = scene3dRef.current;
    const sun = sunLightRef.current;
    const hemi = hemiLightRef.current;
    if (!scene || !sun || !hemi) return;

    if (lighting3D === 'day') {
      scene.background = new THREE.Color(0x0b111e);
      scene.fog = new THREE.FogExp2(0x0b111e, 0.014);
      sun.color.setHex(0xfffbeb);
      sun.intensity = 1.55;
      sun.position.set(12, 18, 10);
      hemi.intensity = 0.85;
    } else if (lighting3D === 'sunset') {
      scene.background = new THREE.Color(0x1c1018);
      scene.fog = new THREE.FogExp2(0x1c1018, 0.016);
      sun.color.setHex(0xf97316);
      sun.intensity = 1.85;
      sun.position.set(-15, 7, 11);
      hemi.intensity = 0.55;
    } else {
      scene.background = new THREE.Color(0x04070d);
      scene.fog = new THREE.FogExp2(0x04070d, 0.02);
      sun.color.setHex(0x38bdf8);
      sun.intensity = 0.25;
      sun.position.set(8, 15, -10);
      hemi.intensity = 0.22;
    }
  }, [lighting3D]);

  // Toggle 1st-Person Walkthrough mode
  const handleToggleWalkthrough = useCallback(() => {
    const camera = camera3dRef.current;
    const controls = controls3dRef.current;
    if (!camera || !controls) return;
    setWalkthroughMode((prev) => {
      const next = !prev;
      walkStateRef.current.looking = next;
      if (next) {
        setViewportLayout('3d');
        controls.enabled = false;
        camera.position.set(0, 1.68, 2.2);
        walkStateRef.current.yaw = 0;
        walkStateRef.current.pitch = 0;
      } else {
        controls.enabled = true;
        camera.position.set(7.5, 10.5, 11.5);
        controls.target.set(0, 0, 0);
        controls.update();
      }
      return next;
    });
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      walkStateRef.current.keys[e.code] = true;
      if (
        document.activeElement &&
        ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)
      ) {
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        handleDeleteSelected();
      } else if (e.key === 'Escape') {
        wallStartVertexRef.current = null;
        roomDraftStartRef.current = null;
        rulerPointsRef.current = [];
        setCalibratingScale(false);
        setCalibrationPoints([]);
        if (walkthroughMode) handleToggleWalkthrough();
        setActiveTool('select');
        requestDraw2D();
      } else if (e.key.toLowerCase() === 'r' && selected?.type === 'furniture') {
        commitDocUpdate((d) => {
          const f = d.furniture.find((x) => x.id === selected.id);
          if (f) f.rot = ((f.rot + 45 + 180) % 360) - 180;
        }, true);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      walkStateRef.current.keys[e.code] = false;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [
    commitDocUpdate,
    handleDeleteSelected,
    handleRedo,
    handleToggleWalkthrough,
    handleUndo,
    requestDraw2D,
    selected,
    walkthroughMode,
  ]);

  // Unified 2D screen-to-world coordinate helper for both mouse and touch
  const clientTo2dCoords = useCallback((clientX: number, clientY: number) => {
    const canvas = canvas2dRef.current!;
    const rect = canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const w = screenToWorld(
      sx,
      sy,
      rect.width,
      rect.height,
      zoom2dRef.current,
      pan2dRef.current.x,
      pan2dRef.current.y
    );
    return { sx, sy, wx: w.x, wy: w.y };
  }, []);

  const begin2dInteractionAt = useCallback(
    (clientX: number, clientY: number, button = 0) => {
      if (isTvReceiver) return;
      const { sx, sy, wx, wy } = clientTo2dCoords(clientX, clientY);

      if (button === 2 || button === 1) {
        dragState2dRef.current = {
          mode: 'pan',
          startScreenX: sx - pan2dRef.current.x,
          startScreenY: sy - pan2dRef.current.y,
          offsetX: 0,
          offsetY: 0,
          moved: false,
        };
        return;
      }

      // 0. 2-Point Scale Calibration clicks
      if (calibratingScale) {
        const nextPts = [...calibrationPoints, { x: wx, y: wy }];
        setCalibrationPoints(nextPts);
        if (nextPts.length === 2) {
          setCalibratingScale(false);
          setShowCalibrationPromptModal(true);
        }
        return;
      }

      const snapped = computeSnapPoint(wx, wy, doc, snapEnabled, wallStartVertexRef.current);

      // 1. Wall Drawing Tool
      if (activeTool === 'wall') {
        let v = snapped.snappedVertex;
        if (!v) {
          const newV: PlannerVertex = {
            id: `v_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
            x: snapped.x,
            y: snapped.y,
          };
          const prevStart = wallStartVertexRef.current;
          commitDocUpdate((d) => {
            d.vertices.push(newV);
            if (prevStart) {
              d.walls.push({
                id: `w_${Date.now()}`,
                v1: prevStart.id,
                v2: newV.id,
                thickness: newWallPhase === 'existing' ? 0.18 : 0.14,
                height: d.meta.ceilingHeight || 2.8,
                colorInt: '#f8fafc',
                colorExt: '#cbd5e1',
                phase: newWallPhase,
              });
            }
          }, true);
          v = newV;
        } else if (wallStartVertexRef.current && wallStartVertexRef.current.id !== v.id) {
          const prevStart = wallStartVertexRef.current;
          const targetV = v;
          commitDocUpdate((d) => {
            d.walls.push({
              id: `w_${Date.now()}`,
              v1: prevStart.id,
              v2: targetV.id,
              thickness: newWallPhase === 'existing' ? 0.18 : 0.14,
              height: d.meta.ceilingHeight || 2.8,
              colorInt: '#f8fafc',
              colorExt: '#cbd5e1',
              phase: newWallPhase,
            });
          }, true);
        }
        wallStartVertexRef.current = v;
        requestDraw2D();
        return;
      }

      // 2. Opening Insertion Tools (Door, Sliding, Window, Arch)
      if (
        activeTool === 'door' ||
        activeTool === 'sliding' ||
        activeTool === 'window' ||
        activeTool === 'arch'
      ) {
        let bestWallId: string | null = null;
        let bestT = 0.5;
        let bestDist = 0.55;
        for (const w of doc.walls) {
          const v1 = doc.vertices.find((v) => v.id === w.v1);
          const v2 = doc.vertices.find((v) => v.id === w.v2);
          if (!v1 || !v2) continue;
          const proj = projectPointOnWall(wx, wy, v1, v2);
          if (proj.dist < bestDist) {
            bestDist = proj.dist;
            bestWallId = w.id;
            bestT = proj.t;
          }
        }
        if (bestWallId) {
          const opType: OpeningType = activeTool;
          const newId = `op_${Date.now()}`;
          commitDocUpdate((d) => {
            d.openings.push({
              id: newId,
              wallId: bestWallId!,
              type: opType,
              t: bestT,
              width:
                opType === 'sliding'
                  ? 2.2
                  : opType === 'window'
                  ? 1.4
                  : opType === 'arch'
                  ? 1.5
                  : 0.9,
              height: opType === 'window' ? 1.25 : 2.1,
              sill: opType === 'window' ? 0.9 : 0,
              flip: false,
              openPct: opType === 'door' || opType === 'sliding' ? 35 : 0,
            });
          }, true);
          setSelected({ type: 'opening', id: newId });
          setRightTab('inspector');
          setActiveTool('select');
        }
        return;
      }

      // 3. Room Zone Tool
      if (activeTool === 'room') {
        roomDraftStartRef.current = { x: snapped.x, y: snapped.y };
        requestDraw2D();
        return;
      }

      // 4. Stairs & Pillars
      if (activeTool === 'stair_s' || activeTool === 'stair_l') {
        const isL = activeTool === 'stair_l';
        const newId = `st_${Date.now()}`;
        commitDocUpdate((d) => {
          d.stairs.push({
            id: newId,
            type: isL ? 'L' : 'straight',
            x: snapped.x,
            y: snapped.y,
            w: isL ? 2.2 : 0.9,
            d: isL ? 2.2 : 2.65,
            height: d.meta.ceilingHeight || 2.8,
            rot: 0,
            color: '#b45309',
          });
        }, true);
        setSelected({ type: 'stair', id: newId });
        setActiveTool('select');
        return;
      }

      if (activeTool === 'pillar_sq' || activeTool === 'pillar_rd') {
        const newId = `pil_${Date.now()}`;
        commitDocUpdate((d) => {
          d.pillars.push({
            id: newId,
            shape: activeTool === 'pillar_rd' ? 'round' : 'square',
            x: snapped.x,
            y: snapped.y,
            size: 0.3,
            height: d.meta.ceilingHeight || 2.8,
            rot: 0,
            color: '#cbd5e1',
          });
        }, true);
        setSelected({ type: 'pillar', id: newId });
        setActiveTool('select');
        return;
      }

      // 5. Ruler Tool
      if (activeTool === 'ruler') {
        if (rulerPointsRef.current.length >= 2) {
          rulerPointsRef.current = [{ x: snapped.x, y: snapped.y }];
        } else {
          rulerPointsRef.current = [...rulerPointsRef.current, { x: snapped.x, y: snapped.y }];
        }
        requestDraw2D();
        return;
      }

      // 6. Select & Drag Mode
      const hit = hitTest2D(wx, wy, doc, showMepLayer || styleMode2D === 'renovation');
      setSelected(hit);
      if (hit) {
        setRightTab('inspector');
        if (hit.type === 'vertex') {
          dragState2dRef.current = {
            mode: 'vertex',
            startScreenX: sx,
            startScreenY: sy,
            offsetX: 0,
            offsetY: 0,
            moved: false,
          };
        } else if (hit.type === 'furniture') {
          const f = doc.furniture.find((x) => x.id === hit.id);
          if (f) {
            dragState2dRef.current = {
              mode: 'furniture',
              startScreenX: sx,
              startScreenY: sy,
              offsetX: wx - f.x,
              offsetY: wy - f.y,
              moved: false,
            };
          }
        } else if (hit.type === 'room') {
          const r = doc.rooms.find((x) => x.id === hit.id);
          if (r) {
            dragState2dRef.current = {
              mode: 'room',
              startScreenX: sx,
              startScreenY: sy,
              offsetX: wx - r.x,
              offsetY: wy - r.y,
              moved: false,
            };
          }
        } else if (hit.type === 'mep') {
          const m = doc.mep?.find((x) => x.id === hit.id);
          if (m) {
            dragState2dRef.current = {
              mode: 'mep',
              startScreenX: sx,
              startScreenY: sy,
              offsetX: wx - m.x,
              offsetY: wy - m.y,
              moved: false,
            };
          }
        } else if (hit.type === 'opening') {
          dragState2dRef.current = {
            mode: 'opening',
            startScreenX: sx,
            startScreenY: sy,
            offsetX: 0,
            offsetY: 0,
            moved: false,
          };
        }
      } else {
        dragState2dRef.current = {
          mode: 'pan',
          startScreenX: sx - pan2dRef.current.x,
          startScreenY: sy - pan2dRef.current.y,
          offsetX: 0,
          offsetY: 0,
          moved: false,
        };
      }
      requestDraw2D();
    },
    [
      activeTool,
      calibratingScale,
      calibrationPoints,
      clientTo2dCoords,
      commitDocUpdate,
      doc,
      isTvReceiver,
      newWallPhase,
      requestDraw2D,
      showMepLayer,
      snapEnabled,
      styleMode2D,
    ]
  );

  const move2dInteractionAt = useCallback(
    (clientX: number, clientY: number) => {
      const { sx, sy, wx, wy } = clientTo2dCoords(clientX, clientY);
      const snapped = computeSnapPoint(wx, wy, doc, snapEnabled, wallStartVertexRef.current);
      cursorWorldRef.current = {
        x: snapped.x,
        y: snapped.y,
        snapLabel: snapped.snapLabel,
      };

      const drag = dragState2dRef.current;
      if (drag) {
        if (drag.mode === 'pan') {
          pan2dRef.current = {
            x: sx - drag.startScreenX,
            y: sy - drag.startScreenY,
          };
          requestDraw2D();
          return;
        }

        drag.moved = true;
        isRemoteUpdateRef.current = false;
        if (drag.mode === 'vertex' && selected?.type === 'vertex') {
          setDoc((prev) => {
            const next = cloneDoc(prev);
            const v = next.vertices.find((x) => x.id === selected.id);
            if (v) {
              v.x = snapped.x;
              v.y = snapped.y;
            }
            return next;
          });
        } else if (drag.mode === 'furniture' && selected?.type === 'furniture') {
          const nx = snapEnabled
            ? Math.round((wx - drag.offsetX) * 10) / 10
            : wx - drag.offsetX;
          const ny = snapEnabled
            ? Math.round((wy - drag.offsetY) * 10) / 10
            : wy - drag.offsetY;
          setDoc((prev) => {
            const next = cloneDoc(prev);
            const f = next.furniture.find((x) => x.id === selected.id);
            if (f) {
              f.x = nx;
              f.y = ny;
            }
            return next;
          });
        } else if (drag.mode === 'room' && selected?.type === 'room') {
          const nx = snapEnabled
            ? Math.round((wx - drag.offsetX) * 10) / 10
            : wx - drag.offsetX;
          const ny = snapEnabled
            ? Math.round((wy - drag.offsetY) * 10) / 10
            : wy - drag.offsetY;
          setDoc((prev) => {
            const next = cloneDoc(prev);
            const r = next.rooms.find((x) => x.id === selected.id);
            if (r) {
              r.x = nx;
              r.y = ny;
            }
            return next;
          });
        } else if (drag.mode === 'mep' && selected?.type === 'mep') {
          const nx = Math.round((wx - drag.offsetX) * 20) / 20;
          const ny = Math.round((wy - drag.offsetY) * 20) / 20;
          setDoc((prev) => {
            const next = cloneDoc(prev);
            const m = next.mep?.find((x) => x.id === selected.id);
            if (m) {
              m.x = nx;
              m.y = ny;
            }
            return next;
          });
        } else if (drag.mode === 'opening' && selected?.type === 'opening') {
          setDoc((prev) => {
            const next = cloneDoc(prev);
            const op = next.openings.find((x) => x.id === selected.id);
            if (op) {
              const w = next.walls.find((x) => x.id === op.wallId);
              if (w) {
                const v1 = next.vertices.find((v) => v.id === w.v1);
                const v2 = next.vertices.find((v) => v.id === w.v2);
                if (v1 && v2) {
                  op.t = projectPointOnWall(wx, wy, v1, v2).t;
                }
              }
            }
            return next;
          });
        }
        return;
      }

      // Hover feedback for walls
      let hovId: string | null = null;
      for (const w of doc.walls) {
        const v1 = doc.vertices.find((v) => v.id === w.v1);
        const v2 = doc.vertices.find((v) => v.id === w.v2);
        if (!v1 || !v2) continue;
        if (projectPointOnWall(wx, wy, v1, v2).dist < 0.25) {
          hovId = w.id;
          break;
        }
      }
      hoveredWallIdRef.current = hovId;
      requestDraw2D();
    },
    [clientTo2dCoords, doc, requestDraw2D, selected, snapEnabled]
  );

  const end2dInteraction = useCallback(() => {
    if (activeTool === 'room' && roomDraftStartRef.current) {
      const start = roomDraftStartRef.current;
      const end = cursorWorldRef.current;
      const rw = Math.abs(end.x - start.x);
      const rd = Math.abs(end.y - start.y);
      roomDraftStartRef.current = null;
      if (rw >= 0.6 && rd >= 0.6) {
        const newId = `r_${Date.now()}`;
        commitDocUpdate((d) => {
          d.rooms.push({
            id: newId,
            name: `Estancia ${d.rooms.length + 1}`,
            x: (start.x + end.x) / 2,
            y: (start.y + end.y) / 2,
            w: Number(rw.toFixed(2)),
            d: Number(rd.toFixed(2)),
            texture: 'parquet',
            hasLight: true,
          });
        }, true);
        setSelected({ type: 'room', id: newId });
        setRightTab('inspector');
        setActiveTool('select');
      }
      requestDraw2D();
      return;
    }

    if (dragState2dRef.current) {
      if (dragState2dRef.current.moved) {
        setHistory((h) => {
          const sliced = h.slice(0, historyIndex + 1);
          const updated = [...sliced, cloneDoc(doc)].slice(-50);
          setHistoryIndex(updated.length - 1);
          return updated;
        });
      }
      dragState2dRef.current = null;
    }
  }, [activeTool, commitDocUpdate, doc, historyIndex, requestDraw2D]);

  // Mobile Touch Gesture Handlers (1-finger tap/drag/draw + 2-finger pinch zoom & pan)
  const handleCanvas2dTouchStart = (e: React.TouchEvent<HTMLCanvasElement>) => {
    if (e.touches.length === 2) {
      dragState2dRef.current = null;
      const t1 = e.touches[0];
      const t2 = e.touches[1];
      const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
      touchPinchRef.current = {
        active: true,
        initialDist: Math.max(10, dist),
        initialZoom: zoom2dRef.current,
        lastMidX: (t1.clientX + t2.clientX) / 2,
        lastMidY: (t1.clientY + t2.clientY) / 2,
      };
      return;
    }
    if (e.touches.length === 1) {
      touchPinchRef.current.active = false;
      const t = e.touches[0];
      begin2dInteractionAt(t.clientX, t.clientY, 0);
    }
  };

  const handleCanvas2dTouchMove = (e: React.TouchEvent<HTMLCanvasElement>) => {
    if (e.touches.length === 2 && touchPinchRef.current.active) {
      const t1 = e.touches[0];
      const t2 = e.touches[1];
      const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
      const scale = dist / touchPinchRef.current.initialDist;
      zoom2dRef.current = Math.max(
        12,
        Math.min(180, touchPinchRef.current.initialZoom * scale)
      );
      const midX = (t1.clientX + t2.clientX) / 2;
      const midY = (t1.clientY + t2.clientY) / 2;
      pan2dRef.current = {
        x: pan2dRef.current.x + (midX - touchPinchRef.current.lastMidX),
        y: pan2dRef.current.y + (midY - touchPinchRef.current.lastMidY),
      };
      touchPinchRef.current.lastMidX = midX;
      touchPinchRef.current.lastMidY = midY;
      setZoomDisplay(Math.round((zoom2dRef.current / 32) * 100));
      requestDraw2D();
      return;
    }
    if (e.touches.length === 1 && !touchPinchRef.current.active) {
      const t = e.touches[0];
      move2dInteractionAt(t.clientX, t.clientY);
    }
  };

  const handleCanvas2dTouchEnd = () => {
    if (touchPinchRef.current.active) {
      touchPinchRef.current.active = false;
      return;
    }
    end2dInteraction();
  };

  const handleCanvas2dWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    zoom2dRef.current = Math.max(12, Math.min(180, zoom2dRef.current * factor));
    setZoomDisplay(Math.round((zoom2dRef.current / 32) * 100));
    requestDraw2D();
  };

  // Apply 2-point scale calibration
  const handleApplyTwoPointScale = () => {
    if (calibrationPoints.length < 2) return;
    const realMeters = parseFloat(calibrationDistancePrompt);
    if (!Number.isFinite(realMeters) || realMeters <= 0.05) return;
    const worldDist = Math.hypot(
      calibrationPoints[1].x - calibrationPoints[0].x,
      calibrationPoints[1].y - calibrationPoints[0].y
    );
    if (worldDist > 0.01) {
      const ratio = realMeters / worldDist;
      setTraceImage((prev) => ({
        ...prev,
        scaleMetersPerPx: Number((prev.scaleMetersPerPx * ratio).toFixed(6)),
      }));
    }
    setCalibrationPoints([]);
    setShowCalibrationPromptModal(false);
  };

  // Exports
  const handleExport2DPng = () => {
    const canvas = canvas2dRef.current;
    if (!canvas) return;
    requestDraw2D();
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = `plano_mi_casa_2d_${styleMode2D}_${Date.now()}.png`;
    a.click();
  };

  const handleExport3DPng = () => {
    const renderer = renderer3dRef.current;
    const scene = scene3dRef.current;
    const camera = camera3dRef.current;
    if (!renderer || !scene || !camera) return;
    renderer.render(scene, camera);
    const a = document.createElement('a');
    a.href = renderer.domElement.toDataURL('image/png');
    a.download = `render_mi_casa_3d_${Date.now()}.png`;
    a.click();
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `arquicad_mi_casa_${Date.now()}.json`;
    a.click();
  };

  const tvReceiverDirectUrl = useMemo(() => {
    if (typeof window === 'undefined') return `/arquicad?tv=1&room=${syncRoomId}`;
    return `${window.location.origin}/arquicad?tv=1&room=${encodeURIComponent(syncRoomId)}`;
  }, [syncRoomId]);

  const toolDefinitions = [
    { id: 'select', label: 'Mover', Icon: MousePointer },
    { id: 'wall', label: 'Muro', Icon: PenTool },
    { id: 'door', label: 'Puerta', Icon: DoorOpen },
    { id: 'sliding', label: 'Corredera', Icon: Columns },
    { id: 'window', label: 'Ventana', Icon: Grid },
    { id: 'arch', label: 'Arco', Icon: Maximize2 },
    { id: 'room', label: 'Suelo', Icon: Layers },
    { id: 'stair_s', label: 'Escalera', Icon: Footprints },
    { id: 'pillar_sq', label: 'Pilar', Icon: Box },
    { id: 'ruler', label: 'Medir', Icon: Ruler },
  ] as const;

  return (
    <div className="w-full h-[calc(100dvh-52px)] min-h-[480px] bg-[#070B12] text-slate-100 flex flex-col overflow-hidden select-none relative">
      {/* TV RECEIVER 10-FOOT BROADCAST BANNER (ONLY WHEN VIEWED ON TV) */}
      {isTvReceiver ? (
        <div className="shrink-0 h-14 px-4 bg-[#0B1324] border-b border-sky-500/30 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="px-3 py-1.5 rounded-xl bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 text-xs font-extrabold flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-ping" />
              <span>TV LIVE SYNC · SALA {syncRoomId.toUpperCase()}</span>
            </div>
            <div>
              <div className="text-sm font-black text-white">{doc.meta.title}</div>
              <div className="text-[11px] text-slate-400">
                Edita desde tu móvil en tiempo real · Superficie útil:{' '}
                <strong className="text-sky-300">{budget.totalUsefulAreaM2} m²</strong> ·
                Presupuesto obra:{' '}
                <strong className="text-emerald-300">
                  {budget.grandTotalEur.toLocaleString('es-ES', {
                    maximumFractionDigits: 0,
                  })}{' '}
                  €
                </strong>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {(
              [
                { id: '3d', label: '3D Pantalla Completa' },
                { id: 'split', label: 'Split 2D + 3D' },
                { id: '2d', label: 'Plano 2D / ISO' },
              ] as const
            ).map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() => setViewportLayout(v.id)}
                className={`h-9 px-3.5 rounded-xl text-xs font-bold cursor-pointer ${
                  viewportLayout === v.id
                    ? 'bg-sky-500 text-slate-950'
                    : 'bg-white/5 text-slate-300 hover:bg-white/10'
                }`}
              >
                {v.label}
              </button>
            ))}
            {onExitTvReceiver && (
              <button
                type="button"
                onClick={onExitTvReceiver}
                className="h-9 px-3.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-xs font-bold text-rose-200 cursor-pointer"
              >
                Salir Vista Plano TV
              </button>
            )}
          </div>
        </div>
      ) : (
        /* MOBILE-FIRST TOP STUDIO RIBBON */
        <div className="shrink-0 h-12 px-2 sm:px-3 bg-[#0E1525] border-b border-white/10 flex items-center justify-between gap-1.5 overflow-x-auto no-scrollbar">
          {/* Left: Brand + Templates + Undo/Redo */}
          <div className="flex items-center gap-1.5 shrink-0">
            <div className="flex items-center gap-1.5 pr-1.5 border-r border-white/10">
              <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-xl bg-gradient-to-br from-sky-400 to-indigo-600 flex items-center justify-center text-slate-950 font-black text-xs shadow">
                3D
              </div>
              <div className="hidden md:block">
                <div className="text-xs font-extrabold tracking-tight text-white leading-none">
                  ArquiCAD 3D <span className="text-sky-400">MI CASA</span>
                </div>
                <div className="text-[10px] text-slate-400">4.0×12.5m · Móvil + TV Live</div>
              </div>
            </div>

            <select
              aria-label="Plantilla arquitectónica"
              onChange={(e) => {
                const key = e.target.value as keyof typeof PLANNER_TEMPLATES;
                if (PLANNER_TEMPLATES[key]) {
                  const fresh = PLANNER_TEMPLATES[key].create();
                  isRemoteUpdateRef.current = false;
                  setDoc(fresh);
                  setHistory([cloneDoc(fresh)]);
                  setHistoryIndex(0);
                  setSelected(null);
                }
              }}
              defaultValue="mi_casa"
              className="h-8 max-w-[148px] sm:max-w-[230px] px-2 rounded-lg bg-[#090D16] border border-white/15 text-[11px] sm:text-xs font-semibold text-slate-100 cursor-pointer truncate"
            >
              {Object.entries(PLANNER_TEMPLATES).map(([k, tpl]) => (
                <option key={k} value={k}>
                  📐 {tpl.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={handleUndo}
              disabled={historyIndex <= 0}
              title="Deshacer"
              className="w-8 h-8 rounded-lg bg-white/5 hover:bg-white/10 disabled:opacity-35 border border-white/10 flex items-center justify-center text-slate-200 cursor-pointer"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={historyIndex >= history.length - 1}
              title="Rehacer"
              className="w-8 h-8 rounded-lg bg-white/5 hover:bg-white/10 disabled:opacity-35 border border-white/10 flex items-center justify-center text-slate-200 cursor-pointer"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Center: Compact Mobile-Friendly View Mode & Blueprint Switcher */}
          <div className="flex items-center gap-1.5 shrink-0">
            <div className="flex items-center bg-[#090D16] p-0.5 rounded-lg border border-white/10">
              {(
                [
                  { id: '2d', label: '2D' },
                  { id: '3d', label: '3D' },
                  { id: 'split', label: '2D+3D' },
                ] as const
              ).map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => setViewportLayout(v.id)}
                  className={`h-7 px-2.5 rounded-md text-xs font-bold cursor-pointer transition-colors ${
                    viewportLayout === v.id
                      ? 'bg-sky-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {v.label}
                </button>
              ))}
            </div>

            <div className="flex items-center bg-[#090D16] p-0.5 rounded-lg border border-white/10">
              {(
                [
                  { id: 'visual', label: '🎨 Color' },
                  { id: 'blueprint', label: '📐 ISO' },
                  { id: 'renovation', label: '🔨 MEP' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setStyleMode2D(m.id);
                    if (viewportLayout === '3d') setViewportLayout('split');
                  }}
                  className={`h-7 px-2 rounded-md text-[11px] font-bold cursor-pointer transition-colors ${
                    styleMode2D === m.id
                      ? 'bg-indigo-500 text-white'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {/* Right: Mandar a la Tele Live, Croquis Foto, Presupuesto & Export */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setTvCastModalOpen(true)}
              className={`h-8 px-2.5 sm:px-3 rounded-lg border text-xs font-extrabold flex items-center gap-1.5 cursor-pointer transition-all ${
                tvLiveEnabled
                  ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200 shadow-[0_0_18px_rgba(16,185,129,0.35)]'
                  : 'bg-purple-600/25 hover:bg-purple-600/35 border-purple-400/50 text-purple-200'
              }`}
            >
              <Tv className="w-3.5 h-3.5 text-sky-300" />
              <span>{tvLiveEnabled ? 'TV en Vivo ON' : 'Mandar a TV'}</span>
              {tvLiveEnabled && (
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
              )}
            </button>

            <button
              type="button"
              onClick={handleToggleUserSketchOverlay}
              title="Superponer foto del croquis original de tu casa"
              className={`h-8 px-2.5 rounded-lg border text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                traceImage.img
                  ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                  : 'bg-white/5 hover:bg-white/10 border-white/10 text-slate-200'
              }`}
            >
              <ImageIcon className="w-3.5 h-3.5 text-amber-400" />
              <span>{traceImage.img ? 'Ocultar Croquis' : 'Ver Croquis'}</span>
            </button>

            <button
              type="button"
              onClick={() => setTraceModalOpen(true)}
              className="hidden sm:flex h-8 px-2.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-slate-200 items-center gap-1.5 cursor-pointer"
            >
              <Ruler className="w-3.5 h-3.5 text-sky-400" />
              <span>Calibrar</span>
            </button>

            <button
              type="button"
              onClick={() => setBudgetModalOpen(true)}
              className="hidden md:flex h-8 px-2.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-xs font-bold text-emerald-200 items-center gap-1.5 cursor-pointer"
            >
              <Calculator className="w-3.5 h-3.5 text-emerald-400" />
              <span>
                {budget.grandTotalEur.toLocaleString('es-ES', {
                  maximumFractionDigits: 0,
                })}{' '}
                €
              </span>
            </button>

            <button
              type="button"
              onClick={() => setPoints30ModalOpen(true)}
              className="hidden lg:flex h-8 px-2.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/35 text-xs font-bold text-sky-300 items-center gap-1.5 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>30 Puntos</span>
            </button>

            <button
              type="button"
              onClick={handleExport2DPng}
              title="Descargar Plano 2D en PNG"
              className="w-8 h-8 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 flex items-center justify-center text-slate-200 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-sky-400" />
            </button>

            <button
              type="button"
              onClick={handleExport3DPng}
              title="Capturar Render 3D en PNG"
              className="w-8 h-8 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 flex items-center justify-center text-slate-200 cursor-pointer"
            >
              <Camera className="w-3.5 h-3.5 text-amber-400" />
            </button>

            <button
              type="button"
              onClick={handleExportJson}
              title="Guardar proyecto JSON"
              className="hidden sm:flex w-8 h-8 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 items-center justify-center text-slate-200 cursor-pointer"
            >
              <FileJson className="w-3.5 h-3.5 text-emerald-400" />
            </button>

            <label
              title="Importar archivo de proyecto JSON"
              className="hidden sm:flex w-8 h-8 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 items-center justify-center text-slate-200 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5 text-purple-400" />
              <input
                type="file"
                accept=".json"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const reader = new FileReader();
                  reader.onload = (ev) => {
                    try {
                      const parsed = JSON.parse(String(ev.target?.result)) as PlannerDocument;
                      if (parsed && Array.isArray(parsed.walls)) {
                        isRemoteUpdateRef.current = false;
                        setDoc(parsed);
                        setHistory([cloneDoc(parsed)]);
                        setHistoryIndex(0);
                        setSelected(null);
                      }
                    } catch {
                      // ignore invalid json
                    }
                  };
                  reader.readAsText(file);
                }}
              />
            </label>
          </div>
        </div>
      )}

      {/* MAIN STUDIO WORKSPACE (100% FULL-BLEED ON MOBILE, SIDE DOCKS ON DESKTOP lg+) */}
      <div className="flex-1 min-h-0 flex overflow-hidden relative">
        {/* DESKTOP LEFT ARCHITECTURAL TOOL DOCK (hidden on mobile < lg) */}
        {!isTvReceiver && (
          <aside className="hidden lg:flex w-20 shrink-0 bg-[#0E1525] border-r border-white/10 flex-col items-center py-2.5 gap-1.5 overflow-y-auto no-scrollbar">
            {toolDefinitions.map(({ id, label, Icon }) => {
              const isAct = activeTool === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setActiveTool(id);
                    wallStartVertexRef.current = null;
                    roomDraftStartRef.current = null;
                    rulerPointsRef.current = [];
                  }}
                  className={`w-15 py-1.5 rounded-xl border flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-all ${
                    isAct
                      ? 'bg-sky-500/20 border-sky-400 text-sky-300 shadow'
                      : 'bg-white/[0.02] border-transparent hover:bg-white/[0.07] text-slate-400 hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span className="text-[10px] font-semibold leading-tight">{label}</span>
                </button>
              );
            })}

            <div className="w-10 my-1 border-t border-white/10" />

            <button
              type="button"
              onClick={() => setSnapEnabled((s) => !s)}
              className={`w-15 py-1.5 rounded-xl border flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
                snapEnabled
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                  : 'bg-white/[0.02] border-transparent text-slate-500'
              }`}
            >
              <Magnet className="w-4 h-4" />
              <span className="text-[9px] font-bold">Imán</span>
            </button>

            <button
              type="button"
              onClick={() => setShowCotas((c) => !c)}
              className={`w-15 py-1.5 rounded-xl border flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
                showCotas
                  ? 'bg-sky-500/15 border-sky-500/40 text-sky-300'
                  : 'bg-white/[0.02] border-transparent text-slate-500'
              }`}
            >
              <Ruler className="w-4 h-4" />
              <span className="text-[9px] font-bold">Cotas</span>
            </button>

            <button
              type="button"
              onClick={() => setShowMepLayer((m) => !m)}
              className={`w-15 py-1.5 rounded-xl border flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
                showMepLayer
                  ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                  : 'bg-white/[0.02] border-transparent text-slate-500'
              }`}
            >
              <Zap className="w-4 h-4" />
              <span className="text-[9px] font-bold">MEP</span>
            </button>
          </aside>
        )}

        {/* CENTER 2D + 3D VIEWPORTS (Vertical split on mobile portrait, horizontal split on desktop!) */}
        <div className="flex-1 min-w-0 flex flex-col lg:flex-row relative overflow-hidden">
          {/* 2D CAD VIEWPORT */}
          <div
            ref={container2dRef}
            className={`relative overflow-hidden border-b lg:border-b-0 lg:border-r border-white/10 ${
              viewportLayout === 'split'
                ? 'w-full h-1/2 lg:w-1/2 lg:h-full'
                : viewportLayout === '2d'
                ? 'w-full h-full'
                : 'hidden'
            }`}
          >
            <canvas
              ref={canvas2dRef}
              onMouseDown={(e) => begin2dInteractionAt(e.clientX, e.clientY, e.button)}
              onMouseMove={(e) => move2dInteractionAt(e.clientX, e.clientY)}
              onMouseUp={end2dInteraction}
              onTouchStart={handleCanvas2dTouchStart}
              onTouchMove={handleCanvas2dTouchMove}
              onTouchEnd={handleCanvas2dTouchEnd}
              onWheel={handleCanvas2dWheel}
              onContextMenu={(e) => e.preventDefault()}
              className={`w-full h-full block touch-none ${
                activeTool === 'select' ? 'cursor-default' : 'cursor-crosshair'
              }`}
            />

            {/* Top-left 2D Status Pill & Wall Phase Quick Selector */}
            <div className="absolute top-2.5 left-2.5 z-10 flex flex-wrap items-center gap-1.5 pointer-events-auto">
              <div className="px-2.5 py-1 rounded-xl bg-[#0E1525]/90 backdrop-blur-md border border-white/10 text-[10px] sm:text-[11px] font-bold text-slate-200 flex items-center gap-1.5 shadow-lg">
                <span className="w-2 h-2 rounded-full bg-sky-400" />
                <span>
                  {styleMode2D === 'blueprint'
                    ? 'PLANO ISO 1:50'
                    : styleMode2D === 'renovation'
                    ? 'REFORMA & MEP'
                    : '2D · MI CASA 4×12.5M'}
                </span>
                <span className="font-mono text-sky-400">{zoomDisplay}%</span>
              </div>

              {(activeTool === 'wall' || styleMode2D === 'renovation') && (
                <div className="p-1 rounded-xl bg-[#0E1525]/90 backdrop-blur-md border border-white/10 flex items-center gap-1 shadow-lg">
                  {(
                    [
                      { id: 'existing', label: 'Existente', dot: 'bg-slate-300' },
                      { id: 'demolition', label: 'Derribo', dot: 'bg-rose-500' },
                      { id: 'new', label: 'Nuevo', dot: 'bg-emerald-400' },
                    ] as const
                  ).map((ph) => (
                    <button
                      key={ph.id}
                      type="button"
                      onClick={() => setNewWallPhase(ph.id)}
                      className={`h-6 px-2 rounded-lg text-[10px] font-bold flex items-center gap-1 cursor-pointer ${
                        newWallPhase === ph.id
                          ? 'bg-white/15 text-white ring-1 ring-sky-400'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      <span className={`w-2 h-2 rounded-full ${ph.dot}`} />
                      <span>{ph.label}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* 2-Point Calibration Banner if active */}
            {calibratingScale && (
              <div className="absolute top-12 left-1/2 -translate-x-1/2 z-20 px-3 py-1.5 rounded-xl bg-rose-600/95 text-white text-[11px] font-bold shadow-2xl border border-white/20 flex items-center gap-2">
                <Ruler className="w-4 h-4 animate-pulse shrink-0" />
                <span>
                  Toca el PUNTO {calibrationPoints.length + 1} de 2 sobre el plano...
                </span>
              </div>
            )}

            {/* Bottom-left 2D Zoom & Center Controls */}
            <div className="absolute bottom-2.5 left-2.5 z-10 flex items-center gap-1 bg-[#0E1525]/90 backdrop-blur-md p-1 rounded-xl border border-white/10 shadow-lg">
              <button
                type="button"
                onClick={() => {
                  zoom2dRef.current = Math.min(180, zoom2dRef.current * 1.22);
                  setZoomDisplay(Math.round((zoom2dRef.current / 32) * 100));
                  requestDraw2D();
                }}
                className="w-7 h-7 rounded-lg bg-white/5 hover:bg-white/10 text-xs font-bold text-white cursor-pointer"
              >
                +
              </button>
              <button
                type="button"
                onClick={() => {
                  zoom2dRef.current = Math.max(12, zoom2dRef.current * 0.82);
                  setZoomDisplay(Math.round((zoom2dRef.current / 32) * 100));
                  requestDraw2D();
                }}
                className="w-7 h-7 rounded-lg bg-white/5 hover:bg-white/10 text-xs font-bold text-white cursor-pointer"
              >
                -
              </button>
              <button
                type="button"
                onClick={() => {
                  zoom2dRef.current = 32;
                  pan2dRef.current = { x: 0, y: 18 };
                  setZoomDisplay(100);
                  requestDraw2D();
                }}
                className="h-7 px-2 rounded-lg bg-white/5 hover:bg-white/10 text-[11px] font-semibold text-slate-200 flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Centrar</span>
              </button>
            </div>
          </div>

          {/* 3D PBR REAL-TIME VIEWPORT */}
          <div
            className={`relative overflow-hidden ${
              viewportLayout === 'split'
                ? 'w-full h-1/2 lg:w-1/2 lg:h-full'
                : viewportLayout === '3d'
                ? 'w-full h-full'
                : 'hidden'
            }`}
          >
            <div ref={container3dRef} className="w-full h-full" />

            {/* Top-left 3D Controls Overlay (Wall Height Modes + Day/Sunset/Night) */}
            <div className="absolute top-2.5 left-2.5 right-2.5 z-10 flex flex-wrap items-center justify-between gap-1.5 pointer-events-none">
              <div className="flex flex-wrap items-center gap-1.5 pointer-events-auto">
                <div className="p-1 rounded-xl bg-[#0E1525]/90 backdrop-blur-md border border-white/10 flex items-center gap-1 shadow-lg">
                  {(
                    [
                      { id: 'cut', label: 'Corte 1.38m' },
                      { id: 'high', label: 'Altos 2.8m' },
                      { id: 'low', label: 'Bajos' },
                      { id: 'xray', label: 'Rayos-X' },
                    ] as const
                  ).map((wm) => (
                    <button
                      key={wm.id}
                      type="button"
                      onClick={() => setWallMode3D(wm.id)}
                      className={`h-6 px-2 rounded-lg text-[10px] font-bold cursor-pointer transition-colors ${
                        wallMode3D === wm.id
                          ? 'bg-sky-500 text-slate-950'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {wm.label}
                    </button>
                  ))}
                </div>

                <div className="p-1 rounded-xl bg-[#0E1525]/90 backdrop-blur-md border border-white/10 flex items-center gap-1 shadow-lg">
                  {(
                    [
                      { id: 'day', label: '☀️' },
                      { id: 'sunset', label: '🌅' },
                      { id: 'night', label: '🌙' },
                    ] as const
                  ).map((lt) => (
                    <button
                      key={lt.id}
                      type="button"
                      onClick={() => setLighting3D(lt.id)}
                      className={`h-6 px-2 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                        lighting3D === lt.id
                          ? 'bg-amber-400 text-slate-950'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {lt.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setShowDemolition3D((v) => !v)}
                  className={`h-7 px-2 rounded-xl border text-[10px] font-bold cursor-pointer backdrop-blur-md ${
                    showDemolition3D
                      ? 'bg-rose-500/20 border-rose-500/40 text-rose-200'
                      : 'bg-[#0E1525]/90 border-white/10 text-slate-400'
                  }`}
                >
                  {showDemolition3D ? 'Derribos 3D' : 'Sin Derribos'}
                </button>
              </div>
            </div>

            {/* Mobile Virtual Touch Joystick / D-Pad when in 1st-Person Walkthrough Mode */}
            {walkthroughMode && (
              <div className="absolute bottom-14 left-1/2 -translate-x-1/2 z-20 flex items-center gap-3 bg-[#0E1525]/95 backdrop-blur-md px-3 py-2 rounded-2xl border border-sky-500/40 shadow-2xl">
                <button
                  type="button"
                  onPointerDown={() => {
                    walkStateRef.current.keys['TurnLeft'] = true;
                  }}
                  onPointerUp={() => {
                    walkStateRef.current.keys['TurnLeft'] = false;
                  }}
                  onPointerLeave={() => {
                    walkStateRef.current.keys['TurnLeft'] = false;
                  }}
                  className="h-9 px-2.5 rounded-xl bg-white/10 active:bg-sky-500 active:text-slate-950 text-xs font-bold text-white cursor-pointer"
                >
                  ↺ Girar Izq
                </button>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onPointerDown={() => {
                      walkStateRef.current.keys['ArrowUp'] = true;
                    }}
                    onPointerUp={() => {
                      walkStateRef.current.keys['ArrowUp'] = false;
                    }}
                    onPointerLeave={() => {
                      walkStateRef.current.keys['ArrowUp'] = false;
                    }}
                    className="h-9 px-3 rounded-xl bg-sky-500/25 border border-sky-400 text-xs font-extrabold text-sky-200 active:bg-sky-400 active:text-slate-950 cursor-pointer"
                  >
                    ▲ Avanzar
                  </button>
                  <button
                    type="button"
                    onPointerDown={() => {
                      walkStateRef.current.keys['ArrowDown'] = true;
                    }}
                    onPointerUp={() => {
                      walkStateRef.current.keys['ArrowDown'] = false;
                    }}
                    onPointerLeave={() => {
                      walkStateRef.current.keys['ArrowDown'] = false;
                    }}
                    className="h-9 px-3 rounded-xl bg-white/10 text-xs font-bold text-white active:bg-sky-400 active:text-slate-950 cursor-pointer"
                  >
                    ▼ Atrás
                  </button>
                </div>
                <button
                  type="button"
                  onPointerDown={() => {
                    walkStateRef.current.keys['TurnRight'] = true;
                  }}
                  onPointerUp={() => {
                    walkStateRef.current.keys['TurnRight'] = false;
                  }}
                  onPointerLeave={() => {
                    walkStateRef.current.keys['TurnRight'] = false;
                  }}
                  className="h-9 px-2.5 rounded-xl bg-white/10 active:bg-sky-500 active:text-slate-950 text-xs font-bold text-white cursor-pointer"
                >
                  Girar Der ↻
                </button>
              </div>
            )}

            {/* Bottom 3D Camera Preset Dock */}
            <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 z-10 flex items-center gap-1 bg-[#0E1525]/90 backdrop-blur-md p-1 rounded-xl border border-white/10 shadow-xl">
              <button
                type="button"
                onClick={() => {
                  if (walkthroughMode) handleToggleWalkthrough();
                  const cam = camera3dRef.current;
                  const ctrl = controls3dRef.current;
                  if (cam && ctrl) {
                    cam.position.set(7.5, 10.5, 11.5);
                    ctrl.target.set(0, 0, 0);
                    ctrl.update();
                  }
                }}
                className="h-7 px-2.5 rounded-lg bg-white/5 hover:bg-white/10 text-[11px] font-semibold text-slate-200 flex items-center gap-1 cursor-pointer"
              >
                <Compass className="w-3.5 h-3.5 text-sky-400" />
                <span>Órbita 3D</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (walkthroughMode) handleToggleWalkthrough();
                  const cam = camera3dRef.current;
                  const ctrl = controls3dRef.current;
                  if (cam && ctrl) {
                    cam.position.set(0, 16.5, 0.01);
                    ctrl.target.set(0, -0.5, 0);
                    ctrl.update();
                  }
                }}
                className="h-7 px-2.5 rounded-lg bg-white/5 hover:bg-white/10 text-[11px] font-semibold text-slate-200 flex items-center gap-1 cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5 text-emerald-400" />
                <span>Cenital</span>
              </button>
              <button
                type="button"
                onClick={handleToggleWalkthrough}
                className={`h-7 px-2.5 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors ${
                  walkthroughMode
                    ? 'bg-sky-500 text-slate-950'
                    : 'bg-white/5 hover:bg-white/10 text-slate-200'
                }`}
              >
                <Move className="w-3.5 h-3.5" />
                <span>{walkthroughMode ? 'Salir Paseo' : 'Paseo 3D'}</span>
              </button>
            </div>
          </div>

          {/* FLOATING QUICK SELECTION CHIP BAR ON MOBILE (< lg) */}
          {!isTvReceiver && selected && (
            <div className="lg:hidden absolute top-2.5 right-2.5 z-20 flex items-center gap-1.5 bg-[#0E1525]/95 backdrop-blur-md p-1.5 rounded-xl border border-sky-500/40 shadow-2xl">
              {selected.type === 'furniture' && (
                <button
                  type="button"
                  onClick={() => {
                    commitDocUpdate((d) => {
                      const f = d.furniture.find((x) => x.id === selected.id);
                      if (f) f.rot = ((f.rot + 45 + 180) % 360) - 180;
                    }, true);
                  }}
                  className="h-7 px-2.5 rounded-lg bg-sky-500/20 border border-sky-400/40 text-[11px] font-bold text-sky-200 flex items-center gap-1 cursor-pointer"
                >
                  <RotateCw className="w-3 h-3" />
                  <span>Rotar 45°</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setMobileDrawer('inspector')}
                className="h-7 px-2.5 rounded-lg bg-white/10 text-[11px] font-bold text-white flex items-center gap-1 cursor-pointer"
              >
                <Sliders className="w-3 h-3 text-sky-400" />
                <span>Editar</span>
              </button>
              <button
                type="button"
                onClick={handleDeleteSelected}
                className="w-7 h-7 rounded-lg bg-rose-500/20 border border-rose-500/40 text-rose-300 flex items-center justify-center cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* DESKTOP RIGHT INSPECTOR & BIM CATALOG DRAWER (hidden on mobile < lg) */}
        {!isTvReceiver && (
          <aside className="hidden lg:flex w-80 shrink-0 bg-[#0E1525] border-l border-white/10 flex-col overflow-hidden">
            <div className="grid grid-cols-2 p-1.5 bg-[#090D16] border-b border-white/10 gap-1">
              <button
                type="button"
                onClick={() => setRightTab('catalog')}
                className={`h-8 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                  rightTab === 'catalog'
                    ? 'bg-sky-500 text-slate-950'
                    : 'text-slate-300 hover:bg-white/5'
                }`}
              >
                <Package className="w-3.5 h-3.5" />
                <span>Catálogo 3D & MEP</span>
              </button>
              <button
                type="button"
                onClick={() => setRightTab('inspector')}
                className={`h-8 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                  rightTab === 'inspector'
                    ? 'bg-sky-500 text-slate-950'
                    : 'text-slate-300 hover:bg-white/5'
                }`}
              >
                <Sliders className="w-3.5 h-3.5" />
                <span>Inspector{selected ? ' (1)' : ''}</span>
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar">
              {rightTab === 'catalog' ? (
                <PlannerCatalogDrawer
                  onAddFurniture={(def: CatalogFurnitureDef) => {
                    const newId = `f_${Date.now()}`;
                    commitDocUpdate((d) => {
                      d.furniture.push({
                        id: newId,
                        catalogId: def.id,
                        name: def.name,
                        x: 0,
                        y: 0,
                        w: def.w,
                        d: def.d,
                        h: def.h,
                        elevation: def.elevation || 0,
                        rot: 0,
                        color: def.color,
                        priceEur: def.priceEur,
                      });
                    }, true);
                    setSelected({ type: 'furniture', id: newId });
                    setRightTab('inspector');
                  }}
                  onAddMepPoint={(def: CatalogMepDef) => {
                    const newId = `m_${Date.now()}`;
                    commitDocUpdate((d) => {
                      if (!d.mep) d.mep = [];
                      d.mep.push({
                        id: newId,
                        type: def.type,
                        label: `${def.code}-${d.mep.length + 1}`,
                        x: 0,
                        y: 0,
                        elevation: def.elevation,
                      });
                    }, true);
                    setShowMepLayer(true);
                    setSelected({ type: 'mep', id: newId });
                    setRightTab('inspector');
                  }}
                />
              ) : (
                <PlannerInspectorPanel
                  doc={doc}
                  selected={selected}
                  onUpdateDoc={commitDocUpdate}
                  onDeleteSelected={handleDeleteSelected}
                  onDuplicateFurniture={(id) => {
                    const orig = doc.furniture.find((f) => f.id === id);
                    if (!orig) return;
                    const newId = `f_${Date.now()}`;
                    commitDocUpdate((d) => {
                      d.furniture.push({
                        ...orig,
                        id: newId,
                        x: Number((orig.x + 0.4).toFixed(2)),
                        y: Number((orig.y + 0.4).toFixed(2)),
                      });
                    }, true);
                    setSelected({ type: 'furniture', id: newId });
                  }}
                />
              )}
            </div>
          </aside>
        )}
      </div>

      {/* MOBILE BOTTOM SHEET DRAWERS (< lg) */}
      {!isTvReceiver && mobileDrawer !== 'none' && (
        <div className="lg:hidden fixed inset-x-0 bottom-14 z-40 max-h-[58dvh] bg-[#0E1525]/98 backdrop-blur-xl border-t border-sky-500/35 rounded-t-2xl shadow-[0_-16px_50px_rgba(0,0,0,0.85)] flex flex-col overflow-hidden">
          <div className="shrink-0 px-4 py-2.5 bg-[#090D16] border-b border-white/10 flex items-center justify-between">
            <span className="text-xs font-extrabold uppercase tracking-wider text-sky-400">
              {mobileDrawer === 'tools'
                ? 'Herramientas de Dibujo CAD 2D'
                : mobileDrawer === 'catalog'
                ? 'Catálogo 3D Mobiliario & MEP (Toca para insertar)'
                : 'Inspector de Propiedades & Materiales'}
            </span>
            <button
              type="button"
              onClick={() => setMobileDrawer('none')}
              className="w-7 h-7 rounded-lg bg-white/10 text-slate-300 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto p-3">
            {mobileDrawer === 'tools' && (
              <div className="space-y-3">
                <div className="grid grid-cols-5 gap-2">
                  {toolDefinitions.map(({ id, label, Icon }) => {
                    const isAct = activeTool === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => {
                          setActiveTool(id);
                          wallStartVertexRef.current = null;
                          roomDraftStartRef.current = null;
                          rulerPointsRef.current = [];
                          if (viewportLayout === '3d') setViewportLayout('split');
                          setMobileDrawer('none');
                        }}
                        className={`py-2.5 px-1 rounded-xl border flex flex-col items-center justify-center gap-1 cursor-pointer ${
                          isAct
                            ? 'bg-sky-500/25 border-sky-400 text-sky-200'
                            : 'bg-white/[0.04] border-white/10 text-slate-300'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                        <span className="text-[10px] font-bold">{label}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-3 gap-2 pt-1 border-t border-white/10">
                  <button
                    type="button"
                    onClick={() => setSnapEnabled((s) => !s)}
                    className={`h-9 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                      snapEnabled
                        ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                        : 'bg-white/5 border-white/10 text-slate-400'
                    }`}
                  >
                    <Magnet className="w-3.5 h-3.5" />
                    <span>Imán {snapEnabled ? 'ON' : 'OFF'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowCotas((c) => !c)}
                    className={`h-9 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                      showCotas
                        ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                        : 'bg-white/5 border-white/10 text-slate-400'
                    }`}
                  >
                    <Ruler className="w-3.5 h-3.5" />
                    <span>Cotas {showCotas ? 'ON' : 'OFF'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowMepLayer((m) => !m)}
                    className={`h-9 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                      showMepLayer
                        ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                        : 'bg-white/5 border-white/10 text-slate-400'
                    }`}
                  >
                    <Zap className="w-3.5 h-3.5" />
                    <span>MEP {showMepLayer ? 'ON' : 'OFF'}</span>
                  </button>
                </div>
              </div>
            )}

            {mobileDrawer === 'catalog' && (
              <PlannerCatalogDrawer
                onAddFurniture={(def: CatalogFurnitureDef) => {
                  const newId = `f_${Date.now()}`;
                  commitDocUpdate((d) => {
                    d.furniture.push({
                      id: newId,
                      catalogId: def.id,
                      name: def.name,
                      x: 0,
                      y: 0,
                      w: def.w,
                      d: def.d,
                      h: def.h,
                      elevation: def.elevation || 0,
                      rot: 0,
                      color: def.color,
                      priceEur: def.priceEur,
                    });
                  }, true);
                  setSelected({ type: 'furniture', id: newId });
                  setMobileDrawer('none');
                }}
                onAddMepPoint={(def: CatalogMepDef) => {
                  const newId = `m_${Date.now()}`;
                  commitDocUpdate((d) => {
                    if (!d.mep) d.mep = [];
                    d.mep.push({
                      id: newId,
                      type: def.type,
                      label: `${def.code}-${d.mep.length + 1}`,
                      x: 0,
                      y: 0,
                      elevation: def.elevation,
                    });
                  }, true);
                  setShowMepLayer(true);
                  setSelected({ type: 'mep', id: newId });
                  setMobileDrawer('none');
                }}
              />
            )}

            {mobileDrawer === 'inspector' && (
              <PlannerInspectorPanel
                doc={doc}
                selected={selected}
                onUpdateDoc={commitDocUpdate}
                onDeleteSelected={() => {
                  handleDeleteSelected();
                  setMobileDrawer('none');
                }}
                onDuplicateFurniture={(id) => {
                  const orig = doc.furniture.find((f) => f.id === id);
                  if (!orig) return;
                  const newId = `f_${Date.now()}`;
                  commitDocUpdate((d) => {
                    d.furniture.push({
                      ...orig,
                      id: newId,
                      x: Number((orig.x + 0.4).toFixed(2)),
                      y: Number((orig.y + 0.4).toFixed(2)),
                    });
                  }, true);
                  setSelected({ type: 'furniture', id: newId });
                  setMobileDrawer('none');
                }}
              />
            )}
          </div>
        </div>
      )}

      {/* MOBILE BOTTOM NAVIGATION BAR (< lg) */}
      {!isTvReceiver && (
        <div className="lg:hidden shrink-0 h-14 px-2 bg-[#0E1525] border-t border-white/10 grid grid-cols-5 gap-1 items-center z-50">
          <button
            type="button"
            onClick={() =>
              setMobileDrawer((cur) => (cur === 'tools' ? 'none' : 'tools'))
            }
            className={`h-11 rounded-xl flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
              mobileDrawer === 'tools' || activeTool !== 'select'
                ? 'bg-sky-500/20 text-sky-300 border border-sky-400/40'
                : 'text-slate-300'
            }`}
          >
            <PenTool className="w-4 h-4" />
            <span className="text-[10px] font-bold">
              {activeTool === 'select' ? 'Dibujar' : activeTool.toUpperCase()}
            </span>
          </button>

          <button
            type="button"
            onClick={() =>
              setMobileDrawer((cur) => (cur === 'catalog' ? 'none' : 'catalog'))
            }
            className={`h-11 rounded-xl flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
              mobileDrawer === 'catalog'
                ? 'bg-sky-500/20 text-sky-300 border border-sky-400/40'
                : 'text-slate-300'
            }`}
          >
            <Package className="w-4 h-4" />
            <span className="text-[10px] font-bold">Muebles 3D</span>
          </button>

          <button
            type="button"
            onClick={() =>
              setMobileDrawer((cur) => (cur === 'inspector' ? 'none' : 'inspector'))
            }
            className={`h-11 rounded-xl flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
              mobileDrawer === 'inspector' || selected
                ? 'bg-sky-500/20 text-sky-300 border border-sky-400/40'
                : 'text-slate-300'
            }`}
          >
            <Sliders className="w-4 h-4" />
            <span className="text-[10px] font-bold">
              {selected ? 'Editar (1)' : 'Inspector'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setTvCastModalOpen(true)}
            className={`h-11 rounded-xl flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
              tvLiveEnabled
                ? 'bg-emerald-500/25 text-emerald-300 border border-emerald-400/50'
                : 'bg-purple-500/15 text-purple-200 border border-purple-400/30'
            }`}
          >
            <Tv className="w-4 h-4" />
            <span className="text-[10px] font-extrabold">
              {tvLiveEnabled ? 'TV Live ON' : 'Mandar TV'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setBudgetModalOpen(true)}
            className="h-11 rounded-xl bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 flex flex-col items-center justify-center gap-0.5 cursor-pointer"
          >
            <Calculator className="w-4 h-4" />
            <span className="text-[10px] font-extrabold">
              {Math.round(budget.grandTotalEur / 1000)}k €
            </span>
          </button>
        </div>
      )}

      {/* MANDAR A LA TELE Y EDITAR EN VIVO MODAL */}
      {tvCastModalOpen && (
        <div className="fixed inset-0 z-[140] flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-md">
          <div className="w-full max-w-lg bg-[#0E1525] border border-sky-500/35 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90dvh]">
            <div className="px-4 py-3.5 bg-[#090D16] border-b border-white/10 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-purple-500 to-sky-500 flex items-center justify-center text-white shadow">
                  <Tv className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-white">
                    Mandar a la Tele · Edición 2D/3D en Vivo
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Edita el plano en tu móvil mientras lo ves actualizarse en directo en tu TV
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setTvCastModalOpen(false)}
                className="w-8 h-8 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-4 overflow-y-auto">
              {/* Step 1: 4-Digit Smart TV Code Pairing */}
              <div className="p-3.5 rounded-xl bg-[#090D16] border border-white/10 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-sky-300 flex items-center gap-1.5">
                    <Radio className="w-4 h-4 text-purple-400" />
                    <span>1. Vincular con Código de 4 Dígitos de tu TV</span>
                  </span>
                  {tvLiveEnabled && (
                    <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 text-[10px] font-bold flex items-center gap-1">
                      <Wifi className="w-3 h-3" /> En Vivo
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Abre <strong className="text-white">/tv</strong> en el navegador de tu Smart TV,
                  escribe aquí los <strong>4 números</strong> que aparecen en la tele y pulsa{' '}
                  <strong className="text-sky-300">Transmitir a TV</strong>:
                </p>

                <form onSubmit={handlePairWithTvCode} className="flex items-center gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={4}
                    value={tvPairCodeInput}
                    onChange={(e) =>
                      setTvPairCodeInput(e.target.value.replace(/\D/g, '').slice(0, 4))
                    }
                    placeholder="Ej: 4829"
                    className="w-32 h-11 px-3 rounded-xl bg-[#0E1525] border border-sky-500/40 text-center font-mono font-black text-lg tracking-widest text-white placeholder:text-slate-600"
                  />
                  <button
                    type="submit"
                    className="flex-1 h-11 px-4 rounded-xl bg-gradient-to-r from-sky-500 to-indigo-600 hover:from-sky-400 hover:to-indigo-500 text-xs font-black text-white shadow-lg cursor-pointer"
                  >
                    Transmitir Plano a TV en Vivo
                  </button>
                </form>

                {tvPairingStatus && (
                  <div className="px-3 py-2 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-xs font-semibold text-emerald-200">
                    {tvPairingStatus}
                  </div>
                )}
                {tvPairingError && (
                  <div className="px-3 py-2 rounded-lg bg-rose-500/15 border border-rose-500/35 text-xs font-semibold text-rose-200">
                    {tvPairingError}
                  </div>
                )}
              </div>

              {/* Step 2: Live TV Remote Screen Controller */}
              <div className="p-3.5 rounded-xl bg-[#090D16] border border-white/10 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-white">
                    2. ¿Qué quieres ver en la pantalla de la Tele mientras editas?
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const next = !tvLiveEnabled;
                      setTvLiveEnabled(next);
                      if (next) {
                        setTimeout(() => broadcastArquiCadSyncToTv(true), 60);
                      }
                    }}
                    className={`h-7 px-2.5 rounded-lg text-[11px] font-extrabold cursor-pointer ${
                      tvLiveEnabled
                        ? 'bg-emerald-500 text-slate-950'
                        : 'bg-white/10 text-slate-300'
                    }`}
                  >
                    {tvLiveEnabled ? 'Sync Activo ✓' : 'Activar Sync'}
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: '3d', label: '🏠 3D Render en TV', desc: 'Edita en 2D y míralo en 3D' },
                      { id: 'split', label: '📐 Split 2D+3D TV', desc: 'Ambos a la vez en la tele' },
                      { id: '2d', label: '📏 Plano ISO en TV', desc: 'Cotas técnicas en grande' },
                    ] as const
                  ).map((mode) => (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => {
                        setTvTargetViewMode(mode.id);
                        setTvLiveEnabled(true);
                      }}
                      className={`p-2.5 rounded-xl border text-left cursor-pointer transition-all ${
                        tvTargetViewMode === mode.id
                          ? 'bg-sky-500/20 border-sky-400 text-white'
                          : 'bg-white/[0.03] border-white/10 text-slate-300 hover:bg-white/[0.07]'
                      }`}
                    >
                      <div className="text-xs font-extrabold">{mode.label}</div>
                      <div className="text-[10px] text-slate-400 mt-0.5">{mode.desc}</div>
                    </button>
                  ))}
                </div>

                <label className="flex items-center justify-between pt-1 text-xs text-slate-200 cursor-pointer">
                  <span>Sincronizar giro de cámara 3D y paseo en vivo con la TV</span>
                  <input
                    type="checkbox"
                    checked={syncCameraToTv}
                    onChange={(e) => setSyncCameraToTv(e.target.checked)}
                    className="w-4 h-4 accent-sky-500"
                  />
                </label>
              </div>

              {/* Step 3: Direct TV URL for any Smart TV or Second Monitor */}
              <div className="p-3.5 rounded-xl bg-[#090D16] border border-white/10 space-y-2">
                <div className="text-xs font-extrabold text-slate-200">
                  3. Enlace directo de Sala TV ({syncRoomId.toUpperCase()})
                </div>
                <p className="text-[11px] text-slate-400">
                  También puedes abrir este enlace en tu TV, tablet o segundo monitor para ver
                  los cambios al instante:
                </p>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={tvReceiverDirectUrl}
                    className="flex-1 h-9 px-2.5 rounded-lg bg-[#0E1525] border border-white/10 text-[11px] font-mono text-sky-300"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(tvReceiverDirectUrl).catch(() => {});
                      setCopiedTvLink(true);
                      setTimeout(() => setCopiedTvLink(false), 2000);
                    }}
                    className="h-9 px-3 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer"
                  >
                    {copiedTvLink ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Copiado</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copiar</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>

            <div className="px-4 py-3 bg-[#090D16] border-t border-white/10 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-slate-400">Sala Sync:</span>
                <input
                  type="text"
                  value={syncRoomId}
                  onChange={(e) =>
                    setSyncRoomId(
                      e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, '') || 'mi-casa'
                    )
                  }
                  className="w-24 h-7 px-2 rounded bg-[#0E1525] border border-white/15 text-xs font-mono text-white"
                />
              </div>
              <button
                type="button"
                onClick={() => setTvCastModalOpen(false)}
                className="h-9 px-4 rounded-xl bg-sky-500 hover:bg-sky-400 text-xs font-black text-slate-950 cursor-pointer"
              >
                Seguir Editando en Vivo
              </button>
            </div>
          </div>
        </div>
      )}

      {/* OTHER MODALS */}
      <RenovationBudgetModal
        open={budgetModalOpen}
        onClose={() => setBudgetModalOpen(false)}
        doc={doc}
        budget={budget}
      />

      <TraceBlueprintModal
        open={traceModalOpen}
        onClose={() => setTraceModalOpen(false)}
        traceImage={traceImage}
        onUploadFile={(file) => {
          const url = URL.createObjectURL(file);
          const img = new Image();
          img.onload = () => {
            setTraceImage((prev) => ({ ...prev, img, url }));
          };
          img.src = url;
        }}
        onChangeTrace={(patch) => setTraceImage((prev) => ({ ...prev, ...patch }))}
        onClearTrace={() =>
          setTraceImage({
            img: null,
            url: null,
            opacity: 0.42,
            scaleMetersPerPx: 0.0175,
            offsetX: -0.15,
            offsetY: -0.6,
          })
        }
        onStartTwoPointCalibration={() => {
          setViewportLayout('2d');
          setCalibrationPoints([]);
          setCalibratingScale(true);
        }}
      />

      <Architecture30PointsModal
        open={points30ModalOpen}
        onClose={() => setPoints30ModalOpen(false)}
      />

      {/* 2-Point Scale Calibration Distance Input Modal */}
      {showCalibrationPromptModal && (
        <div className="fixed inset-0 z-[130] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
          <div className="w-full max-w-sm bg-[#0F172A] border border-white/15 rounded-2xl p-5 space-y-4 shadow-2xl">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Ruler className="w-4 h-4 text-rose-400" />
              <span>Medida Real entre los 2 Puntos</span>
            </h3>
            <p className="text-xs text-slate-300">
              Introduce la longitud real en metros (ej. <code className="text-sky-300">4.00</code>)
              que mide el segmento que acabas de marcar sobre el plano base:
            </p>
            <input
              type="number"
              step={0.05}
              min={0.1}
              value={calibrationDistancePrompt}
              onChange={(e) => setCalibrationDistancePrompt(e.target.value)}
              className="w-full h-10 px-3 rounded-xl bg-[#090D16] border border-sky-500/50 text-sm font-mono text-white"
            />
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setCalibrationPoints([]);
                  setShowCalibrationPromptModal(false);
                }}
                className="h-9 px-3 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-semibold text-slate-300 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleApplyTwoPointScale}
                className="h-9 px-4 rounded-xl bg-sky-500 hover:bg-sky-400 text-xs font-bold text-slate-950 cursor-pointer"
              >
                Calibrar Escala Exacta
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
