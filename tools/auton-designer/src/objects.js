// Game objects and field elements, built from the manual dimensions in field-data.js. Units: inches, +Y up.
import * as THREE from 'three';
import { M, goalMaterial, pinMaterial, tagTexture, plinthTexture } from './materials.js';
import { PIN_DIMS as P, CUP_DIMS as C, GOAL_DIMS as G, TOGGLE_DIMS as T, LOADER_DIMS as L } from './field-data.js';

const shadow = (m) => { m.castShadow = true; m.receiveShadow = true; return m; };
const V2 = (r, y) => new THREE.Vector2(r, y);

// ---------- Pin (p132) ----------
// Profile of one Pin Half from the tip (y = 0) to the middle of the flange.
export function pinHalfProfile() {
  const rt = P.tipDiameter / 2, rs = P.shoulderDiameter / 2, rf = P.flangeDiameter / 2;
  const mid = P.height / 2;
  return [V2(0, 0), V2(rt - 0.05, 0), V2(rt, 0.05), V2(rt, P.tipCylinder), V2(rs, P.halfHeight), V2(rf - 0.07, P.halfHeight + 0.05), V2(rf, P.halfHeight + 0.13), V2(rf, mid)];
}
// The flange is a rounded hexagon on p132: 3.16 across corners, 3.02 across flats. Flatten the lathe there.
function hexFlange(geo) {
  const pos = geo.attributes.position, rf = P.flangeDiameter / 2, flat = P.flangeAcrossFlats / 2, sixth = Math.PI / 3;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), r = Math.hypot(x, z);
    if (r < rf - 0.2) continue;
    const a = Math.atan2(z, x), phi = ((a % sixth) + sixth) % sixth - sixth / 2;
    const k = Math.min(1, (flat / Math.cos(phi)) / rf) * (r / rf);
    pos.setX(i, Math.cos(a) * rf * k); pos.setZ(i, Math.sin(a) * rf * k);
  }
  geo.computeVertexNormals();
  return geo;
}
const pinGeoBottom = hexFlange(new THREE.LatheGeometry(pinHalfProfile(), 48));
const pinGeoTop = hexFlange(new THREE.LatheGeometry(pinHalfProfile().map((p) => V2(p.x, P.height - p.y)).reverse(), 48));
const pinRecess = new THREE.CircleGeometry(P.tipDiameter / 2 - 0.16, 6);
const pinRecessMat = new THREE.MeshStandardMaterial({ color: 0x15161a, roughness: 0.9 });
const pinRib = new THREE.BoxGeometry(0.06, P.halfHeight - P.tipCylinder - 0.1, 0.06);

// colors = [bottomHalf, topHalf]. Origin at the bottom tip, axis +Y.
export function makePin(colors) {
  const g = new THREE.Group();
  const b = shadow(new THREE.Mesh(pinGeoBottom, pinMaterial(colors[0])));
  const t = shadow(new THREE.Mesh(pinGeoTop, pinMaterial(colors[1])));
  g.add(b, t);
  // six shallow ribs per half, as on the manual drawing
  const rt = P.tipDiameter / 2, rs = P.shoulderDiameter / 2;
  const lean = Math.atan2(rs - rt, P.halfHeight - P.tipCylinder);
  for (let half = 0; half < 2; half++) for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI * 2;
    const rib = new THREE.Mesh(pinRib, pinMaterial(colors[half]));
    const yMid = (P.tipCylinder + P.halfHeight) / 2, rMid = (rt + rs) / 2 + 0.01;
    const holder = new THREE.Group();
    rib.rotation.z = -lean; rib.position.set(rMid, yMid, 0);
    holder.add(rib); holder.rotation.y = a;
    if (half === 1) { holder.rotation.x = Math.PI; holder.position.y = P.height; }
    g.add(holder);
  }
  for (const [y, rx] of [[-0.004, Math.PI / 2], [P.height + 0.004, -Math.PI / 2]]) { const c = new THREE.Mesh(pinRecess, pinRecessMat); c.rotation.x = rx; c.position.y = y; g.add(c); }
  g.userData = { kind: 'pin', colors };
  return g;
}

// ---------- Cup (p133) ----------
function cupHalfProfile() {
  const rr = C.rimDiameter / 2, rw = C.waistDiameter / 2, h = C.height / 2;
  return [V2(rr, 0), V2(rr, 0.1), V2(rr - 0.1, 0.2), V2(rw, h)];
}
const cupGeoBottom = new THREE.LatheGeometry(cupHalfProfile(), 40);
const cupGeoTop = new THREE.LatheGeometry(cupHalfProfile().map((p) => V2(p.x, C.height - p.y)).reverse(), 40);
const cupRim = new THREE.TorusGeometry(C.rimDiameter / 2 - 0.03, 0.035, 8, 40);
const cupWaist = new THREE.CylinderGeometry(C.waistDiameter / 2, C.waistDiameter / 2, 0.06, 32);

// up = 'gray' (gray half on top) or 'clear'. Origin at the bottom rim centre.
export function makeCup(up = 'gray') {
  const g = new THREE.Group();
  const topMat = up === 'gray' ? M.cupGray : M.cupClear, botMat = up === 'gray' ? M.cupClear : M.cupGray;
  const b = shadow(new THREE.Mesh(cupGeoBottom, botMat));
  const t = shadow(new THREE.Mesh(cupGeoTop, topMat));
  if (botMat === M.cupClear) b.renderOrder = 2; if (topMat === M.cupClear) t.renderOrder = 2;
  g.add(b, t);
  for (const [y, mat] of [[0.035, botMat], [C.height - 0.035, topMat]]) {
    const r = new THREE.Mesh(cupRim, mat === M.cupClear ? M.nylon : M.cupGray); r.rotation.x = Math.PI / 2; r.position.y = y; g.add(r);
  }
  const w = shadow(new THREE.Mesh(cupWaist, M.cupGray)); w.position.y = C.height / 2; g.add(w);
  g.userData = { kind: 'cup', up };
  return g;
}

// ---------- Goal (p134) ----------
// Square with chamfered corners: `flats` across flats, corners cut at `corner` from the centre.
function chamferedSquare(flats, corner) {
  const h = flats / 2, k = corner * Math.SQRT2 - h;
  return [[h, -k], [h, k], [k, h], [-k, h], [-h, k], [-h, -k], [-k, -h], [k, -h]];
}
function loft(polyA, yA, polyB, yB) {
  const pos = [];
  const n = polyA.length;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const a0 = [polyA[i][0], yA, -polyA[i][1]], a1 = [polyA[j][0], yA, -polyA[j][1]];
    const b0 = [polyB[i][0], yB, -polyB[i][1]], b1 = [polyB[j][0], yB, -polyB[j][1]];
    pos.push(...a0, ...a1, ...b1, ...a0, ...b1, ...b0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}
function capRing(poly, y, holeR) {
  const s = new THREE.Shape(poly.map(([x, z]) => new THREE.Vector2(x, z)));
  if (holeR > 0) { const h = new THREE.Path(); h.absarc(0, 0, holeR, 0, Math.PI * 2, true); s.holes.push(h); }
  const g = new THREE.ShapeGeometry(s, 32);
  g.rotateX(-Math.PI / 2); g.translate(0, y, 0);
  return g;
}

export function goalHeight(type) { return type === 'tall' ? G.tallHeight : type === 'neutral' ? G.neutralHeight : G.allianceHeight; }

export function makeGoal(type, color, tagId = 0) {
  const g = new THREE.Group();
  const mat = goalMaterial(color);
  const plinth = type === 'tall' ? G.tallPlinth : type === 'neutral' ? G.neutralPlinth : 0;
  const base = chamferedSquare(G.baseAcrossFlats, G.cornerRadius);
  const scale = G.topAcrossFlats / G.baseAcrossFlats;
  const top = base.map(([x, z]) => [x * scale, z * scale]);
  const H = plinth + G.capHeight;
  if (plinth > 0) {
    g.add(shadow(new THREE.Mesh(loft(base, 0, base, plinth), mat)));
    const decalMat = new THREE.MeshStandardMaterial({ map: plinthTexture, roughness: 0.55 });
    for (let i = 0; i < 4; i++) {
      const d = new THREE.Mesh(new THREE.PlaneGeometry(3.4, plinth - 0.2), decalMat);
      d.position.set(0, plinth / 2, G.baseAcrossFlats / 2 + 0.01);
      const h = new THREE.Group(); h.add(d); h.rotation.y = i * Math.PI / 2; g.add(h);
    }
  }
  g.add(shadow(new THREE.Mesh(loft(base, plinth, base, plinth + G.baseLip), mat)));
  g.add(shadow(new THREE.Mesh(loft(base, plinth + G.baseLip, top, H), mat)));
  g.add(shadow(new THREE.Mesh(capRing(top, H, G.dipRimDiameter / 2), mat)));
  // The dip a Pin Half drops into (p134 top view): a stepped rim, then a funnel in the Goal's own colour that
  // narrows to a small open hole. It used to be drawn as a straight black hole 2.37 across, which looked like a
  // black disc painted on the top (user, 2026-11-23: "the goals have a dip where the pins fall into, not a
  // black circle").
  const depth = Math.min(3.0, H - 0.1);
  const rRim = G.dipRimDiameter / 2, rMouth = G.holeDiameter / 2, rHole = G.centreHoleDiameter / 2 + 0.02;
  const dipProfile = [
    V2(rRim, H), V2(rRim - 0.08, H - G.dipRimDrop * 0.45), V2(rMouth + 0.1, H - G.dipRimDrop * 0.55), V2(rMouth, H - G.dipRimDrop),
    V2(rHole, H - G.dipDepth), V2(rHole, H - depth),
  ];
  const dipMat = mat.clone(); dipMat.side = THREE.DoubleSide;
  const dip = new THREE.Mesh(new THREE.LatheGeometry(dipProfile, 48), dipMat); dip.receiveShadow = true; g.add(dip);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(rHole, 32), M.goalHole);
  floor.rotation.x = -Math.PI / 2; floor.position.y = H - depth + 0.01; g.add(floor);
  // AprilTag panels on the four main faces, centred 1.49 in above the cap base
  const tagMat = new THREE.MeshStandardMaterial({ map: tagTexture(tagId), roughness: 0.6 });
  const run = (G.baseAcrossFlats - G.topAcrossFlats) / 2, rise = G.capHeight - G.baseLip;
  const tilt = Math.atan2(run, rise);
  const f = (G.tagCentreHeight - G.baseLip) / rise;
  for (let i = 0; i < 4; i++) {
    const tag = new THREE.Mesh(new THREE.PlaneGeometry(1.25, 1.25), tagMat);
    tag.position.set(0, plinth + G.tagCentreHeight, G.baseAcrossFlats / 2 - run * f + 0.02);
    tag.rotation.x = -tilt;
    const h = new THREE.Group(); h.add(tag); h.rotation.y = i * Math.PI / 2; g.add(h);
  }
  g.userData = { kind: 'goal', type, color, height: H, boreDepth: depth };
  return g;
}

// ---------- Toggle (p135, p142) ----------
// Built along +X, rotation axis through the origin. Face order going round the triangle: yellow, red, blue.
// state 0: yellow faces +Z-and-up, red faces -Z-and-up, blue is down. setState() turns it in 120 degree steps.
export function makeToggle() {
  const g = new THREE.Group();
  const rotor = new THREE.Group(); g.add(rotor);
  // Rounded-corner triangle: flat faces 2.05 wide, 2.03 from a face to the opposite (rounded) vertex.
  // Solving those two numbers gives side 2.49 and corner radius 0.13, i.e. face 0.72 from the centre.
  const apothem = 0.72, circum = 1.44;
  const core = new THREE.CylinderGeometry(circum * 0.9, circum * 0.9, T.length, 3, 1, false, Math.PI / 2);
  core.rotateZ(Math.PI / 2);
  rotor.add(shadow(new THREE.Mesh(core, M.blackPlastic)));
  // Face normals in the Y-Z plane, angle measured from +Z toward +Y.
  const faces = [{ color: M.pinYellow, a: 30 }, { color: M.pinRed, a: 150 }, { color: M.pinBlue, a: 270 }];
  for (const f of faces) {
    const a = THREE.MathUtils.degToRad(f.a);
    const plate = shadow(new THREE.Mesh(new THREE.BoxGeometry(T.length - 0.5, 0.06, T.faceWidth), f.color));
    plate.position.set(0, Math.sin(a) * apothem, Math.cos(a) * apothem);
    plate.rotation.x = Math.PI / 2 - a;
    rotor.add(plate);
  }
  for (const s of [-1, 1]) {
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(circum * 0.92, circum * 0.92, 0.25, 3, 1, false, Math.PI / 2), M.blackPlastic);
    cap.rotation.z = Math.PI / 2; cap.position.x = s * (T.length / 2 - 0.12); rotor.add(cap);
  }
  const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, T.length + 1.0, 12), M.blackPlastic); axle.rotation.z = Math.PI / 2; g.add(axle);
  g.userData = { kind: 'toggle', rotor, state: 0 };
  g.setState = (s) => { g.userData.state = ((s % 3) + 3) % 3; rotor.rotation.x = g.userData.state * (Math.PI * 2 / 3); };
  // which colour faces +Z-and-up for each state: turning +120 deg about X brings blue (bottom) to the -Z side
  g.colorFacing = (inwardIsPlusZ = true) => {
    const order = inwardIsPlusZ ? ['yellow', 'red', 'blue'] : ['red', 'blue', 'yellow'];
    return order[g.userData.state];
  };
  return g;
}

// ---------- Loader (p136) ----------
// Built against a wall at the origin: wall plane is Z = 0, the Loader reaches +Z into the field.
export function makeLoader(color) {
  const g = new THREE.Group();
  const trim = color === 'red' ? M.tapeRed : M.tapeBlue;
  const wWall = L.width / 2, wFar = 1.3, d = L.depthIntoField;
  const outline = [[-wWall, 0], [wWall, 0], [wFar, d], [-wFar, d]];
  const wallPlane = (a, b, y0, y1, mat) => {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(len, y1 - y0), mat);
    m.position.set((a[0] + b[0]) / 2, (y0 + y1) / 2, (a[1] + b[1]) / 2);
    m.rotation.y = -Math.atan2(b[1] - a[1], b[0] - a[0]);
    return m;
  };
  const z0 = L.openingAboveFloor, z1 = L.heightLowered;
  // The clear tube slides up: lowered it spans 3.25-14.37 in, raised 11.85-22.97 in (p136). Drive Team Members
  // may raise and lower it (SG11 a) and Match Loads come out of its bottom opening (SG11 d).
  // Below the tube, each side wall runs on down to the floor as a narrow leg beside the wall (p136, 3D view and
  // the coloured strips either side of the opening in the front view); the legs go up with the tube. The field
  // side is open below 3.25 in. What stays put is a dark back plate on the wall and the two rails the tube
  // slides on. Leg depth, rail height and plate width are scaled from the drawing, not dimensioned (F7).
  const legDepth = 1.5, legFoot = 0.45, railH = 12.6;
  const slide = new THREE.Group(); g.add(slide);
  for (let i = 0; i < 4; i++) {
    const a = outline[i], b = outline[(i + 1) % 4];
    const clear = wallPlane(a, b, z0, z1, M.loaderClear); clear.renderOrder = 2; slide.add(clear);
    slide.add(wallPlane(a, b, z1 - 1.1, z1, trim));
    slide.add(wallPlane(a, b, z0, z0 + 0.9, trim));
  }
  for (const s of [-1, 1]) {
    // leg in the plane of the side wall: full depth at the tube, tapering to a foot at the floor
    const sh = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(legFoot, 0), new THREE.Vector2(legDepth, z0), new THREE.Vector2(0, z0)]);
    const leg = shadow(new THREE.Mesh(new THREE.ShapeGeometry(sh), trim));
    leg.material = trim.clone(); leg.material.side = THREE.DoubleSide;
    leg.position.set(s * wWall, 0, 0); leg.rotation.y = -Math.atan2(d, s * (wFar - wWall)); slide.add(leg);
  }
  g.setRaise = (f) => { g.userData.raise = THREE.MathUtils.clamp(f, 0, 1); slide.position.y = g.userData.raise * (L.raisedBottom - z0); };
  const back = shadow(new THREE.Mesh(new THREE.PlaneGeometry(wWall * 2 - 0.4, L.raisedBottom), M.goalHole));
  back.position.set(0, L.raisedBottom / 2, 0.03); g.add(back);
  for (const s of [-1, 1]) {
    const rail = shadow(new THREE.Mesh(new THREE.BoxGeometry(0.18, railH, 0.5), M.blackPlastic));
    rail.position.set(s * (wWall + 0.05), railH / 2, 0.3); g.add(rail);
  }
  // drop: middle of the raised bottom opening. solid: what the physics needs to build the same shape.
  g.userData = { kind: 'loader', color, raise: 0, drop: new THREE.Vector3(0, L.raisedBottom, d / 2),
    solid: { outline, z0, z1, lift: L.raisedBottom - z0, legDepth: (legDepth + legFoot) / 2, railH, rails: [-1, 1].map((s) => [s * (wWall + 0.05), 0.3]) } };
  return g;
}
