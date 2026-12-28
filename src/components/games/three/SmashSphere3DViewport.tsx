import React, { useEffect, useRef, useCallback } from 'react';
import * as THREE from 'three';
import {
  createResilientWebGlRenderer,
  detectSoftwareGl,
  observeHostResize,
  createThreeFramePacer,
  createSkyDomeTexture,
  initRoomEnvironment,
  loadCachedPbrTexture,
} from '../arcade/threeProHelpers';

interface SmashSphereSimSnapshot {
  score: number;
  ballsRemaining: number;
  phase: 'aim' | 'rolling' | 'settling' | 'gameover';
  ball: { x: number; y: number; z: number; vx: number; vy: number; vz: number };
  blocks: Array<{ id: number; x: number; y: number; z: number; sx: number; sy: number; sz: number; hp: number; alive: boolean }>;
}

export type { SmashSphereSimSnapshot };

interface SmashSphere3DMountOptions {
  getState: () => SmashSphereSimSnapshot;
}

const BALL_RADIUS = 0.45;
const BLOCK_SIZE = 1.6;
const GAP = 0.25;
const GRID_W = 6;
const GRID_H = 4;
const GRID_D = 4;

function createBlockMesh(scene: THREE.Scene, b: SmashSphereSimSnapshot['blocks'][number], color: THREE.ColorRepresentation) {
  const geo = new THREE.BoxGeometry(b.sx, b.sy, b.sz);
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.1 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(b.x, b.y, b.z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.userData = { blockId: b.id };
  scene.add(mesh);
  return mesh;
}

export function mountSmashSphere3D(
  host: HTMLElement,
  opts: SmashSphere3DMountOptions
): { dispose: () => void } | null {
  const isSoftwareGl = detectSoftwareGl();
  const renderer = createResilientWebGlRenderer(isSoftwareGl, { exposure: 1.15 });
  if (!renderer) return null;

  renderer.domElement.className = 'w-full h-full block touch-none';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.style.display = 'block';
  host.innerHTML = '';
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x05050a);
  scene.fog = new THREE.FogExp2(0x05050a, 0.06);

  const camera = new THREE.PerspectiveCamera(55, host.clientWidth / Math.max(host.clientHeight, 1), 0.1, 120);
  camera.position.set(0, 6, 14);
  camera.lookAt(0, 1, 0);

  const ambient = new THREE.AmbientLight(0xffffff, 0.45);
  scene.add(ambient);

  const keyLight = new THREE.DirectionalLight(0x9146ff, 1.2);
  keyLight.position.set(5, 10, 5);
  keyLight.castShadow = true;
  keyLight.shadow.camera.left = -12;
  keyLight.shadow.camera.right = 12;
  keyLight.shadow.camera.top = 12;
  keyLight.shadow.camera.bottom = -12;
  keyLight.shadow.mapSize.width = 1024;
  keyLight.shadow.mapSize.height = 1024;
  scene.add(keyLight);

  const fillLight = new THREE.PointLight(0xf43f5e, 0.9, 20);
  fillLight.position.set(-5, 2, 8);
  scene.add(fillLight);

  // Floor
  const floorGeo = new THREE.PlaneGeometry(40, 40);
  const floorMat = new THREE.MeshStandardMaterial({ color: 0x11111a, roughness: 0.8, metalness: 0.1 });
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  // Back wall
  const wallGeo = new THREE.PlaneGeometry(30, 16);
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x0a0a12, roughness: 0.9, metalness: 0.05 });
  const wall = new THREE.Mesh(wallGeo, wallMat);
  wall.position.set(0, 4, -GRID_D * BLOCK_SIZE - GAP - 1);
  wall.receiveShadow = true;
  scene.add(wall);

  // Sky dome
  const skyTex = createSkyDomeTexture({ topHex: '#0a0822', midHex: '#1a0d3e', horizonHex: '#2a1a4e', sunGlowHex: 'rgba(145,70,255,0.35)' });
  if (skyTex) {
    const skyMat = new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide });
    const skyGeo = new THREE.SphereGeometry(60, 32, 32);
    const sky = new THREE.Mesh(skyGeo, skyMat);
    scene.add(sky);
  }

  // Ball
  const ballGeo = new THREE.SphereGeometry(BALL_RADIUS, 24, 24);
  const ballMat = new THREE.MeshStandardMaterial({ color: 0xf43f5e, roughness: 0.15, metalness: 0.85 });
  const ball = new THREE.Mesh(ballGeo, ballMat);
  ball.castShadow = true;
  ball.position.set(0, 2, 0);
  scene.add(ball);

  // Trails
  const trailPts: Array<THREE.Vector3> = [];
  const trailGeo = new THREE.BufferGeometry();
  trailGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(120 * 3), 3));
  const trailMat = new THREE.LineBasicMaterial({ color: 0x9146ff, transparent: true, opacity: 0.55 });
  const trail = new THREE.Line(trailGeo, trailMat);
  scene.add(trail);

  // Blocks
  const blockMeshes = new Map<number, THREE.Mesh>();
  const colors = [0xef4444, 0x22d3ee, 0xfacc15, 0x34d399, 0xfb7185, 0xa855f7];

  function spawnBlocks() {
    blockMeshes.forEach((m) => scene.remove(m));
    blockMeshes.clear();

    let id = 0;
    for (let gx = 0; gx < GRID_W; gx++) {
      for (let gy = 0; gy < GRID_H; gy++) {
        for (let gz = 0; gz < GRID_D; gz++) {
          if (Math.random() > 0.72) continue;
          const x = (gx - (GRID_W - 1) / 2) * (BLOCK_SIZE + GAP);
          const y = (gy - (GRID_H - 1) / 2) * (BLOCK_SIZE + GAP) + 1.2;
          const z = -(gz * (BLOCK_SIZE + GAP)) - 2;
          const hp = 1 + Math.floor(gy / 2);
          const b: SmashSphereSimSnapshot['blocks'][number] = {
            id: id++,
            x, y, z,
            sx: BLOCK_SIZE, sy: BLOCK_SIZE, sz: BLOCK_SIZE,
            hp, alive: true,
          };
          const mesh = createBlockMesh(scene, b, colors[id % colors.length]);
          blockMeshes.set(b.id, mesh);
        }
      }
    }
    return id;
  }

  const totalBlocks = spawnBlocks();

  // Physics helpers
  const ballVel = new THREE.Vector3(0, 0, 0);
  let ballRolling = false;
  let score = 0;
  let ballsRemaining = 5;
  let phase: SmashSphereSimSnapshot['phase'] = 'aim';

  const launchBall = useCallback(() => {
    if (ballRolling || ballsRemaining <= 0 || phase === 'gameover') return;
    ballRolling = true;
    ballsRemaining--;
    phase = 'rolling';
    // Aim toward center of block wall
    const dir = new THREE.Vector3(0, -0.25, -1).normalize();
    const speed = 14 + Math.random() * 4;
    ballVel.copy(dir).multiplyScalar(speed);
    ball.position.set(0, 2, 0);
    trailPts.length = 0;
  }, [ballsRemaining, phase]);

  const resetRound = useCallback(() => {
    if (ballsRemaining <= 0) {
      phase = 'gameover';
      return;
    }
    ballRolling = false;
    ball.position.set(0, 2, 0);
    ballVel.set(0, 0, 0);
    phase = 'aim';
    trailPts.length = 0;
  }, [ballsRemaining, phase]);

  const pacer = createThreeFramePacer(renderer, isSoftwareGl);
  const lastTimeRef = useRef<number | null>(null);

  const tick = useCallback(() => {
    const now = performance.now();
    const dt = lastTimeRef.current === null ? 1 / 60 : (now - lastTimeRef.current) / 1000;
    lastTimeRef.current = now;
    const state = opts.getState();
    if (state.score !== score) {
      score = state.score;
      // Recompute balls if external sync changed
    }
    if (phase === 'rolling') {
      ball.position.addScaledVector(ballVel, dt);
      ballVel.y -= 9.8 * dt; // gravity
      ballVel.multiplyScalar(Math.pow(0.96, dt * 60)); // air drag

      // Floor bounce
      if (ball.position.y - BALL_RADIUS < 0) {
        ball.position.y = BALL_RADIUS;
        ballVel.y = -ballVel.y * 0.5;
        if (Math.abs(ballVel.y) < 0.15) ballVel.y = 0;
      }

      // Wall bounds
      if (Math.abs(ball.position.x) > 19) { ball.position.x = Math.sign(ball.position.x) * 19; ballVel.x *= -0.6; }
      if (ball.position.z > 6) { ball.position.z = 6; ballVel.z *= -0.6; }

      // Block collisions
      let hitAny = false;
      blockMeshes.forEach((mesh, id) => {
        const b = state.blocks.find((x) => x.id === id);
        if (!b || !b.alive || !mesh.visible) return;
        const dx = Math.abs(ball.position.x - b.x);
        const dy = Math.abs(ball.position.y - b.y);
        const dz = Math.abs(ball.position.z - b.z);
        if (dx < BLOCK_SIZE / 2 + BALL_RADIUS && dy < BLOCK_SIZE / 2 + BALL_RADIUS && dz < BLOCK_SIZE / 2 + BALL_RADIUS) {
          b.alive = false;
          mesh.visible = false;
          hitAny = true;
          score += 100 + b.hp * 50;
          // Reflect
          const nx = Math.sign(ball.position.x - b.x) || 1;
          const ny = Math.sign(ball.position.y - b.y) || 1;
          const nz = Math.sign(ball.position.z - b.z) || 1;
          if (dx > dy && dx > dz) ballVel.x *= -0.8;
          else if (dy > dz) ballVel.y *= -0.8;
          else ballVel.z *= -0.8;
        }
      });

      if (hitAny) {
        // spark effect
      }

      // Stop if settled
      if (ballVel.length() < 0.3 && Math.abs(ballVel.y) < 0.15 && ball.position.z < -10) {
        resetRound();
      }
    }

    // Trail
    if (phase === 'rolling') {
      trailPts.push(ball.position.clone());
      if (trailPts.length > 120) trailPts.shift();
      const posAttr = trail.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < trailPts.length; i++) {
        posAttr.setXYZ(i, trailPts[i].x, trailPts[i].y, trailPts[i].z);
      }
      posAttr.needsUpdate = true;
      trail.geometry.setDrawRange(0, trailPts.length);
    }

    camera.position.lerp(new THREE.Vector3(0, 6, 14), 0.08);
    camera.lookAt(ball.position.clone().add(new THREE.Vector3(0, 0, -4)));

    renderer.render(scene, camera);
    pacer.schedule(() => tick());
  }, [phase, resetRound, opts]);

  pacer.schedule(tick);

  // Input
  const onPointerDown = () => {
    if (phase === 'aim') launchBall();
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.code === 'Space' && phase === 'aim') launchBall();
  };

  host.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('keydown', onKeyDown);

  const resize = observeHostResize(host, (w, h) => {
    camera.aspect = w / Math.max(h, 1);
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  });
  resize();

  const dispose = () => {
    pacer.cancel();
    host.removeEventListener('pointerdown', onPointerDown);
    window.removeEventListener('keydown', onKeyDown);
    resize();
    scene.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose());
        else o.material.dispose();
      }
    });
    renderer.dispose();
    host.innerHTML = '';
  };

  return { dispose };
}

export interface SmashSphere3DViewportProps {
  simRef: React.MutableRefObject<SmashSphereSimSnapshot>;
}

export const SmashSphere3DViewport: React.FC<SmashSphere3DViewportProps> = ({
  simRef,
}) => {
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!hostRef.current) return;
    const m = mountSmashSphere3D(hostRef.current, {
      getState: () => simRef.current,
    });
    return () => m?.dispose();
  }, [simRef]);

  return <div ref={hostRef} className="w-full h-full bg-[#05050a] rounded-2xl overflow-hidden" />;
};
