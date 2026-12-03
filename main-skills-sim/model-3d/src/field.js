// Builds the 1:1 Override field from field-data.js. Units: inches.
// Scene frame: +X toward the blue Alliance Station (right in the audience view), +Y up, +Z toward the audience.
// A point (x, y) in the manual's drawing frame maps to scene (x - centre, height, centre - y).
import * as THREE from 'three';
import { M, floorTexture, checkerTexture } from './materials.js';
import { FIELD, TAPE, GOALS, TOGGLES, TOGGLE_DIMS, LOADERS } from './field-data.js';
import { makeGoal, makeToggle, makeLoader } from './objects.js';

const C = FIELD.centre;
export const toScene = (x, y, h = 0) => new THREE.Vector3(x - C, h, C - y);
const shadow = (m) => { m.castShadow = true; m.receiveShadow = true; return m; };

function tapeSegment(ax, ay, bx, by, width, material, lift = 0.012) {
  const a = toScene(ax, ay), b = toScene(bx, by);
  const len = a.distanceTo(b);
  const m = new THREE.Mesh(new THREE.BoxGeometry(len, 0.02, width), material);
  m.position.copy(a).add(b).multiplyScalar(0.5); m.position.y = lift;
  m.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x);
  m.receiveShadow = true;
  return m;
}

function buildTape(g) {
  const w = TAPE.width, S = FIELD.insideWallToWall;
  // Midfield square: tape centreline on the four tile junctions (p138 detail B)
  const mc = TAPE.midfieldCorners;
  for (let i = 0; i < 4; i++) {
    const a = mc[i], b = mc[(i + 1) % 4];
    const d = [b[0] - a[0], b[1] - a[1]], n = Math.hypot(d[0], d[1]), e = w / 2 / n;
    g.add(tapeSegment(a[0] - d[0] * e, a[1] - d[1] * e, b[0] + d[0] * e, b[1] + d[1] * e, w, M.tapeWhite));
  }
  // Diagonals run from the Load Zone tape to the Midfield square. Where a diagonal meets the square is the
  // midpoint of that side.
  const lz = TAPE.loadZoneOuterX;
  const mid = (i) => [(mc[i][0] + mc[(i + 1) % 4][0]) / 2, (mc[i][1] + mc[(i + 1) % 4][1]) / 2];
  const ul = mid(0), ur = mid(1), lr = mid(2), ll = mid(3); // upper-left, upper-right, lower-right, lower-left sides
  // Autonomous Line: a PAIR of lines, 2.50 across, on the upper-left -> lower-right diagonal (p137, p138 detail A)
  const off = (TAPE.autonLinePairWidth - w) / 2, k = off / Math.SQRT2;
  for (const s of [-1, 1]) {
    g.add(tapeSegment(lz + s * k, S - lz + s * k, ul[0] + s * k, ul[1] + s * k, w, M.tapeWhite));
    g.add(tapeSegment(lr[0] + s * k, lr[1] + s * k, S - lz + s * k, lz + s * k, w, M.tapeWhite));
  }
  // Single line on the other diagonal
  g.add(tapeSegment(lz, lz, ll[0], ll[1], w, M.tapeWhite));
  g.add(tapeSegment(ur[0], ur[1], S - lz, S - lz, w, M.tapeWhite));
  // Load Zones (p138 detail C): red at the left wall, blue at the right wall
  const seam = TAPE.loadZoneSeamY;
  for (const [side, mat] of [['left', M.tapeRed], ['right', M.tapeBlue]]) {
    const fx = (x) => (side === 'left' ? x : S - x);
    for (const top of [true, false]) {
      const fy = (y) => (top ? S - y : y);
      g.add(tapeSegment(fx(lz - w / 2), fy(0), fx(lz - w / 2), fy(seam + w), w, mat, 0.014));
      g.add(tapeSegment(fx(0), fy(seam + w / 2), fx(lz), fy(seam + w / 2), w, mat, 0.014));
    }
  }
}

function buildWalls(g) {
  const S = FIELD.insideWallToWall, t = FIELD.wallThickness, h = FIELD.wallHeight;
  const rail = 2.3; // top / bottom tube height of the portable perimeter, read off p140 section A-A (not dimensioned)
  for (let i = 0; i < 4; i++) {
    const wall = new THREE.Group();
    const len = S + 2 * t;
    const panel = shadow(new THREE.Mesh(new THREE.BoxGeometry(len - t, h - 2 * rail, t * 0.55), M.wallWhite));
    panel.position.set(0, h / 2, 0); wall.add(panel);
    for (const y of [rail / 2, h - rail / 2]) {
      const r = shadow(new THREE.Mesh(new THREE.BoxGeometry(len - t, rail, t), M.wallFrame));
      r.position.set(0, y, 0); wall.add(r);
    }
    const tex = checkerTexture.clone(); tex.needsUpdate = true; tex.repeat.set(S / (rail / 2 * 64), 1); tex.offset.x = i * 0.23;
    const band = new THREE.Mesh(new THREE.PlaneGeometry(S, rail), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7 }));
    band.position.set(0, h - rail / 2, -t / 2 - 0.01); band.rotation.y = Math.PI; wall.add(band);
    // the perimeter is 12 straight sections (Appendix B "Field Perimeter"): 3 per side, joined by uprights
    for (const k of [-1, 1]) { const up = shadow(new THREE.Mesh(new THREE.BoxGeometry(1.1, h, t * 0.8), M.wallFrame)); up.position.set(k * len / 6, h / 2, 0); wall.add(up); }    const post = shadow(new THREE.Mesh(new THREE.BoxGeometry(t, h, t), M.wallFrame));
    post.position.set(len / 2 - t / 2, h / 2, 0); wall.add(post);
    // wall i: 0 = audience side (+Z), then counter-clockwise seen from above
    wall.position.set(0, 0, S / 2 + t / 2);
    const holder = new THREE.Group(); holder.add(wall); holder.rotation.y = i * Math.PI / 2; g.add(holder);
  }
}

export function buildField() {
  const g = new THREE.Group();
  g.name = 'field';
  const S = FIELD.insideWallToWall;

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(S, S), new THREE.MeshStandardMaterial({ map: floorTexture(FIELD.seams, S), roughness: 0.92 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; g.add(floor);
  const apron = new THREE.Mesh(new THREE.PlaneGeometry(S * 6, S * 6), new THREE.MeshStandardMaterial({ color: 0x2a2e35, roughness: 0.95 }));
  apron.rotation.x = -Math.PI / 2; apron.position.y = -0.3; apron.receiveShadow = true; apron.name = 'apron'; g.add(apron);

  buildTape(g);
  buildWalls(g);

  const goals = {};
  const tagIds = { 'neutral-L': 1, 'red-A': 2, 'red-B': 3, 'neutral-B': 4, 'neutral-T': 4, 'blue-A': 3, 'blue-B': 2, 'neutral-R': 1, midfield: 0 }; // p143
  for (const d of GOALS) {
    const goal = makeGoal(d.type, d.color, tagIds[d.id] ?? 0);
    goal.position.copy(toScene(d.x, d.y));
    goal.userData.id = d.id; goal.userData.def = d;
    goals[d.id] = goal; g.add(goal);
  }

  // Toggles: centred on each wall (p137), axis 13.20 above the floor (p135). The drawing does not dimension how far
  // the axis sits from the inside wall face; it is drawn over the top rail, so it is placed on the wall centreline.
  const toggles = {};
  const t = FIELD.wallThickness;
  const place = { left: [-S / 2 - t / 2, 0, Math.PI / 2], right: [S / 2 + t / 2, 0, -Math.PI / 2], top: [0, -S / 2 - t / 2, 0], bottom: [0, S / 2 + t / 2, Math.PI] };
  for (const d of TOGGLES) {
    const tg = makeToggle();
    const [x, z, rot] = place[d.wall];
    tg.position.set(x, TOGGLE_DIMS.axisHeight, z);
    // After this rotation local +Z points INTO the field for red-side toggles and OUT of it for blue-side ones,
    // so that state 0 / state 2 give "yellow in, own Alliance colour out" (p142).
    tg.rotation.y = rot + (d.side === 'blue' ? Math.PI : 0);
    tg.userData.inwardIsPlusZ = d.side === 'red';
    tg.userData.def = d;
    tg.setState(d.side === 'red' ? 0 : 2);
    for (const s of [-1, 1]) {
      const br = shadow(new THREE.Mesh(new THREE.BoxGeometry(0.9, TOGGLE_DIMS.axisHeight - FIELD.wallHeight + 0.5, 1.6), M.blackPlastic));
      br.position.set(s * (TOGGLE_DIMS.length / 2 + 0.3), -(TOGGLE_DIMS.axisHeight - FIELD.wallHeight) / 2 + 0.1, 0); tg.add(br);
    }
    toggles[d.id] = tg; g.add(tg);
  }

  const loaders = {};
  for (const d of LOADERS) {
    const ld = makeLoader(d.color);
    const p = toScene(d.wall === 'left' ? 0 : S, d.y);
    ld.position.copy(p);
    ld.rotation.y = d.wall === 'left' ? Math.PI / 2 : -Math.PI / 2;
    loaders[d.id] = ld; g.add(ld);
  }

  // Zone overlays (hidden by default): Midfield and the two red Quadrants used in Skills
  const zones = new THREE.Group(); zones.visible = false; g.add(zones);
  const zoneMesh = (pts, color) => {
    const sh = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x - C, y - C)));
    const m = new THREE.Mesh(new THREE.ShapeGeometry(sh), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.22, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.position.y = 0.05; return m;
  };
  zones.add(zoneMesh(TAPE.midfieldCorners, 0xf5c518));
  // Quadrants: the four triangles between the diagonals, minus the Midfield (Appendix B "Quadrant", Figure Q-1)
  const [mL, mT, mR, mB] = TAPE.midfieldCorners;
  const mid2 = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const sUL = mid2(mL, mT), sUR = mid2(mT, mR), sLR = mid2(mR, mB), sLL = mid2(mB, mL);
  zones.add(zoneMesh([[0, 0], sLL, mL, sUL, [0, S]], 0xd3202c));   // red, left wall
  zones.add(zoneMesh([[0, 0], [S, 0], sLR, mB, sLL], 0xd3202c));   // red, audience wall
  zones.add(zoneMesh([[0, S], sUL, mT, sUR, [S, S]], 0x1e86cf));   // blue, far wall
  zones.add(zoneMesh([[S, S], sUR, mR, sLR, [S, 0]], 0x1e86cf));   // blue, right wall
  return { group: g, goals, toggles, loaders, zones };
}
