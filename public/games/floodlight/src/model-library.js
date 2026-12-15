// Loads the body-part meshes modelled in Blender (art/build_player_parts.py wrote them to
// assets/player-parts.bin): for each part its name, smoothed vertex positions and normals, and
// triangle indices. If the file cannot be read the game falls back to simple solids.
import * as THREE from 'three';

let library = null;

export function modelLibrary() {
  return library;
}

/** Parse the FDP1 container: "FDP1", part count, then per part name, counts and arrays. */
function parseParts(buffer) {
  const view = new DataView(buffer);
  const magic = String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3));
  if (magic !== 'FDP1') throw new Error('not a Floodlight Derby parts file');
  const count = view.getUint32(4, true);
  let at = 8;
  const parts = new Map();
  for (let p = 0; p < count; p++) {
    const len = view.getUint8(at); at += 1;
    let name = '';
    for (let i = 0; i < len; i++) name += String.fromCharCode(view.getUint8(at + i));
    at += len;
    const verts = view.getUint32(at, true);
    const indices = view.getUint32(at + 4, true);
    at += 8;
    const positions = new Float32Array(buffer.slice(at, at + verts * 12)); at += verts * 12;
    const normals = new Float32Array(buffer.slice(at, at + verts * 12)); at += verts * 12;
    const index = new Uint16Array(buffer.slice(at, at + indices * 2)); at += indices * 2;
    at = (at + 3) & ~3;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geo.setIndex(new THREE.BufferAttribute(index, 1));
    geo.computeBoundingSphere();
    parts.set(name, geo);
  }
  return parts;
}

export async function loadModelLibrary(url = './assets/player-parts.bin') {
  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${response.status}`);
    library = parseParts(await response.arrayBuffer());
  } catch (err) {
    console.warn('Floodlight Derby: modelled parts unavailable, using simple solids', err);
    library = null;
  }
  return library;
}
