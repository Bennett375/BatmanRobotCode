// Procedural VEX V5 parts. Units: inches. Unless noted a part is built lying along +X, centred on its length.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { M } from './materials.js';

const HOLE = 0.5;       // structure hole pitch
const SHEET = 0.046;    // aluminium thickness

function shadow(m) { m.castShadow = true; m.receiveShadow = true; return m; }

// Box whose UVs repeat once per 0.5 in, so the shared hole alpha-map lines up on every part.
function holeBox(w, h, d) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]]; // +x -x +y -y +z -z
  for (let f = 0; f < 6; f++) for (let i = 0; i < 4; i++) {
    const k = f * 4 + i;
    uv.setXY(k, uv.getX(k) * dims[f][0] / HOLE, uv.getY(k) * dims[f][1] / HOLE);
  }
  return g;
}

// C-channel: web `web` wide in Y, two flanges `flange` deep toward +Z. Origin: centre of the web's outer face.
export function cChannel(len, { web = 1.0, flange = 0.5, material = M.aluminium } = {}) {
  const g = new THREE.Group();
  const webMesh = shadow(new THREE.Mesh(holeBox(len, web, SHEET), material));
  webMesh.position.z = SHEET / 2;
  g.add(webMesh);
  for (const s of [-1, 1]) {
    const f = shadow(new THREE.Mesh(holeBox(len, SHEET, flange), material));
    f.position.set(0, s * (web / 2 - SHEET / 2), flange / 2);
    g.add(f);
  }
  return g;
}

// L-channel (angle): leg A `a` wide in Y, leg B `b` deep toward +Z. Origin at the corner, centred on length.
export function lChannel(len, { a = 1.0, b = 1.0, material = M.aluminium } = {}) {
  const g = new THREE.Group();
  const A = shadow(new THREE.Mesh(holeBox(len, a, SHEET), material)); A.position.set(0, a / 2, SHEET / 2); g.add(A);
  const B = shadow(new THREE.Mesh(holeBox(len, SHEET, b), material)); B.position.set(0, SHEET / 2, b / 2); g.add(B);
  return g;
}

// Flat plate / bar with holes: `len` along X, `wid` along Y, thin in Z.
export function plate(len, wid, material = M.aluminium, t = SHEET) {
  return shadow(new THREE.Mesh(holeBox(len, wid, t), material));
}

export function solidBox(w, h, d, material, r = 0) {
  const geo = r > 0 ? new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2, h / 2, d / 2)) : new THREE.BoxGeometry(w, h, d);
  return shadow(new THREE.Mesh(geo, material));
}

// Cylinder along X.
export function rod(len, dia, material = M.shaft, seg = 16) {
  const m = shadow(new THREE.Mesh(new THREE.CylinderGeometry(dia / 2, dia / 2, len, seg), material));
  m.rotation.z = Math.PI / 2;
  return m;
}
export const shaft = (len, hs = false) => { const m = shadow(new THREE.Mesh(new THREE.BoxGeometry(len, hs ? 0.25 : 0.125, hs ? 0.25 : 0.125), M.shaft)); m.rotation.x = Math.PI / 4; return m; };
export const standoff = (len, material = M.standoffGreen) => rod(len, 0.25, material, 6);

// Rod between two points (strings, braces).
export function rodBetween(a, b, dia, material) {
  const d = new THREE.Vector3().subVectors(b, a);
  const m = shadow(new THREE.Mesh(new THREE.CylinderGeometry(dia / 2, dia / 2, d.length(), 8), material));
  m.position.copy(a).addScaledVector(d, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize());
  return m;
}

// Structure channel between two points, with its web facing `faceDir`.
export function channelBetween(a, b, opts = {}, faceDir = new THREE.Vector3(0, 0, 1), kind = 'c') {
  const d = new THREE.Vector3().subVectors(b, a);
  const ch = kind === 'l' ? lChannel(d.length(), opts) : kind === 'plate' ? plate(d.length(), opts.web ?? 0.5, opts.material) : cChannel(d.length(), opts);
  const x = d.clone().normalize();
  const z = faceDir.clone().addScaledVector(x, -faceDir.dot(x)).normalize();
  const y = new THREE.Vector3().crossVectors(z, x);
  ch.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
  ch.position.copy(a).addScaledVector(d, 0.5);
  return ch;
}

// ---- rotating parts: built with their axis along Z (robot left-right) ----

function gearShape(teeth, pitchDia) {
  const rp = pitchDia / 2, add = 1 / 24 * 0.9, ro = rp + add, rr = rp - add * 1.15;
  const s = new THREE.Shape();
  const step = (Math.PI * 2) / teeth;
  for (let i = 0; i < teeth; i++) {
    const a = i * step;
    const pts = [[rr, 0.0], [rr, 0.22], [ro, 0.36], [ro, 0.64], [rr, 0.78]];
    pts.forEach(([r, f], k) => {
      const x = r * Math.cos(a + f * step), y = r * Math.sin(a + f * step);
      if (i === 0 && k === 0) s.moveTo(x, y); else s.lineTo(x, y);
    });
  }
  s.closePath();
  const hole = new THREE.Path(); hole.absarc(0, 0, 0.12, 0, Math.PI * 2, true); s.holes.push(hole);
  return s;
}

// High-strength gear: pitch diameter = teeth / 24 in (36T = 1.5, 48T = 2.0, 60T = 2.5).
export function gear(teeth, material = M.redPlastic, width = 0.375) {
  const geo = new THREE.ExtrudeGeometry(gearShape(teeth, teeth / 24), { depth: width, bevelEnabled: false, curveSegments: 6 });
  geo.translate(0, 0, -width / 2);
  const g = new THREE.Group();
  g.add(shadow(new THREE.Mesh(geo, material)));
  const rim = shadow(new THREE.Mesh(new THREE.CylinderGeometry(teeth / 48 * 0.72, teeth / 48 * 0.72, width + 0.04, 28), material));
  rim.rotation.x = Math.PI / 2;
  g.add(rim);
  return g;
}

export function sprocket(teeth, material = M.redPlastic) {
  const dia = teeth * 0.155; // 6P high-strength chain pitch 0.375 in -> approx pitch dia
  const geo = new THREE.ExtrudeGeometry(gearShape(teeth, dia), { depth: 0.2, bevelEnabled: false, curveSegments: 4 });
  geo.translate(0, 0, -0.1);
  return shadow(new THREE.Mesh(geo, material));
}

// 2.75 in omni-directional wheel: black hub with two staggered rows of grey rollers.
export function omniWheel(dia = 2.75, width = 1.0) {
  const g = new THREE.Group();
  const hub = shadow(new THREE.Mesh(new THREE.CylinderGeometry(dia / 2 - 0.3, dia / 2 - 0.3, width * 0.92, 24), M.blackPlastic));
  hub.rotation.x = Math.PI / 2; g.add(hub);
  const n = 8, rr = 0.26, rl = (Math.PI * dia / n) * 0.62;
  const rollerGeo = new THREE.CapsuleGeometry(rr, rl - rr, 4, 10);
  for (const [row, z] of [[0, -width * 0.25], [1, width * 0.25]]) for (let i = 0; i < n; i++) {
    const a = (i + row * 0.5) / n * Math.PI * 2;
    const r = shadow(new THREE.Mesh(rollerGeo, M.rollerGrey));
    r.position.set(Math.cos(a) * (dia / 2 - rr), Math.sin(a) * (dia / 2 - rr), z);
    r.rotation.z = a; // capsule axis (Y) becomes tangential
    g.add(r);
  }
  return g;
}

// 2.75 in traction wheel: grey tyre with a rounded tread on a black hub.
export function tractionWheel(dia = 2.75, width = 0.9) {
  const R = dia / 2, w = width / 2;
  const pts = [[R - 0.42, -w], [R - 0.1, -w], [R, -w * 0.6], [R, w * 0.6], [R - 0.1, w], [R - 0.42, w]].map(([r, z]) => new THREE.Vector2(r, z));
  const tyre = shadow(new THREE.Mesh(new THREE.LatheGeometry(pts, 36), M.greyRubber));
  tyre.rotation.x = Math.PI / 2;
  const hub = shadow(new THREE.Mesh(new THREE.CylinderGeometry(R - 0.4, R - 0.4, width * 0.8, 24), M.blackPlastic));
  hub.rotation.x = Math.PI / 2;
  const g = new THREE.Group(); g.add(tyre, hub);
  return g;
}

// Flex wheel: soft grey ring, five spokes, hex hub.
export function flexWheel(dia = 2.0, width = 0.5, material = M.lightRubber) {
  const R = dia / 2, w = width / 2, t = 0.2;
  const ringPts = [[R - t, -w], [R - 0.04, -w], [R, -w * 0.7], [R, w * 0.7], [R - 0.04, w], [R - t, w], [R - t, -w]].map(([r, z]) => new THREE.Vector2(r, z));
  const ring = shadow(new THREE.Mesh(new THREE.LatheGeometry(ringPts, 30), material));
  ring.rotation.x = Math.PI / 2;
  const g = new THREE.Group(); g.add(ring);
  const hub = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, width, 6), material)); hub.rotation.x = Math.PI / 2; g.add(hub);
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * Math.PI * 2;
    const s = shadow(new THREE.Mesh(new THREE.BoxGeometry(R - t - 0.2, 0.09, width * 0.8), material));
    s.position.set(Math.cos(a) * (R - t + 0.24) / 2, Math.sin(a) * (R - t + 0.24) / 2, 0); s.rotation.z = a; g.add(s);
  }
  return g;
}

// String pulley / small flanged wheel (red).
export function pulley(dia = 1.25, width = 0.3, material = M.redPlastic) {
  const R = dia / 2, w = width / 2;
  const pts = [[0.08, -w], [R, -w], [R, -w * 0.55], [R * 0.7, -w * 0.2], [R * 0.7, w * 0.2], [R, w * 0.55], [R, w], [0.08, w]].map(([r, z]) => new THREE.Vector2(r, z));
  const m = shadow(new THREE.Mesh(new THREE.LatheGeometry(pts, 28), material));
  m.rotation.x = Math.PI / 2;
  return m;
}

// Segmented intake roller along Z.
export function segmentedRoller(len, dia = 1.1, segments = 9) {
  const g = new THREE.Group();
  const core = rod(len, 0.25, M.shaft); core.rotation.set(Math.PI / 2, 0, 0); g.add(core);
  const segLen = len / segments;
  for (let i = 0; i < segments; i++) {
    const s = shadow(new THREE.Mesh(new THREE.CylinderGeometry(dia / 2, dia / 2, segLen * 0.74, 8), M.greyRubber));
    s.rotation.x = Math.PI / 2; s.position.z = -len / 2 + segLen * (i + 0.5); g.add(s);
  }
  return g;
}

// ---- electronics ----

function decal(w, h, draw) {
  const c = document.createElement('canvas'); c.width = 256; c.height = Math.round(256 * h / w);
  draw(c.getContext('2d'), c.width, c.height);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2 }));
}
const vexLogo = (w, color = '#d2232a') => decal(w, w * 0.4, (g, W, H) => { g.fillStyle = color; g.font = `italic 900 ${H * 0.95}px "Arial Black", Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('VEX', W / 2, H * 0.55); });
const M2 = {
  port: new THREE.MeshStandardMaterial({ color: 0x3a3d42, roughness: 0.5, metalness: 0.2 }),
  hole: new THREE.MeshStandardMaterial({ color: 0x050506, roughness: 0.9 }),             // the dark inside of a jack or vent
  ledGreen: new THREE.MeshStandardMaterial({ color: 0x35d06a, emissive: 0x1a9c45, emissiveIntensity: 0.8 }),
  ledRed: new THREE.MeshStandardMaterial({ color: 0xff3b30, emissive: 0xc01810, emissiveIntensity: 0.9 }),
  grey: new THREE.MeshStandardMaterial({ color: 0x2b2d31, roughness: 0.7, metalness: 0.05 }),
  bezel: new THREE.MeshStandardMaterial({ color: 0x55585e, roughness: 0.55 }),             // the Brain's grey top frame
  glass: new THREE.MeshStandardMaterial({ color: 0x050608, roughness: 0.06, metalness: 0 }),   // black glossy glass round the screen
  brass: new THREE.MeshStandardMaterial({ color: 0xc9a650, metalness: 0.9, roughness: 0.35 }),
};
function zDisc(dia, len, mat, seg = 28) { const m = shadow(new THREE.Mesh(new THREE.CylinderGeometry(dia / 2, dia / 2, len, seg), mat)); m.rotation.x = Math.PI / 2; return m; }
// a Phillips screw head lying in a face whose outward normal is +Z
function phillips(dia = 0.16) {
  const g = new THREE.Group(); g.add(zDisc(dia, 0.04, M.screw, 16));
  for (const [w, h] of [[dia * 0.7, 0.025], [0.025, dia * 0.7]]) { const x = solidBox(w, h, 0.02, M2.hole); x.position.z = 0.015; g.add(x); }
  return g;
}
// a row of numbered circles, as printed next to the Brain's ports
const portNumbers = (from, n, pitch) => decal(pitch * n, 0.22, (c, w, h) => {
  c.strokeStyle = c.fillStyle = '#e8eaed'; c.lineWidth = 2; c.font = `bold ${h * 0.42}px Arial`; c.textAlign = 'center'; c.textBaseline = 'middle';
  for (let i = 0; i < n; i++) { const x = (i + 0.5) * w / n; c.beginPath(); c.arc(x, h / 2, h * 0.36, 0, Math.PI * 2); c.stroke(); c.fillText(String(from + i), x, h / 2 + 1); }
});

// V5 Smart Motor (11 W): 2.82 x 2.26 in face, 1.30 in deep (slide 46 image79 shows the drive motors lying flat
// against the rails, about 1.3 in proud). Origin: on the shaft axis, at the mounting face. The shaft axis is Z, the
// body extends toward -Z and its long side runs toward +X. Matte textured housing, cooling fins down both long
// sides, a moulded seam near the mounting flange, four screws holding the back cover, the smart port in the far end.
export const MOTOR = { length: 2.82, width: 2.26, depth: 1.30, shaftFromEnd: 0.75 };
export function motor11W() {
  const g = new THREE.Group();
  const { length: L, width: T, depth: Dp, shaftFromEnd: sx } = MOTOR;
  const cx = L / 2 - sx;
  const foot = solidBox(L, T, 0.14, M.blackPlastic, 0.06); foot.position.set(cx, 0, -0.07); g.add(foot);            // mounting flange
  const body = solidBox(L - 0.1, T - 0.1, Dp - 0.44, M.motorBlack, 0.22); body.position.set(cx, 0, -0.14 - (Dp - 0.44) / 2); g.add(body);
  const seam = solidBox(L - 0.07, T - 0.07, 0.035, M2.hole, 0.03); seam.position.set(cx, 0, -0.34); g.add(seam);
  const cap = solidBox(L, T, 0.3, M.motorBlack, 0.14); cap.position.set(cx, 0, -Dp + 0.15); g.add(cap);            // back cover
  const back = -Dp - 0.004;
  // cooling fins: dark slots between ribs, down both long sides, toward the end away from the port
  for (const s of [-1, 1]) for (let i = 0; i < 9; i++) {
    const slot = solidBox(0.06, 0.03, Dp - 0.62, M2.hole); slot.position.set(-sx + 0.32 + i * 0.13, s * (T / 2 - 0.04), -0.2 - (Dp - 0.62) / 2 - 0.05); g.add(slot);
  }
  // gear-cartridge end: round boss and the red direction ring
  const boss = zDisc(1.15, 0.05, M2.grey); boss.position.set(0, 0, -Dp - 0.015); g.add(boss);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.035, 8, 28), M.redPlastic); ring.position.set(0, 0, -Dp - 0.04); g.add(ring);
  for (const [w, h] of [[0.22, 0.05], [0.05, 0.22]]) { const p = solidBox(w, h, 0.02, M.redPlastic); p.position.set(0, 0, -Dp - 0.045); g.add(p); }
  const logo = vexLogo(1.0, '#4a4b50'); logo.rotation.y = Math.PI; logo.position.set(cx + 0.6, 0.72, back - 0.004); g.add(logo);   // moulded in, tone on tone
  for (const [x, y] of [[-sx + 0.2, T / 2 - 0.2], [-sx + 0.2, -T / 2 + 0.2], [L - sx - 0.2, T / 2 - 0.2], [L - sx - 0.2, -T / 2 + 0.2]]) {
    const sc = phillips(); sc.rotation.y = Math.PI; sc.position.set(x, y, back); g.add(sc);
  }
  // smart port in the far end: a dark jack in a raised frame, its red light beside it
  const frame = solidBox(0.05, 0.62, 0.5, M2.grey, 0.02); frame.position.set(L - sx, 0, -Dp / 2); g.add(frame);
  const port = solidBox(0.06, 0.42, 0.3, M2.hole); port.position.set(L - sx + 0.005, 0, -Dp / 2); g.add(port);
  const led = solidBox(0.05, 0.1, 0.06, M2.ledRed); led.position.set(L - sx + 0.01, 0.42, -Dp / 2); g.add(led);
  // output socket on the mounting face, with the two brass mounting inserts
  const sock = zDisc(0.6, 0.05, M2.grey); g.add(sock);
  for (const x of [0.95, 1.55]) { const ins = zDisc(0.2, 0.06, M2.brass, 14); ins.position.set(x - sx, 0, 0.0); g.add(ins); }
  g.userData.part = 'motor'; g.userData.box = new THREE.Box3(new THREE.Vector3(-sx, -T / 2, -Dp), new THREE.Vector3(L - sx, T / 2, 0));
  return g;
}// The claw motors are drawn with the same body: the rear photo shows full-size motors there (see ACCURACY_REPORT).
export const motor55W = motor11W;

// V5 Robot Brain: 5.5 x 4.0 x 1.3 in. Origin at the centre, screen on +Z, long side along X. Black body under a grey
// top frame; the screen sits in black gloss glass; the smart port jacks open out of the two long sides in groups of
// five with their numbers printed on the frame; port 21, USB and the card slot are in the right end.
export function brain() {
  const g = new THREE.Group();
  const W = 5.5, H = 4.0, T = 1.3, top = T / 2;
  const back = solidBox(W, H, T - 0.25, M.motorBlack, 0.25); back.position.z = -0.125; g.add(back);
  const bezel = solidBox(W - 0.04, H - 0.04, 0.25, M2.bezel, 0.12); bezel.position.z = top - 0.125; g.add(bezel);
  const glass = solidBox(4.15, 2.6, 0.02, M2.glass); glass.position.set(-0.45, 0.15, top + 0.004); g.add(glass);
  const scr = decal(3.75, 2.15, (c, w, h) => {
    c.fillStyle = '#0b1220'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#1b2538'; c.fillRect(0, 0, w, h * 0.16);
    c.fillStyle = '#e8ecf2'; c.font = `bold ${h * 0.1}px Arial`; c.textBaseline = 'middle'; c.fillText('47874R  BATMAN', w * 0.04, h * 0.085);
    const cols = ['#2f80ed', '#27ae60', '#eb5757', '#f2c94c', '#9b51e0', '#56ccf2'];
    for (let i = 0; i < 6; i++) { c.fillStyle = cols[i]; c.beginPath(); c.roundRect(w * (0.07 + (i % 3) * 0.31), h * (0.27 + Math.floor(i / 3) * 0.36), w * 0.24, h * 0.27, 10); c.fill(); }
  });
  scr.material.emissive = new THREE.Color(0xffffff); scr.material.emissiveMap = scr.material.map; scr.material.emissiveIntensity = 0.35; scr.material.roughness = 0.05;
  scr.position.set(-0.45, 0.15, top + 0.016); g.add(scr);
  const logo = vexLogo(0.7, '#d2232a'); logo.position.set(2.1, 1.55, top + 0.004); g.add(logo);
  // power button: a grey disc with the power sign
  const btn = zDisc(0.5, 0.06, M2.grey); btn.position.set(2.1, -0.25, top + 0.02); g.add(btn);
  const sign = decal(0.36, 0.36, (c, w, h) => { c.strokeStyle = '#e8eaed'; c.lineWidth = w * 0.09; c.lineCap = 'round'; c.beginPath(); c.arc(w / 2, h / 2, w * 0.3, -Math.PI * 0.3, Math.PI * 1.3); c.stroke(); c.beginPath(); c.moveTo(w / 2, h * 0.12); c.lineTo(w / 2, h * 0.45); c.stroke(); });
  sign.position.set(2.1, -0.25, top + 0.052); g.add(sign);
  // smart ports: 1-10 along the bottom edge, 11-20 along the top edge, each a dark jack in the side wall
  const pitch = 0.42;
  for (const [s, from] of [[-1, 1], [1, 11]]) for (let k = 0; k < 2; k++) {
    const x0 = -2.25 + k * 2.3;
    for (let i = 0; i < 5; i++) { const p = solidBox(0.32, 0.04, 0.28, M2.hole); p.position.set(x0 + i * pitch, s * (H / 2 + 0.002), -0.15); g.add(p); }
    const nums = portNumbers(from + k * 5, 5, pitch); nums.position.set(x0 + 2 * pitch, s * (H / 2 - 0.2), top + 0.002); g.add(nums);
  }
  // right end: port 21, USB, card slot; 8 three-wire ports along the left end
  for (const [y, w, h] of [[0.9, 0.32, 0.28], [0.2, 0.24, 0.1], [-0.3, 0.4, 0.06]]) { const p = solidBox(0.04, w, h, M2.hole); p.position.set(W / 2 + 0.002, y, -0.15); g.add(p); }
  for (let i = 0; i < 8; i++) { const p = solidBox(0.04, 0.3, 0.12, M2.hole); p.position.set(-W / 2 - 0.002, -1.4 + i * 0.4, -0.15); g.add(p); }
  g.userData.part = 'brain'; g.userData.box = new THREE.Box3(new THREE.Vector3(-W / 2, -H / 2, -T / 2), new THREE.Vector3(W / 2, H / 2, T / 2));
  return g;
}

// V5 Robot Battery: about 6.5 x 1.9 x 1.3 in in the side photo. Origin at the centre, long side along X, top on +Z.
// Matte black: a lower section with the white VEX logo, a raised section toward the connector end with the
// charge button and four lights, and in the end face the three-pin power plug and the round charging jack.
export function battery() {
  const g = new THREE.Group();
  const L = 6.5, H = 1.9, T = 1.3, low = 0.22, rise = 3.9;
  const base = solidBox(L, H, T - low, M.motorBlack, 0.28); base.position.z = -low / 2; g.add(base);
  const raised = solidBox(rise, H - 0.04, T, M.motorBlack, 0.28); raised.position.x = L / 2 - rise / 2; g.add(raised);
  const logo = vexLogo(0.95, '#eef0f2'); logo.position.set(-L / 2 + 1.25, 0, T / 2 - low + 0.004); g.add(logo);
  for (let i = 0; i < 4; i++) { const l = zDisc(0.07, 0.02, i < 3 ? M2.ledGreen : M2.grey, 10); l.position.set(L / 2 - 1.55 + i * 0.16, -0.45, T / 2 + 0.006); g.add(l); }
  const btn = zDisc(0.18, 0.03, M2.grey, 16); btn.position.set(L / 2 - 1.85, -0.45, T / 2 + 0.01); g.add(btn);
  // end face: three-pin plug and round charging jack
  const plug = solidBox(0.04, 0.7, 0.32, M2.hole); plug.position.set(L / 2 + 0.002, -0.35, -0.15); g.add(plug);
  for (let i = 0; i < 3; i++) { const pin = solidBox(0.05, 0.1, 0.12, M.screw); pin.position.set(L / 2 + 0.004, -0.6 + i * 0.25, -0.15); g.add(pin); }
  const jack = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.04, 20), M2.hole); jack.rotation.z = Math.PI / 2; jack.position.set(L / 2 + 0.002, 0.5, -0.1); g.add(jack);
  const jackPin = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.06, 10), M.screw); jackPin.rotation.z = Math.PI / 2; jackPin.position.set(L / 2 + 0.004, 0.5, -0.1); g.add(jackPin);
  g.userData.part = 'battery'; g.userData.box = new THREE.Box3(new THREE.Vector3(-L / 2, -H / 2, -T / 2), new THREE.Vector3(L / 2, H / 2, T / 2));
  return g;
}

// V5 Robot Radio: about 2.4 x 1.5 x 0.75 in. Origin at the centre, face on +Z.
export function radio() {
  const g = new THREE.Group();
  const W = 2.4, H = 1.5, T = 0.75;
  g.add(solidBox(W, H, T, M.motorBlack, 0.18));
  const hump = solidBox(W - 0.5, H - 0.4, 0.14, M.blackPlastic, 0.07); hump.position.z = T / 2 + 0.03; g.add(hump);
  const logo = vexLogo(0.9); logo.position.set(-0.3, 0, T / 2 + 0.105); g.add(logo);
  const led = zDisc(0.2, 0.05, M2.ledGreen, 14); led.position.set(0.75, 0, T / 2 + 0.09); g.add(led);
  const port = solidBox(0.5, 0.08, 0.4, M2.port); port.position.set(0, -H / 2 + 0.02, 0); g.add(port);
  g.userData.part = 'radio'; g.userData.box = new THREE.Box3(new THREE.Vector3(-W / 2, -H / 2, -T / 2), new THREE.Vector3(W / 2, H / 2, T / 2 + 0.1));
  return g;
}

// Chain between two sprocket centres that can be re-posed when one end moves with a mechanism.
export function liveChain(r = 0.45, z = 0, material = M.chain) {
  const g = new THREE.Group();
  const runs = [0, 1].map(() => { const m = shadow(new THREE.Mesh(new THREE.BoxGeometry(1, 0.11, 0.22), material)); g.add(m); return m; });
  const rings = [0, 1].map(() => { const m = shadow(new THREE.Mesh(new THREE.TorusGeometry(r, 0.07, 6, 20), material)); m.scale.z = 1.6; g.add(m); return m; });
  g.userData.set = (a, b) => {
    const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy), ang = Math.atan2(dy, dx);
    runs.forEach((m, i) => { const s = i ? 1 : -1; m.position.set((a.x + b.x) / 2 - Math.sin(ang) * r * s, (a.y + b.y) / 2 + Math.cos(ang) * r * s, z); m.rotation.z = ang; m.scale.x = len; });
    rings[0].position.set(a.x, a.y, z); rings[1].position.set(b.x, b.y, z);
  };
  return g;
}
// Chain loop around two sprocket centres in the XY plane (visual only).
export function chainLoop(a, b, r = 0.45, z = 0, material = M.chain) {
  const g = new THREE.Group();
  const d = new THREE.Vector2(b.x - a.x, b.y - a.y); const len = d.length(); const ang = Math.atan2(d.y, d.x);
  for (const s of [-1, 1]) {
    const run = shadow(new THREE.Mesh(new THREE.BoxGeometry(len, 0.11, 0.22), material));
    run.position.set((a.x + b.x) / 2 - Math.sin(ang) * r * s, (a.y + b.y) / 2 + Math.cos(ang) * r * s, z); run.rotation.z = ang; g.add(run);
  }
  for (const p of [a, b]) {
    const ring = shadow(new THREE.Mesh(new THREE.TorusGeometry(r, 0.07, 6, 20), material));
    ring.scale.z = 1.6; ring.position.set(p.x, p.y, z); g.add(ring);
  }
  return g;
}

export function screwHead() {
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), M.screw);
  m.scale.y = 0.6; return m;
}
