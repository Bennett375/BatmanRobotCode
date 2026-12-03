// Robot One, built from robot-config.js. Units: inches.
// Local frame of the returned group: +X forward (intake end), +Y up, +Z robot-right. Origin on the floor under
// the centre of the drivetrain rails.
import * as THREE from 'three';
import { OBB } from 'three/addons/math/OBB.js';
import { M, batLogoTexture } from './materials.js';
import * as P from './vexparts.js';
import { ROBOT as R } from './robot-config.js';
import { makePin, makeCup } from './objects.js';
import { PIN_DIMS, CUP_DIMS } from './field-data.js';

const deg = THREE.MathUtils.degToRad;
const shadow = (m) => { m.castShadow = true; m.receiveShadow = true; return m; };
const put = (o, x, y, z) => { o.position.set(x, y, z); return o; };
// soft: drawn, but given no collision shape of its own (see solids() at the bottom)
const soft = (o) => { o.userData.soft = true; return o; };
// cylinder along Z
function zCyl(len, dia, mat, seg = 16) { const m = shadow(new THREE.Mesh(new THREE.CylinderGeometry(dia / 2, dia / 2, len, seg), mat)); m.rotation.x = Math.PI / 2; return m; }
function vertChannel(len, flangesTowardMinusZ, opts) { const c = P.cChannel(len, opts); c.rotation.set(0, flangesTowardMinusZ ? Math.PI : 0, Math.PI / 2); return c; }
function zChannel(len, opts, kind = 'c') { const c = kind === 'l' ? P.lChannel(len, opts) : P.cChannel(len, opts); const h = new THREE.Group(); h.add(c); c.rotation.y = Math.PI / 2; return h; }
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const edgeMat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55 });
function edged(mesh, angle = 25) { mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry, angle), edgeMat)); return mesh; }
const box3 = (x0, y0, z0, x1, y1, z1) => new THREE.Box3(V(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1)), V(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1)));

// Path a Pin or Cup follows through the robot, in robot-local (x forward, y up): in at the intake mouth, over the
// lower rollers, under the lift cross-members and into the claw rollers at the back.
export function intakePath(seat) {
  const I = R.intake;
  const mouthY = (I.floorRollerZ.value + I.floorRollerDiameter.value / 2 + I.upperRollerZ.value - I.flexWheelDiameter.value / 2) / 2;
  return [V(9.6, 1.6, 0), V(I.upperRollerX.value, mouthY, 0), V(4.6, 3.6, 0), V(1.7, seat.y, 0), V(seat.x, seat.y, 0)];
}

export function buildRobot() {
  const robot = new THREE.Group();
  robot.name = 'robot-one';
  const spin = { driveL: [], driveR: [], gearsL: [], gearsR: [], clawTop: [], clawBottom: [], intake: [] };
  const parts = [];     // { name, obj, box } volumes used by the overlap check

  const C = R.chassis, D = R.drivetrain, L = R.lift, K = R.claw, I = R.intake, X = R.extras;
  const half = C.railLength.value / 2;                 // 7.5
  const wOut = C.outerWidth.value / 2;                 // 6.25
  const zInner = wOut - C.podInnerRailOffset.value;    // 3.75
  const axleY = C.axleHeight.value;
  const railY = axleY - C.railCentreBelowAxle.value;   // rail centre; the axles run in the upper hole row
  const trackZ = D.trackWidth.value / 2;               // 5.25

  // Motor on a left-right shaft. (x, y) = shaft, zFace = mounting face, out = +1/-1 the way the body sticks out,
  // angle = direction of the long side of the body, degrees from +X toward +Y.
  function mountMotor(parent, x, y, zFace, out, angle, name) {
    const w = new THREE.Group(), m = P.motor11W();
    if (out > 0) m.rotation.x = Math.PI;
    w.add(m); w.position.set(x, y, zFace); w.rotation.z = deg(angle);
    parent.add(w); parts.push({ name, obj: m, box: m.userData.box });
    return w;
  }

  // ---------------- chassis ----------------
  const chassis = new THREE.Group(); robot.add(chassis);
  for (const s of [-1, 1]) {
    const outer = P.cChannel(C.railLength.value); put(outer, 0, railY, s * wOut); outer.rotation.x = s > 0 ? Math.PI : 0; chassis.add(outer);
    const inner = P.cChannel(C.railLength.value); put(inner, 0, railY, s * zInner); inner.rotation.x = s > 0 ? 0 : Math.PI; chassis.add(inner);
    // screw heads along the outer rail, as in the side photo
    for (const x of [-6.75, -5.75, -3.25, -2.25, -0.75, 2.75, 3.25, 6.25]) { const sc = P.screwHead(); put(sc, x, railY - 0.25, s * (wOut + 0.01)); sc.rotation.x = s * Math.PI / 2; chassis.add(sc); }
    // Each pod is closed by a short cap at both ends (slide 98 image166 and image175). The middle is OPEN at the
    // back so a Goal can pass between the pods under the claw, and open at the front for the intake.
    const capLen = C.podInnerRailOffset.value + 0.5;
    for (const e of [-1, 1]) { const cap = zChannel(capLen); put(cap, e * half, railY, s * (wOut - capLen / 2)); if (e > 0) cap.rotation.y = Math.PI; chassis.add(cap); }
    const sideName = s < 0 ? 'left' : 'right';
    parts.push({ name: sideName + ' pod rails', obj: robot, box: box3(-half, railY - 0.5, s * zInner, half, railY + 0.5, s * wOut) });
    for (const x of [D.frontOmniX.value, D.tractionX.value, D.rearOmniX.value]) parts.push({ name: sideName + ' pod wheel at x=' + x, obj: robot, box: box3(x - 1.0, 0, s * (trackZ - 0.55), x + 1.0, D.wheelDiameter.value, s * (trackZ + 0.55)) });
  }
  // cross members: one under the tower, one slung under the rails mid-way, and a flat bar at the front
  const rearBrace = zChannel(zInner * 2 + 0.5); put(rearBrace, C.rearBraceX.value, C.rearBraceZ.value, 0); chassis.add(rearBrace);
  for (const s of [-1, 1]) chassis.add(P.channelBetween(V(C.rearBraceX.value, C.rearBraceZ.value, s * (zInner + 0.1)), V(C.rearBraceX.value, railY + 0.5, s * (zInner + 0.1)), { web: 0.5 }, V(0, 0, s), 'plate'));
  // ---------------- goal aligner ----------------
  // At the bottom of the robot, between the back ends of the drive pods (user, 2026-11-23: "the aligner is at
  // the bottom of the robot", "so it fits exactly on the goals"). It is a low strip bent to the outline of a
  // Goal's base (p134: 5.61 across flats, corners cut 3.22 from the centre) and open to the rear, with the two
  // ends flared so a Goal a little off-centre is guided in. Backed onto a Goal until it stops, the Goal's axis
  // is directly under a Pin held with the claw at 90 degrees, so what is let go drops straight onto it.
  // It rides at the height of the base lip (0.39 in), which every Goal has at the floor.
  // None of the photos shows this part: its position, height and strip size are assumed (ASSUMPTIONS.md A46).
  {
    const G = { half: 5.61 / 2, corner: 3.22, slack: 0.06, y0: 0.08, y1: 0.36, thick: 0.19 };
    const slick = (m) => { m.userData.slick = true; return m; };     // smooth strip: a Goal slides along it instead of binding
    const seatX = K.pivotX.value - K.pinAxisFromPivot.value;          // x of a Pin held upright (claw at 90): -8.45
    const h = G.half + G.slack, cut = G.corner * Math.SQRT2 + G.slack * Math.SQRT2 - h;      // where a cut corner meets a flat
    const strip = (a, b, mat = M.aluminium) => {                      // a strip standing on the outside of the line a -> b
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]), ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
      const m = shadow(new THREE.Mesh(new THREE.BoxGeometry(len, G.y1 - G.y0, G.thick), mat));
      m.rotation.y = -ang;
      const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
      let nx = -Math.sin(ang), nz = Math.cos(ang);                     // across the strip; pick the side away from the Goal's axis
      if (nx * (mx - seatX) + nz * mz < 0) { nx = -nx; nz = -nz; }
      m.position.set(mx + nx * G.thick / 2, (G.y0 + G.y1) / 2, mz + nz * G.thick / 2);
      chassis.add(slick(m)); return m;
    };
    const stopX = seatX + h;                                           // the flat the Goal comes to rest against
    // across the front of the seat, pod to pod (this is also what holds the aligner on)
    const bar = shadow(new THREE.Mesh(new THREE.BoxGeometry(G.thick, G.y1 - G.y0, zInner * 2 - 0.02), M.aluminium));
    put(bar, stopX + G.thick / 2, (G.y0 + G.y1) / 2, 0); chassis.add(slick(bar));
    for (const s of [-1, 1]) {
      strip([stopX, s * cut], [stopX - (h - cut), s * h]);                                     // the cut corner
      strip([stopX - (h - cut), s * h], [-half, s * (zInner - 0.2)]);                          // side, flaring out to the pod at the rail end
      const tab = shadow(new THREE.Mesh(new THREE.BoxGeometry(0.5, G.y1 - G.y0, 0.2), M.aluminium)); put(tab, -half + 0.25, (G.y0 + G.y1) / 2, s * (zInner - 0.1)); chassis.add(tab);
    }
  }
  const midBrace = zChannel(zInner * 2 + 1.0); put(midBrace, -1.6, railY - 0.5, 0); midBrace.rotation.z = -Math.PI / 2; chassis.add(midBrace);
  const frontBar = P.plate(zInner * 2 + 1.0, 1.0, M.steel, 0.09); frontBar.rotation.set(Math.PI / 2, 0, Math.PI / 2); put(frontBar, 3.4, railY - 0.55, 0); chassis.add(frontBar);

  // wheels and gear train (one pod per side)
  const wheelX = { front: D.frontOmniX.value, traction: D.tractionX.value, rear: D.rearOmniX.value };
  for (const s of [-1, 1]) {
    const side = s < 0 ? 'L' : 'R';
    const mk = (obj, x, list) => { const h = new THREE.Group(); h.add(obj); put(h, x, axleY, s * trackZ); robot.add(h); spin[list + side].push(h); return h; };
    mk(P.omniWheel(D.wheelDiameter.value, D.wheelWidth.value), wheelX.front, 'drive');
    mk(P.tractionWheel(D.wheelDiameter.value, 0.9), wheelX.traction, 'drive');
    mk(P.omniWheel(D.wheelDiameter.value, D.wheelWidth.value), wheelX.rear, 'drive');
    const gz = s * (trackZ - 0.78);
    for (const x of [wheelX.front, wheelX.traction, wheelX.rear]) { const g = P.gear(48); put(g, x, axleY, gz); robot.add(g); spin['gears' + side].push({ g, dir: 1 }); }
    D.gearX.value.forEach((x, i) => { const g = P.gear(36); put(g, x, axleY, gz); robot.add(g); spin['gears' + side].push({ g, dir: i === 2 ? 1 : -1, ratio: 48 / 36 }); });
    for (const x of [wheelX.front, wheelX.traction, wheelX.rear, ...D.gearX.value]) { const ax = zCyl(2.7, 0.2, M.shaft, 8); put(ax, x, axleY, s * (wOut - 1.25)); chassis.add(ax); }
    // two drive motors per side, flat against the inside of the inner rail (slide 46 image79)
    for (const x of [D.gearX.value[0], D.gearX.value[3]]) mountMotor(chassis, x, axleY, s * (zInner - 0.03), -s, 180, `${s < 0 ? 'left' : 'right'} drive motor at x=${x}`);
  }

  // ---------------- lift (fixed stage + 2 moving stages + carriage) ----------------
  const stageX = [0, 1, 2].map((i) => L.towerFrontX.value - L.stageDepth.value * (i + 0.5));
  const uz = L.uprightHalfSpacing.value;
  const sLen = L.stageLength.value, sBot = L.stageBottomZ.value, sTop = sBot + sLen;
  const upOut = uz + 0.25;                              // outer face of the uprights
  const stages = [new THREE.Group(), new THREE.Group(), new THREE.Group()];
  stages.forEach((g) => robot.add(g));
  const standoffMats = [M.standoffGreen, M.standoffPink, M.aluminiumSolid];
  const pulleyX = (i) => stageX[i] + (i - 1) * 0.15, pulleyZ = (i) => uz - 0.45 - i * 0.32, pulleyY = sTop - 0.85;
  stages.forEach((g, i) => {
    for (const s of [-1, 1]) {
      const up = vertChannel(sLen, s > 0, { web: L.stageDepth.value - 0.03 }); put(up, stageX[i], sBot + sLen / 2, s * upOut); g.add(up);
      parts.push({ name: `lift stage ${i} ${s < 0 ? 'left' : 'right'} upright`, obj: g, box: box3(stageX[i] - 0.48, sBot, s * (upOut - 0.5), stageX[i] + 0.48, sTop, s * upOut) });
      // nylon slide blocks
      for (const y of [3, 6.5, 10, 13.5]) { const b = P.solidBox(0.3, 0.3, 0.12, M.nylon, 0.05); put(b, stageX[i], sBot + y, s * (upOut + 0.05)); g.add(b); }
      // string pulleys at the top of each stage (three staggered per side, as in slide 98 image166)
      const pl = P.pulley(1.25, 0.3); put(pl, pulleyX(i), pulleyY, s * pulleyZ(i)); g.add(pl);
    }
    for (const s of [-1, 1]) { const len = 0.75 + i * 0.32, stub = zCyl(len, 0.2, M.shaft, 8); put(stub, pulleyX(i), pulleyY, s * (upOut - len / 2)); g.add(stub); }
    // cross standoffs tying left and right together (kept high so objects can pass through the tower base)
    for (const [k, y] of [[1, 8.9], [2, 14.4]]) { const st = zCyl(uz * 2, 0.26, standoffMats[(i + k) % 3], 6); put(st, stageX[i] + 0.3, sBot + y + i * 0.7, 0); g.add(st); }
  });
  // base gussets tying the fixed stage to the drivetrain (slide 50)
  for (const s of [-1, 1]) { const gs = P.plate(3.0, 2.5, M.aluminium); put(gs, stageX[0] - 0.6, railY + 1.45, s * (upOut + 0.06)); chassis.add(gs); }
  // lift spool shaft through the fixed stage, with a motor on each end (slide 73 image133, slide 98 image166)
  // The spools sit just inside the uprights so each string runs straight up the side of the upright to its
  // pulley, as in the cascade rigging video in RESEARCH.md. The photos fix the shaft, not where on it the spools are.
  const spoolY = L.spoolZ.value, spoolX = stageX[0], spoolHalf = pulleyZ(0) - 0.15, spoolR = 0.75;
  const spoolShaft = zCyl(upOut * 2 + 0.2, 0.25, M.shaft, 8); put(spoolShaft, spoolX, spoolY, 0); chassis.add(spoolShaft);
  for (const s of [-1, 1]) {
    const spool = zCyl(0.5, spoolR, M.blackPlastic, 20); put(spool, spoolX, spoolY, s * spoolHalf); chassis.add(spool);
    const wrap = zCyl(0.42, spoolR + 0.05, M.string, 20); put(wrap, spoolX, spoolY, s * spoolHalf); chassis.add(wrap);      // string wound on the spool
    for (const e of [-1, 1]) { const fl = zCyl(0.06, 1.1, M.nylon, 20); put(fl, spoolX, spoolY, s * spoolHalf + e * 0.28); chassis.add(fl); }
    mountMotor(chassis, spoolX, spoolY, s * (upOut + 0.05), s, 90, `${s < 0 ? 'left' : 'right'} lift motor`);
  }

  // carriage: short channels riding on the last stage, carrying the claw pivot
  const carriage = new THREE.Group(); robot.add(carriage);
  const pivotX = K.pivotX.value, pivotY0 = K.pivotZ.value;
  const carX = stageX[2] - 0.75;
  const carBot = pivotY0 - 0.9, carLen = L.carriageLength.value;
  for (const s of [-1, 1]) { const c = vertChannel(carLen, s > 0); put(c, carX, carBot + carLen / 2, s * (uz - 0.35)); carriage.add(c); }
  const carBar = zCyl(uz * 2 - 0.7, 0.26, M.standoffPink, 6); put(carBar, carX, carBot + carLen - 0.4, 0); carriage.add(carBar);
  // side plates that carry the claw pivot and the pinion shaft behind the tower
  const pinA = deg(K.pinionAngle.value), pinR = (K.pivotGearTeeth.value + K.pinionTeeth.value) / 2 / 24;
  const pinionX = pivotX + Math.cos(pinA) * pinR, pinionY = pivotY0 + Math.sin(pinA) * pinR;
  for (const s of [-1, 1]) { const pl = P.plate(2.6, 2.6, M.aluminium); put(pl, (carX + pivotX) / 2 + 0.1, pivotY0 + 0.45, s * (uz - 0.62)); carriage.add(pl); }

  // cascade strings. Per side: spool -> top pulley of the fixed stage -> foot of stage 1; fixed stage ->
  // top pulley of stage 1 -> foot of stage 2; stage 1 -> top pulley of stage 2 -> foot of the carriage.
  const strings = [];
  for (const s of [-1, 1]) for (let k = 0; k < 6; k++) { const m = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1, 6), M.string)); soft(m); robot.add(m); strings.push({ m, s, k }); }
  const knotGeo = new THREE.SphereGeometry(0.09, 8, 6);
  const knots = strings.map(() => { const m = soft(new THREE.Mesh(knotGeo, M.string)); robot.add(m); return m; });

  // ---------------- claw (counter-rotating roller claw) ----------------
  const claw = new THREE.Group(); put(claw, pivotX, pivotY0, 0); carriage.add(claw);
  const cw = K.width.value / 2;                      // 3.0
  const pinY = -K.pinAxisFromPivot.value;            // pin axis position down the arm (claw-local -Y)
  const rollerY = [-K.upperRollerFromPivot.value, -K.upperRollerFromPivot.value - K.rollerSpacing.value];
  // pivot shaft with the two 48T gears, driven by 12T pinions on the carriage: 12/48 = 0.25 (main.cpp:194)
  claw.add(zCyl(uz * 2 - 0.9, 0.25, M.shaft, 8));
  for (const s of [-1, 1]) {
    const big = P.gear(K.pivotGearTeeth.value); put(big, 0, 0, s * (cw - 0.4)); claw.add(big);
    const g12 = P.gear(K.pinionTeeth.value, M.steel, 0.5); put(g12, pinionX, pinionY, s * (cw - 0.4)); carriage.add(g12);
  }
  const pinionShaft = zCyl(upOut + uz + 0.2, 0.25, M.shaft, 8); put(pinionShaft, pinionX, pinionY, -(upOut - uz) / 2 - 0.1); carriage.add(pinionShaft);
  mountMotor(carriage, pinionX, pinionY, -(upOut + 0.05), -1, -90, 'claw pivot motor');
  // side arms
  for (const s of [-1, 1]) { const arm = P.plate(K.armLength.value, 0.5, M.aluminium); arm.rotation.z = Math.PI / 2; put(arm, 0, -K.armLength.value / 2 + 0.25, s * cw); claw.add(arm); }
  // two roller shafts either side of the pin axis, two flex wheels each, wrapped with rubber bands
  rollerY.forEach((y, k) => {
    const sh = soft(zCyl(cw * 2 + 1.0, 0.25, M.shaft, 8)); put(sh, 0, y, 0); claw.add(sh);
    const h = soft(new THREE.Group()); put(h, 0, y, 0); claw.add(h); spin[k ? 'clawBottom' : 'clawTop'].push(h);
    for (const z of [-1.45, 1.45]) { const fw = P.flexWheel(K.rollerWheelDiameter.value, 0.875); fw.position.z = z; h.add(fw); }
    for (let i = 0; i < 4; i++) { const a = i / 4 * Math.PI * 2, r = K.rollerWheelDiameter.value / 2 + 0.02; const band = zCyl(3.75, 0.06, M.blackRubber, 6); put(band, Math.cos(a) * r, Math.sin(a) * r, 0); h.add(band); }
  });
  // left side: reversing gear pair, then a chain down to the lower roller, so the rollers counter-rotate
  const gz = -(cw + 0.3);
  for (const y of [rollerY[0], rollerY[0] - 1.5]) { const g36 = P.gear(36); put(g36, 0, y, gz); claw.add(g36); }
  const stub = zCyl(0.9, 0.25, M.shaft, 8); put(stub, 0, rollerY[0] - 1.5, gz - 0.1); claw.add(stub);
  for (const y of [rollerY[0] - 1.5, rollerY[1]]) { const sp = P.sprocket(12); put(sp, 0, y, gz - 0.35); claw.add(sp); }
  claw.add(P.chainLoop({ x: 0, y: rollerY[0] - 1.5 }, { x: 0, y: rollerY[1] }, 0.32, gz - 0.35));
  // right side: roller motor on the upper roller shaft, hanging down (slide 98 image166)
  mountMotor(claw, 0, rollerY[0], cw + 0.7, 1, -90, 'claw roller motor');
  // polycarbonate aligner plate: a slot open to the top with a round end that centres the Pin (slide 98 image163)
  // Shape from image163: a round hole on the pin axis, open to the top edge (the pivot side) through a
  // narrower throat. pTop and pBot are how far the plate reaches above and below the hole's centre.
  const pw = K.plateWidth.value / 2, hr = K.plateHole.value / 2, th = K.plateThroat.value / 2;
  const pTop = K.plateHeight.value / 2 + K.plateHoleDrop.value, pBot = K.plateHeight.value / 2 - K.plateHoleDrop.value;
  const throatAngle = Math.asin(th / hr);                       // where the throat meets the circle, measured from straight up
  const plateShape = new THREE.Shape();
  plateShape.moveTo(-pw, -pBot); plateShape.lineTo(pw, -pBot); plateShape.lineTo(pw, pTop); plateShape.lineTo(th, pTop);
  plateShape.absarc(0, 0, hr, Math.PI / 2 - throatAngle, Math.PI / 2 + throatAngle, true);       // the long way round, under the pin
  plateShape.lineTo(-th, pTop); plateShape.lineTo(-pw, pTop); plateShape.closePath();
  const aligner = edged(new THREE.Mesh(new THREE.ExtrudeGeometry(plateShape, { depth: 0.06, bevelEnabled: false, curveSegments: 40 }), M.polycarb)); aligner.renderOrder = 3;
  aligner.rotation.y = Math.PI / 2; put(aligner, -K.plateOffset.value, pinY, 0); claw.add(soft(aligner));
  // The frame channels lie on the plate, and the plate has its own collision shapes (physics.js), so they are soft.
  const fr = soft(zChannel(pw * 2, { a: 0.5, b: 0.5 }, 'l')); put(fr, -K.plateOffset.value + 0.02, pinY - pBot + 0.02, 0); claw.add(fr);           // bottom frame
  for (const s of [-1, 1]) { const top = soft(zChannel(pw - th - 0.1, { a: 0.5, b: 0.5 }, 'l')); put(top, -K.plateOffset.value + 0.02, pinY + pTop - 0.02, s * (pw + th + 0.1) / 2); top.rotation.x = Math.PI; claw.add(top); }   // the two short channels either side of the opening
  for (const s of [-1, 1]) for (const y of [pTop - 0.5, -(pBot - 0.5)]) { const so = P.rod(K.plateOffset.value, 0.25, M.standoffRed, 6); put(so, -K.plateOffset.value / 2, pinY + y, s * cw); claw.add(so); }

  // ---------------- intake ----------------
  const iw = I.width.value / 2;
  const floorRoller = P.segmentedRoller(I.width.value, I.floorRollerDiameter.value, 9); put(floorRoller, I.floorRollerX.value, I.floorRollerZ.value, 0); robot.add(floorRoller); spin.intake.push(floorRoller);
  for (const s of [-1, 1]) { const b = P.solidBox(0.9, 0.5, 0.3, M.blackPlastic, 0.06); put(b, I.floorRollerX.value - 0.35, I.floorRollerZ.value + 0.05, s * (iw + 0.2)); robot.add(b); }
  // Floating upper arm (slide 73 image133, slide 98 image175): two aluminium side arms from the pivot to a
  // cross channel at the front; the flex-wheel roller hangs under the front on red standoffs.
  const ap = V(I.armPivotX.value, I.armPivotZ.value, 0), az = I.armHalfSpacing.value;
  const intakeArm = new THREE.Group(); intakeArm.position.copy(ap); robot.add(intakeArm);
  const armEnd = V(I.armFrontX.value - ap.x, I.armFrontZ.value - ap.y, 0);
  const armDir = armEnd.clone().normalize(), armAngle = Math.atan2(armDir.y, armDir.x);
  for (const s of [-1, 1]) intakeArm.add(P.channelBetween(V(0, 0, s * az), V(armEnd.x, armEnd.y, s * az), { web: 0.5 }, V(0, 0, s), 'plate'));
  const frontCh = zChannel(az * 2 + 0.3); put(frontCh, armEnd.x - 0.05, armEnd.y + 0.2, 0); frontCh.rotation.set(0, Math.PI, 0); intakeArm.add(frontCh);
  const ur = V(I.upperRollerX.value - ap.x, I.upperRollerZ.value - ap.y, 0);               // roller shaft, arm-local
  const upper = new THREE.Group(); upper.position.copy(ur); intakeArm.add(upper); spin.intake.push(upper);
  upper.add(zCyl(az * 2 + 0.2, 0.25, M.shaft, 8));
  const nfw = I.flexWheelCount.value, fwPitch = (I.upperRollerWidth.value - 0.875) / (nfw - 1);
  for (let i = 0; i < nfw; i++) { const fw = P.flexWheel(I.flexWheelDiameter.value, 0.875, M.lightRubber); fw.position.z = (i - (nfw - 1) / 2) * fwPitch; upper.add(fw); }
  const chainZ = -2.5 * fwPitch;                                                           // between the 1st and 2nd wheel on the left
  const upSprocket = P.sprocket(12); upSprocket.position.z = chainZ; upper.add(upSprocket);
  for (const s of [-1, 1]) {
    const armYAt = (x) => armEnd.y * x / armEnd.x;
    for (const dx of [-0.4, 0.4]) intakeArm.add(P.rodBetween(V(ur.x + dx, armYAt(ur.x + dx) - 0.2, s * az), V(ur.x + dx, ur.y + 0.1, s * az), 0.25, M.standoffRed));
    const blk = P.solidBox(1.3, 0.34, 0.3, M.blackPlastic, 0.06); put(blk, ur.x, ur.y, s * az); intakeArm.add(blk);
  }
  // Red plate with the logo, leaning forward over the roller (slide 73 image133). It is the ramp the match loads
  // slide down into the robot (user, 2026-11-23). It is one flat plate that bends from its bottom edge, where it
  // is fixed to the intake arm: at the start its top end rests on the inside face of the field wall, bent up a
  // little, while the flipper bumpers are just short of the Toggle (SG1 c and f); under a raised Loader tube it
  // rests on the wall the same way.
  // It used to end at (8.91, 10.32), read straight off the side photo. The plate is on the robot's centreline,
  // about 6 in further from that camera than the flipper arm it was compared with, so it is really further
  // forward than it looks. Its length is set so that it reaches the wall at the start; that and its rest angle
  // are assumed.
  // Drawn: a short foot fixed to the arm, then the plate. Left alone the two lie in one straight line; the plate
  // only bends away from the foot while something is pushing on it (user, 2026-11-23: "bend only when pushed
  // against something") - see setRampAngle below. Collision shape: the plate at its rest angle as far as 9.45 in
  // ahead, as an unseen box - the free end beyond that gives way, so it has none.
  const RAMP = { footX: 6.25, footZ: 7.7, length: 4.8, rest: 30 * Math.PI / 180, stiffEndX: 9.45 };
  const dA = V(RAMP.footX - ap.x, RAMP.footZ - ap.y, 0);
  const foot = soft(new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.06, 3.6), M.polycarbRed)); foot.renderOrder = 3; foot.rotation.z = RAMP.rest; foot.position.set(dA.x - 0.31 * Math.cos(RAMP.rest), dA.y - 0.31 * Math.sin(RAMP.rest), 0); intakeArm.add(foot);
  const ramp = soft(new THREE.Group()); ramp.position.copy(dA); ramp.rotation.z = RAMP.rest; intakeArm.add(ramp);
  const deflector = edged(new THREE.Mesh(new THREE.BoxGeometry(RAMP.length, 0.06, 3.6), M.polycarbRed)); deflector.renderOrder = 3; deflector.position.x = RAMP.length / 2; ramp.add(deflector);
  const stiffLen = (RAMP.stiffEndX - RAMP.footX) / Math.cos(RAMP.rest);
  const rampSolid = new THREE.Mesh(new THREE.BoxGeometry(stiffLen, 0.06, 3.6), M.polycarbRed); rampSolid.visible = false; rampSolid.rotation.z = RAMP.rest;
  rampSolid.position.set(dA.x + Math.cos(RAMP.rest) * stiffLen / 2, dA.y + Math.sin(RAMP.rest) * stiffLen / 2, 0); intakeArm.add(rampSolid);
  const logo = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 2.3), new THREE.MeshStandardMaterial({ map: batLogoTexture, transparent: true, roughness: 0.5 }));
  logo.rotation.set(-Math.PI / 2, 0, Math.PI / 2); logo.position.y = 0.04; deflector.add(logo);
  const defBar = zCyl(az * 2, 0.26, M.aluminiumSolid, 6); put(defBar, 4.3, armEnd.y * 4.3 / armEnd.x + 0.3, 0); intakeArm.add(defBar);
  for (const s of [-1, 1]) intakeArm.add(P.channelBetween(V(4.3, armEnd.y * 4.3 / armEnd.x + 0.3, s * 1.3), V(dA.x + 0.3, dA.y + 0.25, s * 1.3), { web: 0.5 }, V(0, 1, 0), 'plate'));
  // rest stops: standoff posts on the pods that the arm sits on (green post in image133)
  for (const s of [-1, 1]) robot.add(P.rodBetween(V(5.4, railY + 0.5, s * az), V(5.4, ap.y + armEnd.y * 4.0 / armEnd.x - 0.27, s * az), 0.25, M.standoffGreen));
  // lower rollers that carry an object up and back toward the claw, and black side rails
  const lower = [[5.6, 1.45], [3.4, 2.4]];
  lower.forEach(([x, y]) => {
    const h = new THREE.Group(); put(h, x, y, 0); robot.add(h); spin.intake.push(h);
    h.add(zCyl(I.width.value + 0.4, 0.25, M.shaft, 8));
    for (let k = 0; k < 4; k++) { const fw = P.flexWheel(1.625, 0.6, M.greyRubber); fw.position.z = -iw + 1.0 + k * ((I.width.value - 2.0) / 3); h.add(fw); }
    const sp = P.sprocket(12); put(sp, x, y, chainZ); robot.add(sp);
  });
  for (const s of [-1, 1]) robot.add(P.channelBetween(V(6.2, 4.4, s * (iw + 0.2)), V(3.1, 5.3, s * (iw + 0.2)), { web: 0.5, material: M.blackMetal }, V(0, 0, s), 'plate'));
  // intake motor low on the left, its shaft carrying the sprockets; large sprocket on a cross shaft above
  const imX = I.motorX.value, imY = I.motorZ.value, dsX = I.driveSprocketX.value, dsY = I.driveSprocketZ.value;
  const imShaft = zCyl(iw + 0.6 + chainZ, 0.25, M.shaft, 8); put(imShaft, imX, imY, (-(iw + 0.4) + chainZ - 0.2) / 2); robot.add(imShaft);
  mountMotor(robot, imX, imY, -(iw + 0.42), -1, 90, 'intake motor');
  const dsShaft = zCyl(az * 2, 0.25, M.shaft, 8); put(dsShaft, dsX, dsY, 0); robot.add(dsShaft);
  const bigSp = P.sprocket(24); put(bigSp, dsX, dsY, chainZ); robot.add(bigSp); spin.intake.push(bigSp);
  for (const [x, y, z] of [[imX, imY, chainZ], [imX, imY, chainZ + 0.3]]) { const sp = P.sprocket(12); put(sp, x, y, z); robot.add(sp); }
  robot.add(P.chainLoop({ x: imX, y: imY }, { x: dsX, y: dsY }, 0.42, chainZ));
  robot.add(P.chainLoop({ x: imX, y: imY }, { x: lower[1][0], y: lower[1][1] }, 0.42, chainZ + 0.3));
  robot.add(P.chainLoop({ x: lower[1][0], y: lower[1][1] }, { x: lower[0][0], y: lower[0][1] }, 0.42, chainZ));
  const chainUp = P.liveChain(0.42, chainZ - 0.3), chainDown = P.liveChain(0.42, chainZ);   // these follow the floating arm
  robot.add(soft(chainUp), soft(chainDown));

  // ---------------- toggle flippers ----------------
  // Two arms over the intake: a steep aluminium lower bar from the intake-arm bolt, then an upper bar reaching
  // forward (black on the left, aluminium on the right).
  // The round rubber bumpers that hung from the tips are gone (photos of 2026-11-25; user, 2026-11-25: "add the
  // new flippers, they spin, and connected to the intake"). Each arm now carries a spinning flipper - see below.
  // What the robot's front end meets first when it drives up to a Toggle is not known for the new flippers, so
  // the two old bumper shapes stay as unseen stops in the same place (A57): every distance to a Toggle that was
  // tuned with them still holds.
  const fb =V(X.flipperBaseX.value, X.flipperBaseZ.value, 0), fk = V(X.flipperKneeX.value, X.flipperKneeZ.value, 0), ft = V(X.flipperTipX.value, X.flipperTipZ.value, 0);
  const fz = az + 0.14;
  for (const s of [-1, 1]) {
    robot.add(P.channelBetween(V(fb.x, fb.y, s * fz), V(fk.x + 0.15, fk.y + 0.28, s * fz), { web: 0.5 }, V(0, 0, s), 'plate'));
    robot.add(P.channelBetween(V(fk.x - 0.2, fk.y, s * (fz + 0.06)), V(ft.x, ft.y, s * (fz + 0.06)), { web: 0.5, material: s < 0 ? M.blackMetal : M.aluminium }, V(0, 0, s), 'plate'));
    const bump = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.5, 0.55, 18), M.blackRubber); bump.visible = false; put(bump, ft.x - 0.3, X.flipperBumperZ.value, s * fz); robot.add(bump);   // unseen stop (A57)
    const hinge = zCyl(0.5, 0.4, M.standoffRed, 12); put(hinge, fb.x, fb.y, s * (az + 0.07)); robot.add(hinge);
  }
  for (const s of [-1, 1]) robot.add(P.channelBetween(V(fb.x + (fk.x - fb.x) * 0.52, fb.y + (fk.y - fb.y) * 0.52, s * (fz - 0.07)), V(dsX, dsY - 0.3, s * (fz - 0.07)), { web: 0.5, material: M.blackMetal }, V(0, 0, s), 'plate'));
  const slope = Math.atan2(ft.y - fk.y, ft.x - fk.x);
  // Cross rods between the arms: one at the knee and one about 4 in behind the bumpers (image133: the silver rod
  // sits 4.0 in behind the bumper, scaled from the drive rail in the same photo taken as 17.5 in long. The rail is
  // 15.0 in - counted from its holes and measured by the user on 2026-11-25 - so the 4.0 may really be 3.4. Not
  // re-measured yet).
  for (const t of [0.0, 0.2]) { const c = zCyl(fz * 2, 0.24, M.aluminiumSolid, 6); put(c, fk.x + (ft.x - fk.x) * t, fk.y + (ft.y - fk.y) * t - 0.05, 0); robot.add(c); }
  const fc = zCyl(fz * 2, 0.24, M.standoffGreen, 6); put(fc, fb.x + (fk.x - fb.x) * 0.8, fb.y + (fk.y - fb.y) * 0.8, 0); robot.add(fc);
  // There used to be a clear sheet between the arms here, with a notch for the Loader's tube. It is not on the
  // robot any more (user, 2026-11-25, after the photos of that day: "Removed"), so it is neither drawn nor a
  // collision shape. The two cross rods above are still there.
  //
  // The two blue team number plates that stood on the lift tower (v0.45) are off the model again: user,
  // 2026-11-25, "Remove the plates" (asked which: "Blue number plates").
  //
  // Spinning flippers (photos of 2026-11-25, IMG_3248 - IMG_3250; user, 2026-11-25: "they spin, and connected to
  // the intake"; two, one per side). A cross shaft near the arm tips carries, outside each arm, a bar about 5 in
  // long that turns about its middle, with a flat grey paddle standing off each end on two short standoffs. A
  // large red sprocket on the same shaft, inside the left arm, is turned by a chain from the intake, so the
  // flippers turn whenever the intake does (the robot code's intake.toggle() turns the motor 3.5 quarter-turns,
  // which is a quarter-turn here: intake.cpp:3, :22). A paddle sweeping past a Toggle turns it - main.js.
  // Sizes are read off the photos; where the shaft sits is assumed (A57). Drawn only: a turning shape cannot be
  // a collision shape here, and the unseen stops above stand in for the front of the mechanism.
  const FLIP = { x: X.flipperAxisX.value, y: X.flipperAxisZ.value, bar: X.flipperBarLength.value, reach: X.flipperPaddleReach.value, padL: X.flipperPaddleLength.value, padW: X.flipperPaddleWidth.value, teeth: X.flipperSprocketTeeth.value };
  const flipSpin = [], flipChainZ = -(fz - 0.45);
  {
    const grey = new THREE.MeshStandardMaterial({ color: 0x7b8087, roughness: 0.6 });
    const orange = new THREE.MeshStandardMaterial({ color: 0xd9772b, roughness: 0.45, metalness: 0.3 }), purple = new THREE.MeshStandardMaterial({ color: 0x4a3a78, roughness: 0.45, metalness: 0.3 });
    const box = (w, h, d, mat) => shadow(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat));
    const shaft = soft(zCyl((fz + 0.75) * 2, 0.3, M.blackPlastic, 8)); put(shaft, FLIP.x, FLIP.y, 0); robot.add(shaft);
    const armYAt = fk.y + (ft.y - fk.y) * (FLIP.x - fk.x) / (ft.x - fk.x);                   // the arm's height above the shaft
    for (const s of [-1, 1]) {
      const hanger = soft(box(0.5, armYAt - FLIP.y + 0.7, 0.12, M.blackPlastic)); put(hanger, FLIP.x, (armYAt + FLIP.y) / 2 + 0.1, s * (fz + 0.2)); robot.add(hanger);
      const g = soft(new THREE.Group()); put(g, FLIP.x, FLIP.y, s * (fz + 0.5)); robot.add(g); flipSpin.push(g);
      g.add(box(0.5, FLIP.bar, 0.12, s < 0 ? M.aluminium : M.blackMetal));                    // the bar: upright when parked
      const hub = zCyl(0.5, 0.45, M.shaft, 12); g.add(hub);
      for (const e of [-1, 1]) {
        for (const [k, mat] of [[0, orange], [1, purple]]) { const so = zCyl(0.9, 0.25, mat, 6); so.position.set(0, e * (FLIP.bar / 2 - 0.25 - 0.5 * k), s * 0.5); g.add(so); }
        for (const z of [0.98, 1.22]) { const pad = box(FLIP.padW, FLIP.padL, 0.12, grey); pad.position.set(0, e * (FLIP.reach - FLIP.padL / 2), s * z); g.add(pad); }
      }
    }
    const tip = soft(new THREE.Group()); put(tip, FLIP.x, FLIP.y, flipChainZ); tip.add(P.sprocket(FLIP.teeth)); robot.add(tip); flipSpin.push(tip);
    const drive = P.sprocket(12); drive.position.z = flipChainZ; upper.add(drive);          // on the upper roller's shaft
  }
  // The chain from that sprocket down to the upper roller, which rides on the floating intake arm: two straight
  // runs, re-laid whenever the arm moves (apply() below).
  const flipChain = soft(new THREE.Group()); robot.add(flipChain);
  const flipRuns = [0, 1].map(() => { const m = shadow(new THREE.Mesh(new THREE.BoxGeometry(1, 0.11, 0.22), M.chain)); flipChain.add(m); return m; });
  const setFlipChain = (b) => {
    const ra = FLIP.teeth * 0.155 / 2, rb = 12 * 0.155 / 2, ang = Math.atan2(b.y - FLIP.y, b.x - FLIP.x);
    flipRuns.forEach((m, i) => {
      const s = i ? 1 : -1, nx = -Math.sin(ang) * s, ny = Math.cos(ang) * s;
      const px = FLIP.x + nx * ra, py = FLIP.y + ny * ra, qx = b.x + nx * rb, qy = b.y + ny * rb;
      m.position.set((px + qx) / 2, (py + qy) / 2, flipChainZ); m.rotation.z = Math.atan2(qy - py, qx - px); m.scale.x = Math.hypot(qx - px, qy - py);
    });
  };
  // Tracking wheel: the small free-rolling wheel the odometry reads, on the centre line with a rotation sensor
  // beside it (user, 2026-11-29: "Add odometry" - draw the tracking wheel). It rolls fore and aft only, which is
  // why the robot cannot see itself slide sideways. Drawn only; where along the robot it sits is assumed (A64).
  {
    const tx = X.trackingWheelX.value, tr = X.trackingWheelDiameter.value / 2;
    const g = soft(new THREE.Group()); put(g, tx, tr, 0); robot.add(g);
    g.add(P.omniWheel(tr * 2, 0.7));
    g.add(zCyl(1.9, 0.25, M.shaft, 8));
    for (const s of [-1, 1]) g.add(P.rodBetween(V(0, 0, s * 0.6), V(2.3, railY - tr, s * 0.6), 0.32, M.aluminiumSolid));   // the arm it swings on
    const sensor = shadow(new THREE.Mesh(new THREE.BoxGeometry(1.25, 1.05, 0.5), M.standoffRed)); sensor.position.set(0, 0, 1.15); g.add(sensor);
    spin.driveL.push(g.children[0]);
  }
  // Distance sensors, one on each side (user, 2026-11-26). Small black boxes with a dark window, drawn only;
  // where they sit is assumed (A60).
  for (const s of X.distanceSensors.value) {
    const g = soft(new THREE.Group()); put(g, s.x, s.height, -s.left);
    g.rotation.y = { front: 0, back: Math.PI, left: Math.PI / 2, right: -Math.PI / 2 }[s.side];
    g.add(shadow(new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.1, 1.6), M.blackPlastic)));
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.5, 0.9), new THREE.MeshStandardMaterial({ color: 0x3a1010, roughness: 0.2 })); eye.position.x = 0.26; g.add(eye);
    robot.add(g);
  }
  // red guide wheels on the front corners (slide 73 image133, slide 98 image175): flat discs on vertical posts
  for (const s of [-1, 1]) {
    const gw = P.pulley(X.guideWheelDiameter.value, 0.25);
    const h = new THREE.Group(); h.add(gw); h.rotation.x = Math.PI / 2;
    put(h, X.guideWheelX.value, X.guideWheelZ.value, s * X.guideWheelY.value); robot.add(h);
    robot.add(P.rodBetween(V(X.guideWheelX.value, railY + 0.5, s * X.guideWheelY.value), V(X.guideWheelX.value, X.guideWheelZ.value + 0.2, s * X.guideWheelY.value), 0.2, M.standoffRed));
  }

  // ---------------- electronics ----------------
  // Right side (slide 98 image166): brain low, lift motor above it, radio and the logo plaque higher up.
  const sideZ = upOut + 0.1;
  const br = P.brain(); put(br, -0.9, 4.86, upOut + 1.2); robot.add(br); parts.push({ name: 'brain', obj: br, box: br.userData.box });
  const rad = P.radio(); put(rad, -1.0, 10.95, upOut + 0.05 + 0.375); robot.add(rad); parts.push({ name: 'radio', obj: rad, box: rad.userData.box });
  const plaque = P.solidBox(1.3, 3.6, 0.08, M.blackPlastic, 0.03); put(plaque, -2.5, 13.7, upOut + 0.1); robot.add(plaque);
  const plaqueLogo = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 1.2), new THREE.MeshStandardMaterial({ map: batLogoTexture, transparent: true, roughness: 0.5 })); put(plaqueLogo, -2.5, 13.9, upOut + 0.15); robot.add(soft(plaqueLogo));
  // Left side (slide 73 image133): battery lying diagonally, thin side showing, outboard of the tower.
  const batMount = new THREE.Group(); put(batMount, -1.61, 4.7, -(sideZ + 0.95)); batMount.rotation.z = deg(38); robot.add(batMount);
  const bat = P.battery(); bat.rotation.x = -Math.PI / 2; batMount.add(bat); parts.push({ name: 'battery', obj: bat, box: bat.userData.box });
  // tracking wheel under the centre (Robot One has one, port 12)
  const tw = P.omniWheel(X.trackingWheelDiameter.value, 0.6); put(tw, 0.2, X.trackingWheelDiameter.value / 2, 0); robot.add(tw);
  robot.add(P.channelBetween(V(0.2, 1.0, 0.5), V(-1.6, railY - 0.4, 0.5), { web: 0.5 }, V(0, 0, 1), 'plate'));

  // cable runs (visual): from the brain's port rows to the motors and the battery
  const cable = (pts, dia = 0.16) => { const c = new THREE.CatmullRomCurve3(pts.map((p) => V(...p))); const m = shadow(new THREE.Mesh(new THREE.TubeGeometry(c, 32, dia / 2, 6), M.blackRubber)); soft(m); robot.add(m); return m; };
  const bz = sideZ + 0.5;
  cable([[-1.0, 6.9, bz + 0.6], [-0.4, 8.0, bz + 1.0], [0.4, 9.4, bz + 0.9], [spoolX + 0.4, spoolY + 2.1, upOut + 0.7]]);                              // right lift motor
  cable([[-2.4, 6.95, bz], [-2.9, 8.6, bz - 0.3], [-2.0, 11.8, 2.6], [-1.5, 12.2, -2.4], [spoolX, spoolY + 2.2, -(upOut + 1.2)]]);          // left lift motor
  cable([[-3.2, 2.95, bz], [-3.0, 2.3, 3.0], [-2.2, 2.2, 0], [-1.9, 2.4, -3.0], [-2.6, 3.6, -(sideZ + 0.9)]], 0.22);                         // battery
  cable([[0.6, 2.95, bz], [1.6, 2.4, 3.2], [1.9, axleY + 0.2, 2.6], [D.gearX.value[1] + 2.2, axleY, 2.3]]);                                   // right drive motor
  cable([[1.2, 4.6, sideZ + 0.6], [2.4, 6.6, 4.9], [3.0, 7.4, 0], [2.4, 6.6, -(iw + 1.2)], [imX, imY + 2.2, -(iw + 1.3)]]);                   // intake motor

  // ---------------- kinematics ----------------
  const state = { liftDeg: 0, clawDeg: 0, armDeg: 0, rollers: 0, intake: 0, flipper: 0, held: null };
  const travel = L.stageTravel.value, travelSum = travel[0] + travel[1] + travel[2];
  const liftFrac = (d) => THREE.MathUtils.clamp(d, 0, L.maxMotorDeg.value) / L.maxMotorDeg.value;
  const liftHeight = (d) => travelSum * liftFrac(d);
  const up = new THREE.Vector3(0, 1, 0), tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3(), tmpD = new THREE.Vector3();
  function apply() {
    const f = liftFrac(state.liftDeg);
    const h1 = travel[0] * f, h2 = h1 + travel[1] * f, h = h2 + travel[2] * f;
    stages[1].position.y = h1; stages[2].position.y = h2; carriage.position.y = h;
    claw.rotation.z = -deg(state.clawDeg);
    intakeArm.rotation.z = deg(state.armDeg);
    // strings
    const rise = [0, h1, h2, h];
    // Cascade rigging: each string goes up the front of a pulley at the top of stage i and down its back to the
    // foot of the next stage. The first comes off the spool; the others are tied near the top of the stage below,
    // so the up-run grows by exactly what that stage rises and the next stage is pulled up the same amount.
    strings.forEach((st, n) => {
      const i = Math.floor(st.k / 2), z = st.s * pulleyZ(i), pr = 0.6, py = pulleyY + rise[i];
      if (st.k % 2 === 0) {      // up-run: from the spool (stage 0) or from the tie-off on the stage below
        if (i === 0) tmpA.set(spoolX + spoolR + 0.05, spoolY, st.s * spoolHalf); else tmpA.set(stageX[i - 1], pulleyY - 0.9 + rise[i - 1], z);
        tmpB.set(pulleyX(i) + pr, py, z);
      } else {                    // down-run: from the pulley to the foot of the next stage (or the carriage)
        tmpA.set(pulleyX(i) - pr, py, z);
        if (i < 2) tmpB.set(stageX[i + 1] + 0.25, sBot + 0.6 + rise[i + 1], z); else tmpB.set(carX + 0.2, carBot + 0.5 + h, z);
      }
      tmpD.subVectors(tmpB, tmpA);
      const len = tmpD.length();
      st.m.position.copy(tmpA).addScaledVector(tmpD, 0.5); st.m.scale.set(1, len, 1);
      st.m.quaternion.setFromUnitVectors(up, tmpD.normalize());
      knots[n].position.copy(st.k % 2 === 0 ? tmpA : tmpB);
    });
    // chains to the floating arm
    const c = Math.cos(deg(state.armDeg)), s = Math.sin(deg(state.armDeg));
    const roller = { x: ap.x + ur.x * c - ur.y * s, y: ap.y + ur.x * s + ur.y * c };
    chainUp.userData.set({ x: dsX, y: dsY }, roller);
    chainDown.userData.set(roller, { x: I.floorRollerX.value, y: I.floorRollerZ.value });
    setFlipChain(roller);
  }
  apply();

  // Objects shown in the claw. The Pin sits on the claw's pin axis with its flange just ahead of the aligner plate
  // and one half poking through the slot; a Cup can ride on the half that the rollers grip.
  const held = soft(new THREE.Group());
  const seatX = -K.plateOffset.value + K.pinCentreAheadOfPlate.value;     // claw-local x of the Pin's middle (pin axis is -X)
  function setHeld(pinColors = null, cup = null) {
    held.clear();
    state.held = pinColors || cup ? { pinColors, cup } : null;
    if (pinColors) { const pin = makePin(pinColors); pin.rotation.z = Math.PI / 2; pin.position.set(seatX + PIN_DIMS.height / 2, pinY, 0); held.add(pin); }
    if (cup) { const c = makeCup(cup); c.rotation.z = Math.PI / 2; c.position.set(seatX + (pinColors ? PIN_DIMS.height / 2 - PIN_DIMS.halfHeight : -CUP_DIMS.height / 2) + CUP_DIMS.height, pinY, 0); held.add(c); }
  }

  const proceduralVisual = new THREE.Group();
  proceduralVisual.name = 'procedural-robot-visual';
  proceduralVisual.add(...robot.children);
  robot.add(proceduralVisual);
  const customVisual = new THREE.Group();
  customVisual.name = 'uploaded-robot-visual';
  customVisual.userData.soft = true;
  robot.add(customVisual);
  const heldVisual = soft(new THREE.Group());
  heldVisual.name = 'held-object-visual';
  heldVisual.matrixAutoUpdate = false;
  heldVisual.add(held);
  robot.add(heldVisual);
  function syncHeldVisual() {
    robot.updateMatrixWorld(true);
    heldVisual.matrix.copy(robot.matrixWorld.clone().invert().multiply(claw.matrixWorld));
    heldVisual.matrixWorldNeedsUpdate = true;
  }
  syncHeldVisual();

  const api = {
    group: robot, state, spin, claw, carriage, stages, intakeArm, setHeld, parts,
    setCustomVisual(model) {
      customVisual.clear();
      if (model) customVisual.add(model);
      proceduralVisual.visible = !model;
    },
    setLift(d) { state.liftDeg = THREE.MathUtils.clamp(d, 0, L.maxMotorDeg.value); apply(); syncHeldVisual(); },
    setClaw(d) { state.clawDeg = THREE.MathUtils.clamp(d, 0, K.angles.value.fullUp); apply(); syncHeldVisual(); },
    // The intake arm floats: it is only ever moved by an object passing under it (see physics.js).
    setArm(d) { const v = THREE.MathUtils.clamp(d, 0, I.armMaxRaise.value); if (v !== state.armDeg) { state.armDeg = v; apply(); } },
    liftHeight,
    // The ramp bends from its bottom edge, and only while something is pushing on it. physics.rampAngle() finds
    // the angle: the rest angle with nothing in the way, otherwise the smallest angle at which the plate clears
    // what it is against (a wall, a Loader, a Goal).
    ramp: RAMP,
    setRampAngle(a) { ramp.rotation.z = Math.max(a, RAMP.rest); state.rampBent = a > RAMP.rest + 1e-3; },
    // The spinning flippers: angle of the bars in radians, 0 = upright (parked). Positive = the way the intake
    // turns them when it runs outward: the paddle at the front comes up. main.js keeps the angle.
    flipper: FLIP,
    setFlipper(a) { state.flipper = a; for (const g of flipSpin) g.rotation.z = a; },
    // spin wheels / rollers. left/right in rad of wheel rotation this frame.
    animate(dt, wheelL = 0, wheelR = 0) {
      for (const w of spin.driveL) w.rotation.z -= wheelL;
      for (const w of spin.driveR) w.rotation.z -= wheelR;
      for (const { g, dir, ratio = 1 } of spin.gearsL) g.rotation.z -= wheelL * dir * ratio;
      for (const { g, dir, ratio = 1 } of spin.gearsR) g.rotation.z -= wheelR * dir * ratio;
      if (state.rollers) { for (const r of spin.clawTop) r.rotation.z += state.rollers * dt * 9; for (const r of spin.clawBottom) r.rotation.z -= state.rollers * dt * 9; }
      if (state.intake) spin.intake.forEach((r, i) => { r.rotation.z += (i === 1 ? -1 : 1) * state.intake * dt * 12; });
    },
    // Pose of the pin axis in robot-local coordinates: where a held Pin's middle sits and which way its top points.
    pinSeat() {
      const zAxis = new THREE.Vector3(0, 0, 1), a = -deg(state.clawDeg);
      const p = new THREE.Vector3(seatX, pinY, 0).applyAxisAngle(zAxis, a).add(new THREE.Vector3(pivotX, pivotY0 + liftHeight(state.liftDeg), 0));
      return { position: p, axis: new THREE.Vector3(-1, 0, 0).applyAxisAngle(zAxis, a) };
    },
    // Route an object takes from the intake mouth to the claw (robot-local), for the claw-down, lift-down pose.
    intakePath: () => intakePath({ x: pivotX + seatX, y: pivotY0 + pinY }),
    // Bounding box of the robot in its own frame (inches), for the accuracy report and the size checks.
    measure() {
      robot.updateMatrixWorld(true);
      const inv = robot.matrixWorld.clone().invert();
      const m = new THREE.Matrix4(), v = new THREE.Vector3();
      const min = new THREE.Vector3(Infinity, Infinity, Infinity), max = new THREE.Vector3(-Infinity, -Infinity, -Infinity);
      robot.traverse((o) => {
        if (!o.isMesh || !o.geometry?.attributes?.position) return;
        for (let a = o; a; a = a.parent) if (a === held || a === customVisual) return;
        m.multiplyMatrices(inv, o.matrixWorld);
        const pos = o.geometry.attributes.position;
        for (let k = 0; k < pos.count; k++) { v.fromBufferAttribute(pos, k).applyMatrix4(m); min.min(v); max.max(v); }
      });
      return { minX: min.x, maxX: max.x, minY: min.y, maxY: max.y, minZ: min.z, maxZ: max.z, length: max.x - min.x, width: max.z - min.z, height: max.y };
    },
    // Pairs of motors / brain / battery / radio / uprights / drive pods whose volumes intersect (should be none).
    overlaps() {
      robot.updateMatrixWorld(true);
      const obbs = parts.map((p) => {
        const c = p.box.getCenter(new THREE.Vector3()), hs = p.box.getSize(new THREE.Vector3()).multiplyScalar(0.5).subScalar(0.01);
        const obb = new OBB(new THREE.Vector3(), hs).applyMatrix4(p.obj.matrixWorld); obb.center.copy(c).applyMatrix4(p.obj.matrixWorld);   // OBB.applyMatrix4 only translates the centre
        return { name: p.name, obb };
      });
      const fixed = (n) => n.includes('upright') || n.includes('pod');
      const hits = [];
      for (let i = 0; i < obbs.length; i++) for (let j = i + 1; j < obbs.length; j++) {
        if (fixed(obbs[i].name) && fixed(obbs[j].name)) continue;
        if (obbs[i].obb.intersectsOBB(obbs[j].obb)) hits.push(`${obbs[i].name} x ${obbs[j].name}`);
      }
      return hits;
    },
    // Collision shapes for the physics, made from the model itself so the two cannot drift apart: one tight box
    // per part (a channel, a plate, a motor, the brain ...) in that part's own frame, or a cylinder when the part
    // is round (wheels, gears, shafts, rollers). `mover` is the group the part rides on - a lift stage, the
    // carriage, the claw or the floating intake arm - or null for parts fixed to the drivetrain; `pos` and `quat`
    // are in that group's frame (the robot's frame for fixed parts), in inches. Parts tagged soft (strings,
    // cables, the claw's flex wheels and aligner plate, which physics.js shapes by hand) and anything smaller
    // than 0.4 in (screw heads, knots, slide blocks) are left out.
    solids() {
      robot.updateMatrixWorld(true);
      const containers = new Set([robot, proceduralVisual, chassis, ...stages, carriage, claw, intakeArm]);
      const movers = new Set([stages[1], stages[2], carriage, claw, intakeArm]);
      const out = [], inv = new THREE.Matrix4(), m = new THREE.Matrix4(), v = new THREE.Vector3(), pts = [];
      const gather = (o, childInv) => {
        if (o.userData.soft) return;
        if (o.isMesh && o.geometry?.attributes?.position) {
          m.multiplyMatrices(childInv, o.matrixWorld);
          const pos = o.geometry.attributes.position;
          for (let k = 0; k < pos.count; k++) { v.fromBufferAttribute(pos, k).applyMatrix4(m); pts.push(v.x, v.y, v.z); }
        }
        for (const c of o.children) gather(c, childInv);
      };
      const AX = [V(1, 0, 0), V(0, 1, 0), V(0, 0, 1)];
      const walk = (container, mover) => {
        for (const child of container.children) {
          if (child.userData.soft) continue;
          if (containers.has(child)) { walk(child, movers.has(child) ? child : mover); continue; }
          pts.length = 0;
          gather(child, inv.copy(child.matrixWorld).invert());
          if (!pts.length) continue;
          const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
          for (let k = 0; k < pts.length; k++) { const a = k % 3; if (pts[k] < lo[a]) lo[a] = pts[k]; if (pts[k] > hi[a]) hi[a] = pts[k]; }
          const half = lo.map((l, a) => (hi[a] - l) / 2), mid = lo.map((l, a) => (hi[a] + l) / 2);
          if (Math.max(...half) < 0.2) continue;
          // round about one of its own axes? (every point within the inscribed circle of the other two extents)
          let round = -1, radius = 0;
          for (let a = 0; a < 3 && round < 0; a++) {
            const u = (a + 1) % 3, w = (a + 2) % 3, r = Math.max(half[u], half[w]);
            if (Math.abs(half[u] - half[w]) > 0.06 * r + 0.02) continue;
            let far = 0;
            for (let k = 0; k < pts.length; k += 3) far = Math.max(far, Math.hypot(pts[k + u] - mid[u], pts[k + w] - mid[w]));
            if (far <= r * 1.06) { round = a; radius = far; }
          }
          const frame = new THREE.Matrix4().multiplyMatrices(new THREE.Matrix4().copy((mover ?? robot).matrixWorld).invert(), child.matrixWorld);
          const pos = V(...mid).applyMatrix4(frame), quat = new THREE.Quaternion(), scl = V(1, 1, 1);
          frame.decompose(v, quat, scl);
          const s = { mover, claw: mover === claw, pos, quat, slick: !!child.userData.slick };
          if (round >= 0) { s.radius = radius * scl.x; s.halfHeight = Math.max(half[round] * scl.x, 0.03); quat.multiply(new THREE.Quaternion().setFromUnitVectors(AX[1], AX[round])); }
          else s.half = half.map((h, a) => Math.max(h * scl.getComponent(a), 0.03));
          out.push(s);
        }
      };
      walk(robot, null);
      return out;
    },
  };
  return api;
}
