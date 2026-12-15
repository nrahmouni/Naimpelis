// Colour on the terraces: big club flags waved on poles above the crowd (the cloth ripples in a
// vertex shader) and supporters' banners hung along the front of the stands.
import * as THREE from 'three';

function flagTexture(team, variant) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 160;
  const g = c.getContext('2d');
  if (variant === 0) {
    // Vertical tricolour with the club emblem.
    const cols = [team.shirt, team.shirtTrim, team.shirt];
    cols.forEach((col, i) => { g.fillStyle = col; g.fillRect(i * 86, 0, 86, 160); });
  } else if (variant === 1) {
    for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? team.shirtTrim : team.shirt; g.fillRect(0, i * 20, 256, 20); }
  } else {
    g.fillStyle = team.shorts; g.fillRect(0, 0, 256, 160);
    g.fillStyle = team.shirt;
    g.beginPath(); g.moveTo(0, 0); g.lineTo(256, 160); g.lineTo(256, 110); g.lineTo(80, 0); g.fill();
  }
  g.fillStyle = team.shirtTrim;
  g.beginPath(); g.arc(128, 80, 34, 0, Math.PI * 2); g.fill();
  g.fillStyle = team.shirt;
  g.font = 'bold 34px "Arial Black", Arial, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(team.short[0], 128, 82);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function wavingMaterial(map, uniforms) {
  const mat = new THREE.MeshStandardMaterial({ map, side: THREE.DoubleSide, roughness: 0.8 });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nattribute float aPhase;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float along = position.x / 1.9;
        transformed.z += sin(position.x * 3.2 - uTime * 7.0 + aPhase) * 0.22 * along;
        transformed.y -= along * along * 0.18 + sin(position.x * 2.1 - uTime * 5.0 + aPhase) * 0.06 * along;`);
  };
  return mat;
}

function bannerTexture(text, team) {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = team.shorts; g.fillRect(0, 0, 1024, 128);
  g.fillStyle = team.shirt; g.fillRect(0, 10, 1024, 108);
  g.fillStyle = team.shirtTrim; g.fillRect(0, 14, 1024, 6); g.fillRect(0, 108, 1024, 6);
  g.font = 'italic 900 76px "Arial Black", Arial, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 8; g.strokeStyle = team.shorts;
  g.strokeText(text, 512, 66);
  g.fillStyle = '#ffffff';
  g.fillText(text, 512, 66);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** The two clubs' fan banners, alternating: [text, team]. */
function bannersFor(teams) {
  return [0, 1, 2].flatMap((i) => [[teams[0].chants[i], 0], [teams[1].chants[i], 1]]);
}

export function buildTerraceFlags(scene, stadium, crowd, teams, random) {
  const uniforms = { uTime: { value: 0 } };
  const textures = [0, 1].map((t) => [0, 1, 2].map((v) => flagTexture(teams[t], v)));
  const clothGeo = new THREE.PlaneGeometry(1.9, 1.25, 12, 4);
  clothGeo.translate(0.95, -0.62, 0);
  const pole = new THREE.CylinderGeometry(0.025, 0.025, 3.1, 5);
  pole.translate(0, 1.55, 0);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0xd8d8d8, roughness: 0.4, metalness: 0.5 });
  const flags = [];
  const seats = crowd.seats;
  for (let i = 0; i < 46 && seats.length; i++) {
    const seat = seats[Math.floor(random.next() * seats.length)];
    const team = seat.side;
    const group = new THREE.Group();
    group.position.copy(seat.v);
    group.position.y += 0.6;
    group.rotation.y = seat.face;
    group.add(new THREE.Mesh(pole, poleMat));
    const geo = clothGeo.clone();
    geo.setAttribute('aPhase', new THREE.Float32BufferAttribute(new Array(geo.attributes.position.count).fill(random.next() * 6.28), 1));
    const cloth = new THREE.Mesh(geo, wavingMaterial(textures[team][Math.floor(random.next() * 3)], uniforms));
    cloth.position.y = 3.05;
    group.add(cloth);
    scene.add(group);
    flags.push({ group, team, phase: random.next() * 6.28, speed: 1.2 + random.next() * 1.2 });
  }
  // Banners along the front of the stands.
  const banners = [];
  const BANNERS = bannersFor(teams);
  let b = 0;
  for (const s of stadium.seats) {
    const per = s.axis === 'north' || s.axis === 'south' ? 3 : 1;
    for (let k = 0; k < per; k++) {
      const [text, team] = BANNERS[b++ % BANNERS.length];
      const w = s.axis === 'south' ? 9 : 13;
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, w / 8), new THREE.MeshStandardMaterial({ map: bannerTexture(text, teams[team]), roughness: 0.9 }));
      const lx = per === 1 ? 0 : (k - 1) * (s.length / 3.2);
      // Hung over the front wall of the lowest tier, facing the pitch.
      mesh.position.set(lx, Math.max(0.85, w / 16 + 0.1), -0.06);
      mesh.rotation.y = Math.PI;
      s.stand.add(mesh);
      banners.push(mesh);
    }
  }
  return { flags, banners, uniforms };
}

/**
 * Sway the poles; the cloth ripples on its own in the shader. Waves are faster and wider in
 * excitement. The sway angle is advanced step by step (not time times a rate), so a change of
 * excitement changes the tempo smoothly instead of jumping the pole to a new phase.
 */
export function updateTerraceFlags(f, time, excite, dt) {
  f.uniforms.uTime.value = time;
  const step = Math.min(0.1, Math.max(0, dt));
  for (const flag of f.flags) {
    const e = excite[flag.team];
    flag.sway = (flag.sway || 0) + step * flag.speed * (1 + e * 1.2);
    flag.group.rotation.z = Math.sin(flag.sway + flag.phase) * (0.25 + e * 0.3);
  }
}
