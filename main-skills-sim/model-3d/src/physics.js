// Rigid-body physics (Rapier). The scene is authored in inches; the physics world runs in SI units (metres, kg).
import RAPIER from 'rapier';
import * as THREE from 'three';
import { FIELD, PIN_DIMS as P, CUP_DIMS as C, GOAL_DIMS as G, GOALS, TOGGLE_DIMS } from './field-data.js';
import { ROBOT } from './robot-config.js';
import { toScene } from './field.js';

const IN = 0.0254;
const LB = 0.45359237;

// Values the references do not give. Listed in ASSUMPTIONS.md (A10-A12).
const ASSUMED = { pinMassKg: 0.080, cupMassKg: 0.055, friction: 0.7, restitution: 0.05, tileFriction: 0.9, pinAngularDamping: 1.5 };

function ring(r, y, n, a0 = 0, a1 = Math.PI * 2, close = false) {
  const pts = [];
  const steps = close ? n : n;
  for (let i = 0; i < (a1 - a0 >= Math.PI * 2 - 1e-6 ? n : n + 1); i++) {
    const a = a0 + (a1 - a0) * (i / steps);
    pts.push(r * Math.cos(a) * IN, y * IN, r * Math.sin(a) * IN);
  }
  return pts;
}
const hull = (pts) => RAPIER.ColliderDesc.convexHull(new Float32Array(pts));

// One wedge of a hollow shell between two heights; inner/outer radii given at each height.
function wedge(a0, a1, y0, ri0, ro0, y1, ri1, ro1) {
  const pts = [];
  for (const a of [a0, a1]) for (const [y, ri, ro] of [[y0, ri0, ro0], [y1, ri1, ro1]]) for (const r of [ri, ro]) pts.push(r * Math.cos(a) * IN, y * IN, r * Math.sin(a) * IN);
  return hull(pts);
}

function pinColliders() {
  const rt = P.tipDiameter / 2, rs = P.shoulderDiameter / 2, rf = P.flangeDiameter / 2, H = P.height;
  const flangeH = H - 2 * P.halfHeight;
  const vol = 2 * (Math.PI * rt * rt * P.tipCylinder + Math.PI / 3 * (P.halfHeight - P.tipCylinder) * (rt * rt + rt * rs + rs * rs)) + Math.PI * rf * rf * flangeH;
  const density = ASSUMED.pinMassKg / (vol * IN ** 3);
  const n = 12;
  const bottom = hull([...ring(rt, 0, n), ...ring(rt, P.tipCylinder, n), ...ring(rs, P.halfHeight, n)]);
  const top = hull([...ring(rt, H, n), ...ring(rt, H - P.tipCylinder, n), ...ring(rs, H - P.halfHeight, n)]);
  // The flange is a rounded hexagon (p132: 3.16 across corners, 3.02 across flats), so a Pin lying on the tiles
  // rests on a flat and does not roll. Flats face 30, 90, 150... degrees, the same way round as the drawn Pin.
  const flat = P.flangeAcrossFlats / 2, halfFlat = Math.acos(flat / rf), ringPts = (y) => {
    const pts = [];
    for (let k = 0; k < 6; k++) for (const a of [Math.PI / 6 + k * Math.PI / 3 - halfFlat, Math.PI / 6 + k * Math.PI / 3 + halfFlat, (k + 1) * Math.PI / 3]) pts.push(rf * Math.cos(a) * IN, y * IN, rf * Math.sin(a) * IN);
    return pts;
  };
  const flange = hull([...ringPts(P.halfHeight), ...ringPts(H - P.halfHeight)]);
  return [bottom, top, flange].map((c) => c.setDensity(density).setFriction(ASSUMED.friction).setRestitution(ASSUMED.restitution));
}

function cupColliders() {
  // 12 flat wedges round, the same count as the Pin's 12-sided cones, so whichever way the two are turned every
  // flat of the Cup meets the Pin the same way. (With 10 against 12 the contacts repeat only twice round.)
  const rr = C.rimDiameter / 2, rw = C.waistDiameter / 2, H = C.height, t = 0.09, n = 12;
  const vol = 2 * Math.PI * ((rr + rw) / 2) * H * t + Math.PI * rw * rw * 0.08;
  const density = ASSUMED.cupMassKg / (vol * IN ** 3);
  const out = [];
  for (let i = 0; i < n; i++) {
    const a0 = i / n * Math.PI * 2, a1 = (i + 1) / n * Math.PI * 2;
    out.push(wedge(a0, a1, 0, rr - t, rr, H / 2, rw - t, rw));
    out.push(wedge(a0, a1, H / 2, rw - t, rw, H, rr - t, rr));
  }
  out.push(RAPIER.ColliderDesc.cylinder(0.04 * IN, rw * IN).setTranslation(0, H / 2 * IN, 0));
  return out.filter(Boolean).map((c) => c.setDensity(density).setFriction(ASSUMED.friction).setRestitution(ASSUMED.restitution));
}

function goalColliders(type) {
  const plinth = type === 'tall' ? G.tallPlinth : type === 'neutral' ? G.neutralPlinth : 0;
  const H = plinth + G.capHeight, depth = Math.min(3.0, H - 0.1);
  const out = [], boreBottom = H - depth;
  // Outline (p134 top view): a square 5.61 across flats with its corners cut off 3.22 from the centre, so eight
  // corners. The top of the cap is the same outline scaled to 3.49 across flats, as in the drawn model.
  // It used to be a regular octagon with its corners on the 5.61 flats, which left the Goal up to 0.4 in too
  // small at the cut corners and 0.2 in too small on the flats.
  const cut = G.cornerRadius * Math.SQRT2 - G.baseAcrossFlats / 2;          // where a cut corner meets a flat (1.75)
  // 12 sectors of 30 degrees. `k` counts the sector edges; each edge has a bore corner and an outline corner.
  const outline = (k, s) => {
    const h = G.baseAcrossFlats / 2 * s, c = cut * s, q = Math.floor(k / 3) * Math.PI / 2, j = ((k % 3) + 3) % 3;
    const [x, z] = j === 0 ? [h, 0] : j === 1 ? [h, c] : [c, h];
    return [x * Math.cos(q) - z * Math.sin(q), x * Math.sin(q) + z * Math.cos(q)];
  };
  const topScale = G.topAcrossFlats / G.baseAcrossFlats;
  const scaleAt = (y) => 1 + (topScale - 1) * THREE.MathUtils.clamp((y - plinth - G.baseLip) / (G.capHeight - G.baseLip), 0, 1);
  // The bore has 12 flats, the same count as the Pin's cones. Its corners are set out so that the middle of each
  // flat is 0.05 in outside the true 2.37 in hole; with the corners on the hole itself the flats pinched the
  // Pin's 2.35 in shoulder and it sat 0.2 in high.
  // Below its mouth the bore is a funnel, not a straight hole (p134 top view; depth assumed, see GOAL_DIMS): it
  // narrows along a Pin Half's cone to the small hole in the middle, with the same 0.05 in of room all the way.
  const n = 12, funnelBottom = H - G.dipDepth;
  const riAt = (y) => (THREE.MathUtils.lerp(G.centreHoleDiameter / 2, G.holeDiameter / 2, THREE.MathUtils.clamp((y - funnelBottom) / G.dipDepth, 0, 1)) + 0.05) / Math.cos(Math.PI / n);
  // One sector of the shell, from height y0 to y1. Where the top of the base lip falls inside it, the outline
  // gets a corner there, so the lip's side stands straight up and the cap tapers only above it.
  const lipY = plinth + G.baseLip;
  const sector = (k, y0, y1) => {
    const pts = [];
    for (const kk of [k, k + 1]) {
      const a = kk / n * Math.PI * 2;
      for (const y of [y0, y1]) { const ri = riAt(y); pts.push(ri * Math.cos(a) * IN, y * IN, ri * Math.sin(a) * IN); }
      for (const y of (y0 < lipY && lipY < y1 ? [y0, lipY, y1] : [y0, y1])) { const [x, z] = outline(kk % n, scaleAt(y)); pts.push(x * IN, y * IN, z * IN); }
    }
    return hull(pts);
  };
  // The shell round the bore, in two bands: up to where the funnel starts, then the funnel and the tapering cap.
  //
  // No thin plate anywhere a robot can reach. An Alliance Goal's bore stops 0.25 in above the tiles, and until
  // 2026-12-02 everything below that was one plate, 0.25 in thick and as wide as the Goal, with the shell
  // standing on it. The robot's goal aligner is a strip 0.28 in tall that presses on the Goal's side at just
  // that height, so it lay against the plate's edge and the shell at once. Every so often the engine then
  // paired the strip with the plate's TOP face instead of its edge - "0.17 in inside, push it up" - and since
  // the robot cannot move up, that push came out sideways: the robot jumped 0.4 in in one step as it seated
  // and let go up to 0.8 in off the Goal's axis. It was behind Skills test runs that lost a Pin or two on the
  // first Goal (the same approach, to a thousandth of an inch, seated cleanly in one run and was thrown in the
  // next). SKILLS_REPORT.md, "What the robot hits".
  // Now the shell goes down to the tiles and only the middle of the bore has a floor (the plug below).
  const thinFloor = boreBottom < 0.5;
  const bands = [thinFloor ? 0 : boreBottom];
  for (const y of [funnelBottom, H]) if (y - bands[bands.length - 1] >= 0.3 || y === H) bands.push(y);
  for (let b = 0; b < bands.length - 1; b++) for (let k = 0; k < n; k++) out.push(sector(k, bands[b], bands[b + 1]));
  // below the bore: a plug that fills only the bore (thin floor), or the solid plinth
  if (boreBottom > 0.01) {
    const pts = [];
    for (let k = 0; k < n; k++) for (const y of [0, boreBottom]) {
      const a = k / n * Math.PI * 2, ri = riAt(y), [x, z] = thinFloor ? [ri * Math.cos(a), ri * Math.sin(a)] : outline(k, scaleAt(y));
      pts.push(x * IN, y * IN, z * IN);
    }
    out.push(hull(pts));
  }
  return out.filter(Boolean).map((c) => c.setFriction(ASSUMED.friction).setRestitution(0.02));
}

export async function createPhysics({ field, objects, robot, pose }) {
  await RAPIER.init();
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = 1 / 120;
  if ('numSolverIterations' in world.integrationParameters) world.integrationParameters.numSolverIterations = 8;

  // Collision groups: the shapes of the robot's parts (see "whole-robot collision shapes" below) carry CLAW_BIT.
  // The tiles are told not to collide with that bit - the robot body cannot move up or down, so a wheel or a
  // lowered claw resting on a tile would only drag - while Goals, walls and loose objects do collide with it.
  // GHOST shapes collide with nothing: they only give the robot body its mass.
  const CLAW_BIT = 0x8000, NOT_CLAW = ((0xffff << 16) | (0xffff & ~CLAW_BIT)) >>> 0, CLAW_GROUPS = ((CLAW_BIT << 16) | 0xffff) >>> 0, GHOST = 0;
  const S = FIELD.insideWallToWall * IN, t = FIELD.wallThickness * IN, wh = FIELD.wallHeight * IN;
  const fixed = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  const floorCol = world.createCollider(RAPIER.ColliderDesc.cuboid(S, 0.05, S).setTranslation(0, -0.05, 0).setFriction(ASSUMED.tileFriction).setCollisionGroups(NOT_CLAW), fixed);
  for (const [x, z, hx, hz] of [[0, S / 2 + t / 2, S / 2 + t, t / 2], [0, -S / 2 - t / 2, S / 2 + t, t / 2], [S / 2 + t / 2, 0, t / 2, S / 2 + t], [-S / 2 - t / 2, 0, t / 2, S / 2 + t]]) {
    world.createCollider(RAPIER.ColliderDesc.cuboid(hx, wh / 2, hz).setTranslation(x, wh / 2, z).setFriction(0.4), fixed);
  }
  for (const d of GOALS) {
    const p = toScene(d.x, d.y);
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(p.x * IN, 0, p.z * IN));
    for (const c of goalColliders(d.type)) world.createCollider(c, body);
  }

  // ---- Loaders and Toggles ----
  // Loader (p136): the two rails are fixed; the tube - four thin walls, and a leg under each side wall beside the
  // field wall - is one body that is moved up and down with the picture (see step()). Its field side is open
  // below the tube, so a robot can reach under a raised Loader. Shape numbers come from makeLoader().
  const yaw = (a) => ({ x: 0, y: Math.sin(a / 2), z: 0, w: Math.cos(a / 2) });
  const fieldPart = (desc) => desc.setFriction(0.4).setRestitution(0.02);
  const loaderSlides = [];
  for (const ld of Object.values(field.loaders)) {
    const s = ld.userData.solid, at = { x: ld.position.x * IN, y: 0, z: ld.position.z * IN }, rot = yaw(ld.rotation.y), th = 0.06;
    const posts = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(at.x, 0, at.z).setRotation(rot));
    for (const [x, z] of s.rails) world.createCollider(fieldPart(RAPIER.ColliderDesc.cuboid(0.09 * IN, s.railH / 2 * IN, 0.25 * IN)).setTranslation(x * IN, s.railH / 2 * IN, z * IN), posts);
    const slide = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(at.x, 0, at.z).setRotation(rot));
    const wall = (a, b, y0, y1) => {
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      world.createCollider(fieldPart(RAPIER.ColliderDesc.cuboid(len / 2 * IN, (y1 - y0) / 2 * IN, th * IN))
        .setTranslation((a[0] + b[0]) / 2 * IN, (y0 + y1) / 2 * IN, (a[1] + b[1]) / 2 * IN).setRotation(yaw(-Math.atan2(b[1] - a[1], b[0] - a[0]))), slide);
    };
    for (let i = 0; i < 4; i++) wall(s.outline[i], s.outline[(i + 1) % 4], s.z0, s.z1);
    for (const [wallEnd, fieldEnd] of [[s.outline[1], s.outline[2]], [s.outline[0], s.outline[3]]]) {     // the two legs
      const len = Math.hypot(fieldEnd[0] - wallEnd[0], fieldEnd[1] - wallEnd[1]), k = s.legDepth / len;
      wall(wallEnd, [wallEnd[0] + (fieldEnd[0] - wallEnd[0]) * k, wallEnd[1] + (fieldEnd[1] - wallEnd[1]) * k], 0, s.z0);
    }
    loaderSlides.push({ ld, slide, at, lift: s.lift, raise: 0 });
  }
  // Toggle (p135): a three-sided bar that turns, so its shape is the round bar its faces sweep, a little inside
  // the corners (1.2 in radius; corners are at 1.44, faces at 0.72), plus the two end brackets drawn in field.js.
  const TG = TOGGLE_DIMS;
  for (const tg of Object.values(field.toggles)) {
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(tg.position.x * IN, tg.position.y * IN, tg.position.z * IN).setRotation(yaw(tg.rotation.y)));
    world.createCollider(fieldPart(RAPIER.ColliderDesc.cylinder(TG.length / 2 * IN, 1.2 * IN)).setRotation({ x: 0, y: 0, z: Math.SQRT1_2, w: Math.SQRT1_2 }), body);
    const drop = TG.axisHeight - FIELD.wallHeight;
    for (const e of [-1, 1]) world.createCollider(fieldPart(RAPIER.ColliderDesc.cuboid(0.45 * IN, (drop + 0.5) / 2 * IN, 0.8 * IN)).setTranslation(e * (TG.length / 2 + 0.3) * IN, (-drop / 2 + 0.1) * IN, 0), body);
  }

  // ---- scoring objects ----
  let dyn = [];
  const carried = [];                       // objects inside the robot: { o, lead, s, from, state: 'transit' | 'held' }
  function buildObjects(list) {
    for (const o of dyn) world.removeRigidBody(o.body);
    for (const c of carried) dropShapes(c);
    dyn = []; carried.length = 0;
    for (const o of list) {
      const p = o.home.position, q = o.home.quaternion;
      const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(p.x * IN, p.y * IN, p.z * IN).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }).setLinearDamping(0.15).setAngularDamping(o.kind === 'pin' ? ASSUMED.pinAngularDamping : 0.5).setSleeping(true));
      for (const c of (o.kind === 'pin' ? pinColliders() : cupColliders())) world.createCollider(c, body);
      o.body = body; dyn.push(o);
    }
  }
  buildObjects(objects);

  // ---- robot: planar rigid body driven by force-limited wheel thrust ----
  const R = ROBOT, half = R.chassis.railLength.value / 2 * IN, halfW = R.chassis.outerWidth.value / 2 * IN;
  const mass = R.mass.total.value * LB;
  const start = toScene(pose.x, pose.y);
  const qy = (h) => ({ x: 0, y: Math.sin(h / 2), z: 0, w: Math.cos(h / 2) });
  const rb = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(start.x * IN, 0, start.z * IN).setRotation(qy(pose.heading))
    .setLinearDamping(0.4).setAngularDamping(1.2).enabledTranslations(true, false, true).enabledRotations(false, true, false).setCanSleep(false));
  const bodyCol = (hx, hy, hz, x, y, z, m) => world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z).setMass(m).setFriction(0.3).setRestitution(0.02), rb);
  // Collision shape (robot-local inches -> metres). The rear is open between the pods so a Goal can come in
  // under the claw; the front is closed by the floor roller, so objects are only taken in by the intake logic.
  const box = (x0, x1, y0, y1, z0, z1, m) => bodyCol((x1 - x0) / 2 * IN, (y1 - y0) / 2 * IN, (z1 - z0) / 2 * IN, (x0 + x1) / 2 * IN, (y0 + y1) / 2 * IN, (z0 + z1) / 2 * IN, m);
  const zIn = (R.chassis.outerWidth.value / 2 - R.chassis.podInnerRailOffset.value), zOut = R.chassis.outerWidth.value / 2, I = R.intake;
  for (const s of [-1, 1]) box(-7.5, 7.5, 0.1, 2.8, Math.min(s * zIn, s * zOut), Math.max(s * zIn, s * zOut), mass * 0.2);   // drive pods
  box(-3.0, 7.55, 0.3, 2.8, -zIn + 0.01, zIn - 0.01, mass * 0.15);                                                          // motors and lower rollers between the pods
  box(I.floorRollerX.value - 0.55, I.floorRollerX.value + 0.55, 0.07, 1.17, -I.width.value / 2, I.width.value / 2, mass * 0.02); // floor roller
  // The next four carry mass only. They used to stand in for the intake arm, the intake frame and the lift
  // tower; those now collide through the shapes of their own parts (below), which also move with the lift.
  box(6.25, 8.95, 3.55, 6.35, -4.55, 4.55, mass * 0.08).setCollisionGroups(GHOST);                                          // flex roller and front bar of the intake arm
  box(0.0, 5.0, 4.0, 8.0, -4.0, 4.0, mass * 0.05).setCollisionGroups(GHOST);                                                // sprockets and intake frame behind it
  for (const s of [-1, 1]) box(-3.5, -0.5, 2.9, 17.5, s * 4.3 - 0.6, s * 4.3 + 0.6, mass * 0.15).setCollisionGroups(GHOST);  // lift tower sides
  // ---- claw collision shapes ----
  // The two roller shafts and the aligner plate collide with loose Pins and Cups, so a claw that is still around
  // the top of a stack drags it over when the robot drives off, and the Score macro's lift-clear matters.
  // Only the hard parts are modelled: the flex wheels squash around whatever the claw holds, so shafts 0.24 in
  // thick leave exactly the room a 3.16 in flange has between them. While the rollers run in at full speed the
  // claw is not solid - it is taking an object in, which updateIntake handles.
  // `moving` lists every shape that rides on a moving part of the robot: p and q are its centre and rotation in
  // that part's frame (inches), rp and rq the same in the robot's frame for the pose the model is in now.
  const K = R.claw, moving = [], clawParts = [];
  const addMoving = (col, mover, p, q, claw) => {
    const part = { col, mover, p, q, claw, rp: new THREE.Vector3(), rq: new THREE.Quaternion() };
    moving.push(part); if (claw) clawParts.push(part);
  };
  const clawShape = (hx, hy, hz, x, y, z) => {
    const col = world.createCollider(RAPIER.ColliderDesc.cuboid(hx * IN, hy * IN, hz * IN).setDensity(0).setFriction(0.6).setRestitution(0).setCollisionGroups(CLAW_GROUPS).setEnabled(false), rb);
    addMoving(col, robot.claw, new THREE.Vector3(x, y, z), new THREE.Quaternion(), true);
  };
  {
    // The aligner plate (image163): a round hole on the pin axis, open to the top edge through a narrower throat.
    // Built from boxes round the hole: one each side, a strip below, and the two ears either side of the throat.
    const pinY = -K.pinAxisFromPivot.value, pw = K.plateWidth.value / 2, px = -K.plateOffset.value - 0.09;
    const hr = K.plateHole.value / 2 + 0.05, th = K.plateThroat.value / 2 + 0.03;
    const pTop = K.plateHeight.value / 2 + K.plateHoleDrop.value, pBot = K.plateHeight.value / 2 - K.plateHoleDrop.value;   // above and below the hole's centre
    for (const y of [-K.upperRollerFromPivot.value, -K.upperRollerFromPivot.value - K.rollerSpacing.value]) clawShape(0.12, 0.12, K.width.value / 2, 0, y, 0);   // roller shafts
    for (const s of [-1, 1]) clawShape(0.06, (pTop + pBot) / 2, (pw - hr) / 2, px, pinY + (pTop - pBot) / 2, s * (hr + (pw - hr) / 2));   // either side of the hole
    if (pBot > hr) clawShape(0.06, (pBot - hr) / 2, hr, px, pinY - hr - (pBot - hr) / 2, 0);                                              // the strip below it
    const earFrom = Math.sqrt(hr * hr - th * th);                                                                                         // height at which the throat meets the circle
    for (const s of [-1, 1]) clawShape(0.06, (pTop - earFrom) / 2, (hr - th) / 2, px, pinY + earFrom + (pTop - earFrom) / 2, s * (th + (hr - th) / 2));   // the ears
  }
  // ---- whole-robot collision shapes ----
  // Every part of the model gets its own shape (robot.solids() in robot.js: a tight box, or a cylinder for round
  // parts), so the brain, battery, motors, intake arm, lift stages, carriage and claw arms all push loose objects
  // and are stopped by Goals and walls, and the stages, carriage and claw carry their shapes up with the lift.
  // The shapes add no mass: the robot drives exactly as before. The claw's parts follow the claw rule above.
  let solidCount = 0;
  for (const s of robot.solids()) {
    const desc = (s.radius ? RAPIER.ColliderDesc.cylinder(s.halfHeight * IN, s.radius * IN) : RAPIER.ColliderDesc.cuboid(s.half[0] * IN, s.half[1] * IN, s.half[2] * IN))
      .setDensity(0).setFriction(0.5).setRestitution(0).setCollisionGroups(CLAW_GROUPS);
    if (!s.mover) desc.setTranslation(s.pos.x * IN, s.pos.y * IN, s.pos.z * IN).setRotation({ x: s.quat.x, y: s.quat.y, z: s.quat.z, w: s.quat.w });
    if (s.claw) desc.setEnabled(false);
    if (s.slick) desc.setFriction(0.05).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min);      // the goal aligner's strips
    const col = world.createCollider(desc, rb);
    if (s.mover) addMoving(col, s.mover, s.pos, s.quat, s.claw);
    solidCount++;
  }
  const movers = [...new Set(moving.map((m) => m.mover))].map((node) => ({ node, m: new THREE.Matrix4(), q: new THREE.Quaternion() }));
  const mRobotInv = new THREE.Matrix4(), pM = new THREE.Vector3(), sM = new THREE.Vector3(), qR = new THREE.Quaternion(), vP = new THREE.Vector3();
  let clawSolid = false, poseKey = null;
  function updateClaw() {
    // move the shapes only when the lift, claw or intake arm has moved
    const key = robot.state.liftDeg + '|' + robot.state.clawDeg + '|' + robot.state.armDeg;
    if (key !== poseKey) {
      poseKey = key;
      robot.group.updateMatrixWorld(true);
      mRobotInv.copy(robot.group.matrixWorld).invert();
      for (const mv of movers) { mv.m.multiplyMatrices(mRobotInv, mv.node.matrixWorld); mv.m.decompose(pM, mv.q, sM); mv.node.userData.frame = mv; }   // part frame -> robot frame
      for (const part of moving) {
        const mv = part.mover.userData.frame;
        part.rp.copy(part.p).applyMatrix4(mv.m); part.rq.copy(mv.q).multiply(part.q);
        part.col.setTranslationWrtParent({ x: part.rp.x * IN, y: part.rp.y * IN, z: part.rp.z * IN });
        part.col.setRotationWrtParent({ x: part.rq.x, y: part.rq.y, z: part.rq.z, w: part.rq.w });
      }
    }
    const want = api.clawCollides && robot.state.rollers < 1;
    if (want && !clawSolid) {
      // never turn solid on top of something: wait until the claw is clear of every loose object
      const rq = rb.rotation(), rt = rb.translation();
      qR.set(rq.x, rq.y, rq.z, rq.w);
      let blocked = false;
      for (const part of clawParts) {
        vP.copy(part.rp).multiplyScalar(IN).applyQuaternion(qR);
        const q = qR.clone().multiply(part.rq), wrot = { x: q.x, y: q.y, z: q.z, w: q.w };
        world.intersectionsWithShape({ x: rt.x + vP.x, y: rt.y + vP.y, z: rt.z + vP.z }, wrot, part.col.shape, (other) => {
          const b = other.parent();
          if (b && b.handle !== rb.handle && (b.isDynamic() || ((b.isFixed() || b.isKinematic()) && other.handle !== floorCol.handle))) blocked = true;
          return !blocked;
        });
        if (blocked) break;
      }
      if (!blocked) { clawSolid = true; for (const part of clawParts) part.col.setEnabled(true); }
    } else if (!want && clawSolid) { clawSolid = false; for (const part of clawParts) part.col.setEnabled(false); }
  }
  const D = R.drivetrain;
  // ---- tipping ----
  // The robot body stays flat in the physics engine. Tipping is worked out beside it: where the centre of mass is
  // for the lift height and claw angle, and whether the robot's own acceleration (forward, backward, or sideways
  // in a turn) is enough to lift one pair of wheels. It then swings about the wheels still on the tiles like a
  // rigid block, lands again if it does not pass its balance point, and goes over if it does.
  // Every weight here is assumed (ASSUMPTIONS.md A40): the files give no mass for any part of the robot.
  const G_IN = 386.09;                                            // gravity, in/s^2
  // Moving stage: two 16 in aluminium C-channels (about 0.21 lb each) plus standoffs and pulleys. Claw: two V5
  // motors (0.34 lb each), carriage channels, arms, gears, shafts, flex wheels and the plate.
  const TIP = { stageLb: 0.7, clawLb: 2.0, clawArm: 2.5, baseX: 0.6, baseH: 3.3, gyration2: 40, maxAccel: 3 * G_IN, over: 1.4 };
  const tip = { pitch: { ang: 0, vel: 0 }, roll: { ang: 0, vel: 0 }, over: false, prevVf: 0, com: { x: 0, h: 4 } };
  function centreOfMass() {
    const f = robot.state.liftDeg / R.lift.maxMotorDeg.value, tr = R.lift.stageTravel.value, h1 = tr[0] * f, h2 = h1 + tr[1] * f, h3 = h2 + tr[2] * f;
    const a = robot.state.clawDeg * Math.PI / 180, mid = R.lift.stageBottomZ.value + R.lift.stageLength.value / 2;
    const sx = (i) => R.lift.towerFrontX.value - R.lift.stageDepth.value * (i + 0.5);
    const parts = [
      [R.mass.total.value - 2 * TIP.stageLb - TIP.clawLb, TIP.baseX, TIP.baseH],                                     // drivetrain, intake, electronics, fixed stage
      [TIP.stageLb, sx(1), mid + h1], [TIP.stageLb, sx(2), mid + h2],                                                // the two moving stages
      [TIP.clawLb, K.pivotX.value - TIP.clawArm * Math.sin(a), K.pivotZ.value + h3 - TIP.clawArm * Math.cos(a)],     // carriage, claw and its two motors
    ];
    if (carried.some((c) => c.state === 'held')) {
      const seat = robot.pinSeat();
      for (const c of carried) if (c.state === 'held') parts.push([(c.o.kind === 'pin' ? ASSUMED.pinMassKg : ASSUMED.cupMassKg) / LB, seat.position.x - seat.axis.x * station(c), seat.position.y - seat.axis.y * station(c)]);
    }
    let m = 0, x = 0, h = 0;
    for (const [lb, px, ph] of parts) { m += lb; x += lb * px; h += lb * ph; }
    return { x: x / m, h: h / m };
  }
  // One swing axis. `accel` > 0 pushes toward positive angle, pivoting on the wheels `leverPos` from the centre of
  // mass; negative angles pivot on the wheels `leverNeg` away on the other side.
  function swing(st, accel, leverPos, leverNeg, h, dt) {
    const side = st.ang > 0 || (st.ang === 0 && accel > 0) ? 1 : -1;
    const d = side > 0 ? leverPos : leverNeg, a = side * accel, th = Math.abs(st.ang), w = side * st.vel;
    const reach = d * Math.cos(th) - h * Math.sin(th), height = d * Math.sin(th) + h * Math.cos(th);
    const alpha = (a * height - G_IN * reach) / (d * d + h * h + TIP.gyration2);
    if (th === 0 && alpha <= 0) { st.vel = 0; return; }
    let w2 = w + alpha * dt, th2 = th + w2 * dt;
    if (th2 <= 0) { th2 = 0; w2 = 0; }                              // back down on its wheels
    st.ang = side * th2; st.vel = side * w2;
  }
  function stepTip(dt) {
    if (!api.tipping || tip.over || dt <= 0) { if (!api.tipping) { tip.pitch.ang = tip.pitch.vel = tip.roll.ang = tip.roll.vel = 0; } return; }
    const rot = rb.rotation(), lv = rb.linvel();
    qR.set(rot.x, rot.y, rot.z, rot.w);
    vP.set(1, 0, 0).applyQuaternion(qR);
    const vf = (lv.x * vP.x + lv.z * vP.z) / IN;                    // forward speed, in/s
    const along = THREE.MathUtils.clamp((vf - tip.prevVf) / dt, -TIP.maxAccel, TIP.maxAccel);
    tip.prevVf = vf;
    const side = THREE.MathUtils.clamp(vf * rb.angvel().y, -TIP.maxAccel, TIP.maxAccel);      // turning left throws the top to the right
    const c = tip.com = centreOfMass();
    swing(tip.pitch, along, c.x - D.rearOmniX.value, D.frontOmniX.value - c.x, c.h, dt);      // +: nose up, on the rear wheels
    swing(tip.roll, side, D.trackWidth.value / 2, D.trackWidth.value / 2, c.h, dt);           // +: top to the right, on the right wheels
    for (const st of [tip.pitch, tip.roll]) if (Math.abs(st.ang) >= TIP.over) { st.ang = Math.sign(st.ang) * 1.5; st.vel = 0; tip.over = true; }
  }
  const mTilt = new THREE.Matrix4(), mTmp = new THREE.Matrix4(), mBody = new THREE.Matrix4(), ONE = new THREE.Vector3(1, 1, 1);
  // the tilt as a transform in the robot's own frame: pitch about the wheels still down, then roll likewise
  function tiltMatrix() {
    const px = tip.pitch.ang > 0 ? D.rearOmniX.value : D.frontOmniX.value, pz = Math.sign(tip.roll.ang) * D.trackWidth.value / 2;
    mTilt.makeTranslation(0, 0, pz).multiply(mTmp.makeRotationX(tip.roll.ang)).multiply(mTmp.makeTranslation(0, 0, -pz));
    return mTilt.multiply(mTmp.makeTranslation(px, 0, 0)).multiply(mTmp.makeRotationZ(tip.pitch.ang)).multiply(mTmp.makeTranslation(-px, 0, 0));
  }
  const freeSpeed = D.motorCartridgeRpm.value * D.externalRatio.value / 60 * Math.PI * D.wheelDiameter.value * IN; // m/s
  // V5 11 W motor with the 600 rpm cartridge stalls at about 0.35 N*m; four motors through 36:48.
  const stallForce = 4 * 0.35 / D.externalRatio.value / (D.wheelDiameter.value / 2 * IN);
  const grip = 1.0 * mass * 9.81;
  const track = D.trackWidth.value * IN;

  // ---- intake ----
  // While the intake runs, a Pin or Cup in front of the mouth is drawn in, carried through the robot to the claw and
  // held there; reversing the intake lets go. This follows how these robots work (team notebook slides 639-640 and
  // the Override robot breakdowns listed in RESEARCH.md): objects lying on the tiles are pulled straight in, a
  // standing Cup - with or without a Pin in it - is tipped in top first by the flex wheels, a Pin ends up poking
  // through the claw's aligner plate and a Cup rides behind it on the half the rollers grip.
  const lenOf = (o) => (o.kind === 'pin' ? P.height : C.height);
  const path = robot.intakePath();
  const NEST = P.height / 2 - P.halfHeight + C.height / 2;         // Pin middle to Cup middle when the Pin sits in the Cup (3.56)
  // A Cup on its own cannot pass the 2.2 in hole in the aligner plate, so it stops with its rim on the plate: its
  // middle is this far behind the Pin seat (2.44).
  const CUP_STOP = C.height / 2 - R.claw.pinCentreAheadOfPlate.value;
  const GRAB = { radius: 1.4, below: 4.4, above: 1.0, speed: 10 };   // claw pick-up zone around the pin seat (inches) and draw-in speed
  // Mouth zones, robot-local inches. "stand" is where the flex wheels reach a standing object; between
  // standHalfWidth and funnelHalfWidth the guide wheels and the spinning rollers draw it toward the middle.
  const INTAKE = { pullSpeed: 14, carrySpeed: 16, mouthFrom: 7.8, mouthTo: 12.6, halfWidth: 3.6, maxHeight: 3.4, standFrom: 8.2, standTo: 12.4, standHalfWidth: 2.9, funnelHalfWidth: 4.4, lean: 0.6 };
  const EXIT = new THREE.Vector3(12.7, 1.75, 0);                    // where an object run back out of the intake is let go
  let refused = null;                                               // last thing the intake could not take, for the status line
  let noGrab = 0;                                                   // seconds left before the claw may pick up again after letting go
  const vA = new THREE.Vector3(), vB = new THREE.Vector3(), vC = new THREE.Vector3(), vD = new THREE.Vector3(), qA = new THREE.Quaternion(), qB = new THREE.Quaternion(), mInv = new THREE.Matrix4();
  const UP = new THREE.Vector3(0, 1, 0);
  const has = (kind) => carried.some((c) => c.o.kind === kind);
  function setCarried(o, on) {
    o.carried = on;
    if (typeof o.body.setEnabled === 'function') o.body.setEnabled(!on);
    else for (let i = 0; i < o.body.numColliders(); i++) o.body.collider(i).setEnabled(!on);
  }
  // world pose of a free object: middle and bottom->top axis, both also in the robot's frame
  function sense(o) {
    const t = o.body.translation(), r = o.body.rotation();
    qB.set(r.x, r.y, r.z, r.w);
    const axis = new THREE.Vector3(0, 1, 0).applyQuaternion(qB);
    const mid = new THREE.Vector3(t.x / IN, t.y / IN, t.z / IN).addScaledVector(axis, lenOf(o) / 2);
    return { axis, mid, local: mid.clone().applyMatrix4(mInv), lax: axis.clone().transformDirection(mInv), baseY: Math.min(t.y / IN, t.y / IN + axis.y * lenOf(o)) };
  }
  function take(o, s, lead) { setCarried(o, true); carried.push({ o, lead, s: 0, dir: 1, from: s.local.clone(), a0: s.lax.clone(), state: 'transit' }); }
  // Where each carried object rides, as a distance behind the Pin seat along the claw's axis. The first one in goes
  // to the stop - a Pin pokes through the aligner plate, a Cup stops with its rim on the plate - and the second
  // nests onto the first. So Pin-then-Cup is Cup-lowest once the claw is raised (it goes onto a Placed Pin) and
  // Cup-then-Pin is Pin-lowest (it goes into a Goal or an open Cup).
  function station(c) {
    const base = carried[0].o.kind === 'pin' ? 0 : CUP_STOP;
    return carried[0] === c ? base : base + NEST;
  }
  const routeOf = (c) => { const pts = [c.from, ...(c.via ?? []), ...path.slice(c.skip ?? 1)], end = pts[pts.length - 1]; pts[pts.length - 1] = end.clone().setX(end.x + station(c)); return pts; };
  const routeLength = (c) => { const pts = routeOf(c); let d = 0; for (let i = 0; i < pts.length - 1; i++) d += pts[i].distanceTo(pts[i + 1]); return d; };
  // What the claw holds is out of the physics as a body, so while it sits in the claw a copy of its shape rides on
  // the robot instead. It pushes loose objects and is stopped by Goals and walls, like the real thing.
  function holdShapes(c) {
    const descs = c.o.kind === 'pin' ? pinColliders() : cupColliders();
    c.q = new THREE.Quaternion();
    c.cols = descs.map((d, i) => ({ col: world.createCollider(d.setDensity(0), rb), p: new THREE.Vector3(),
      off: c.o.kind === 'cup' && i === descs.length - 1 ? new THREE.Vector3(0, C.height / 2, 0) : null }));   // the Cup's web sits at mid-height
  }
  function dropShapes(c) { if (c.cols) { for (const s of c.cols) world.removeCollider(s.col, false); c.cols = null; } }
  // put those shapes where the model now holds the objects (robot frame)
  function syncHeld() {
    const seat = robot.pinSeat();
    for (const c of carried) {
      if (c.state !== 'held') continue;
      if (!c.cols) holdShapes(c);
      vB.copy(seat.axis).multiplyScalar(c.lead);
      vA.copy(seat.position).addScaledVector(seat.axis, -station(c)).addScaledVector(vB, -lenOf(c.o) / 2);     // its foot
      c.q.setFromUnitVectors(UP, vB);
      const rot = { x: c.q.x, y: c.q.y, z: c.q.z, w: c.q.w };
      for (const s of c.cols) {
        s.p.copy(vA); if (s.off) s.p.add(vC.copy(s.off).applyQuaternion(c.q));
        s.col.setTranslationWrtParent({ x: s.p.x * IN, y: s.p.y * IN, z: s.p.z * IN });
        s.col.setRotationWrtParent(rot);
      }
    }
  }
  // let a carried object go where it is drawn, moving at `speed` in/s along `dirLocal` (robot frame) plus the robot's own motion
  function free(c, speed, dirLocal) {
    dropShapes(c);
    const p = c.o.mesh.position, q = c.o.mesh.quaternion, rv = rb.linvel();
    setCarried(c.o, false);
    c.o.body.setTranslation({ x: p.x * IN, y: p.y * IN, z: p.z * IN }, true);
    c.o.body.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, true);
    vC.copy(dirLocal).transformDirection(robot.group.matrixWorld).multiplyScalar(speed * IN);
    c.o.body.setLinvel({ x: rv.x + vC.x, y: vC.y, z: rv.z + vC.z }, true);
    c.o.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    carried.splice(carried.indexOf(c), 1);
  }
  // point and direction of travel (inward) at distance c.s along its route; true once it is at the end
  function along(c, out, dir) {
    const pts = routeOf(c);
    let s = Math.max(0, c.s);
    for (let i = 0; i < pts.length - 1; i++) {
      const d = pts[i].distanceTo(pts[i + 1]);
      if (s <= d || i === pts.length - 2) { const t = Math.min(1, s / d); out.lerpVectors(pts[i], pts[i + 1], t); dir.subVectors(pts[i + 1], pts[i]).normalize(); return s >= d; }
      s -= d;
    }
    return true;
  }
  // place an object (mesh) with its middle at `centre` and its bottom->top axis along `axis`, robot-local
  function placeLocal(o, centre, axis) {
    const m = robot.group.matrixWorld;
    vC.copy(axis).transformDirection(m);
    qA.setFromUnitVectors(UP, vC);
    vD.copy(centre).applyMatrix4(m).addScaledVector(vC, -lenOf(o) / 2);
    o.mesh.position.copy(vD); o.mesh.quaternion.copy(qA);
  }
  function updateIntake(dt) {
    const st = robot.state;
    robot.group.updateMatrixWorld(true);
    const m = robot.group.matrixWorld; mInv.copy(m).invert();
    const clawReady = st.clawDeg < 8 && st.liftDeg < 150;
    if (st.intake > 0 && clawReady) {
      const rv = rb.linvel();
      // standing objects reached by the flex wheels: a Cup, the Pin standing in it, or a Pin on its own
      for (const o of dyn) {
        if (o.carried || has(o.kind)) continue;
        const s = sense(o);
        if (Math.abs(s.axis.y) < INTAKE.lean || s.baseY > 1.0 || s.local.x < INTAKE.standFrom || s.local.x > INTAKE.standTo + 1.0 || Math.abs(s.local.z) > INTAKE.funnelHalfWidth) continue;
        if (Math.abs(s.local.z) > INTAKE.standHalfWidth || s.local.x > INTAKE.standTo) {
          // close but not lined up: drawn toward the middle of the mouth instead of being shoved away
          const vx = s.local.x > INTAKE.standTo ? -8 : 0, vz = Math.abs(s.local.z) > INTAKE.standHalfWidth ? -9 * Math.sign(s.local.z) : -3 * s.local.z;
          vC.set(vx, 0, vz).transformDirection(m).multiplyScalar(Math.hypot(vx, vz) * IN);
          o.body.setLinvel({ x: rv.x + vC.x, y: o.body.linvel().y, z: rv.z + vC.z }, true);
          continue;
        }
        let rider = null, rs = null;
        if (o.kind === 'cup') for (const p of dyn) {            // a Pin standing in this Cup comes in with it
          if (p.carried || p.kind !== 'pin') continue;
          const q = sense(p);
          if (Math.abs(q.axis.y) > 0.8 && Math.hypot(q.mid.x - s.mid.x, q.mid.z - s.mid.z) < 1.0 && Math.abs(q.mid.y - s.mid.y - NEST) < 1.0) { rider = p; rs = q; break; }
        }
        if (rider && has('pin')) { refused = { why: 'pair', t: performance.now() }; continue; }   // no room for its Pin: leave the pair alone
        if (rider) take(rider, rs, rs.axis.y > 0 ? 1 : -1);      // the Pin sticks out of the top, so it goes in first
        take(o, s, s.axis.y > 0 ? 1 : -1);                       // its upper end tips into the robot first
        if (rider) {                                             // they travel as one: both reach their place at the same moment
          const a = carried[carried.length - 2], b = carried[carried.length - 1], gap = routeLength(a) - routeLength(b);
          if (gap > 0) a.s = gap; else b.s = -gap;
        }
        break;
      }
      // objects lying in front of the mouth
      for (const o of dyn) {
        if (o.carried || has(o.kind)) continue;                  // room for one Pin and one Cup
        const s = sense(o), local = s.local, lax = s.lax;
        if (local.x < INTAKE.mouthFrom || local.x > INTAKE.mouthTo || Math.abs(local.z) > INTAKE.halfWidth || local.y > INTAKE.maxHeight || Math.abs(lax.y) >= INTAKE.lean) continue;
        const lead = lax.x < 0 ? 1 : -1;                         // +1: its top end points into the robot
        const err = Math.atan2(lead * lax.z, -lead * lax.x);     // yaw off the robot's centre line
        // the spinning rollers and the pods funnel it: pull it in and straighten it
        vC.set(-INTAKE.pullSpeed, 0, -6 * local.z).transformDirection(m).multiplyScalar(Math.hypot(INTAKE.pullSpeed, 6 * local.z) * IN);
        o.body.setLinvel({ x: rv.x + vC.x, y: o.body.linvel().y, z: rv.z + vC.z }, true);
        const av = o.body.angvel(); o.body.setAngvel({ x: av.x * 0.5, y: -8 * err + rb.angvel().y, z: av.z * 0.5 }, true);
        // a Cup is short and wide enough to come in whichever way it lies; a Pin has to be pointing in
        const reach = o.kind === 'cup' ? Math.abs(lax.x) * C.height / 2 + (1 - Math.abs(lax.x)) * C.rimDiameter / 2 : Math.abs(lax.x) * lenOf(o) / 2;
        // (the mouth is 7 in wide and a flange is 3.16, so it does not have to be dead centre; two Pins arriving
        // side by side would otherwise hold each other out)
        if (local.x - reach < I.floorRollerX.value + 0.9 && Math.abs(local.z) < 2.2 && (o.kind === 'cup' || Math.abs(err) < 0.7)) take(o, s, lead);
      }
    }
    // Claw pick-up (the team's "pickup stand", controls.cpp:75-125): the claw comes down from its raised angle
    // onto a standing Pin with the rollers running in. The Cup that Pin stands in comes with it as one piece.
    // A Pin with no Cup of its own (one Placed in a Goal, say) is taken alone, or into a Cup the claw holds.
    const seat = robot.pinSeat();
    noGrab = Math.max(0, noGrab - dt);                          // just let go: do not snatch the same object straight back
    if (st.rollers >= 1 && st.clawDeg > 80 && st.clawDeg < 96 && !has('pin') && noGrab <= 0) {
      const seatW = seat.position.clone().applyMatrix4(m), axisW = seat.axis.clone().transformDirection(m);
      for (const o of dyn) {
        if (o.carried || o.kind !== 'pin') continue;
        const s = sense(o);
        const dot = s.axis.dot(axisW); if (Math.abs(dot) < 0.9) continue;
        // the Cup this Pin stands in: its middle is one nest-length below the Pin's
        let cup = null, cdot = 1;
        vD.copy(s.mid).addScaledVector(s.axis, -Math.sign(s.axis.y) * NEST);
        for (const q of dyn) {
          if (q.carried || q.kind !== 'cup') continue;
          const cs = sense(q);
          if (cs.mid.distanceTo(vD) < 1.0 && Math.abs(cs.axis.dot(s.axis)) > 0.9) { cup = q; cdot = cs.axis.dot(axisW); break; }
        }
        const behind = !cup && carried.length ? CUP_STOP + NEST : 0;
        vB.copy(s.mid).sub(seatW);
        const alongAxis = vB.dot(axisW) + behind, lateral = vB.addScaledVector(axisW, -vB.dot(axisW)).length();
        if (lateral > GRAB.radius || alongAxis < -GRAB.below || alongAxis > GRAB.above) continue;
        if (cup && has('cup')) { refused = { why: 'pair', t: performance.now() }; continue; }   // both or neither
        setCarried(o, true);
        carried.push({ o, lead: dot > 0 ? 1 : -1, offset: alongAxis, state: 'grab' });
        if (cup) { setCarried(cup, true); carried.push({ o: cup, lead: cdot > 0 ? 1 : -1, offset: alongAxis, state: 'grab' }); }
        break;
      }
    }
    // carry and hold
    let raise = 0;
    for (let i = carried.length - 1; i >= 0; i--) {
      const c = carried[i];
      if (c.state === 'transit') {
        if (c.dir < 0 && st.intake > 0) c.dir = 1;               // running in again catches it on the way out
        // A match load is not carried at first: it falls out of the Loader's tube, lands on the ramp, slides down
        // it and drops off its foot behind the front roller; only then do the rollers have it. A Pin and its Cup
        // go as one piece, so the one in front sets the speed for both.
        let loose = false;
        if (c.grp && c.dir > 0) {
          const g = c.grp, ref = g.leader.s - g.leader.s0; g.fresh = false;
          loose = ref < g.fall + g.slide + g.off;
          c.loose = loose;                                       // still falling or on the ramp: the rollers do not have it yet
          if (g.leader === c) {
            if (ref < g.fall) g.v = Math.min(g.v + G_IN * dt, 150);
            else if (ref < g.fall + g.slide) { if (g.phase < 1) { g.phase = 1; g.v *= g.slope; } g.v += g.accel * dt; }
            else if (loose) g.v = Math.min(g.v + G_IN * 0.6 * dt, 90);
            else g.v = INTAKE.carrySpeed;
          }
          c.s += g.v * dt;
        } else c.s += c.dir * INTAKE.carrySpeed * dt;
        const done = along(c, vA, vB);
        if (done) c.s = Math.min(c.s, routeLength(c));
        // it swings from the way it was lying or standing to pointing along its path over the first few inches
        const k = Math.min(1, Math.max(0, c.s) / 4), blend = k * k * (3 - 2 * k);
        vB.multiplyScalar(c.lead).lerp(c.a0, 1 - blend).normalize();
        placeLocal(c.o, vA, vB);
        const d = (vA.x - I.upperRollerX.value) / 2.0;
        // what passes under the front roller lifts the floating arm; a load still on the ramp is on top of the arm
        if (!loose) raise = Math.max(raise, I.armMaxRaise.value * (c.o.kind === 'pin' ? 1 : 0.8) * Math.exp(-d * d));
        if (c.dropped && !c.via && vA.y > path[2].y + 0.6) raise = I.armMaxRaise.value;      // dropped straight in behind it (no ramp given)
        if (c.dir < 0 && c.s <= 0) free(c, 15, vB.set(1, 0, 0));  // back out of the front
        else if (done && c.dir > 0 && clawReady) c.state = 'held';
      } else if (c.state === 'grab') {
        c.offset += Math.sign(-c.offset) * Math.min(Math.abs(c.offset), GRAB.speed * dt);
        placeLocal(c.o, vA.copy(seat.position).addScaledVector(seat.axis, c.offset - station(c)), vB.copy(seat.axis).multiplyScalar(c.lead));
        if (Math.abs(c.offset) < 1e-3) c.state = 'held';
      } else {
        placeLocal(c.o, vA.copy(seat.position).addScaledVector(seat.axis, -station(c)), vB.copy(seat.axis).multiplyScalar(c.lead));
      }
    }
    robot.setArm(raise);
    syncHeld();
    // Rollers out (the team code runs the intake and the claw rollers together, controls.cpp:139-146).
    // Claw down: the whole intake runs backward and what it holds goes back out of the front.
    // Claw raised: the claw rollers push it out the way it came in - down onto a Goal or a stack.
    if (st.intake < 0 && clawReady) {
      for (const c of carried) {
        if (c.state === 'held') { dropShapes(c); c.skip = 1; c.dropped = false; c.via = null; c.grp = null; c.from = EXIT.clone(); c.a0 = new THREE.Vector3(-c.lead, 0, 0); c.state = 'transit'; c.dir = -1; c.s = routeLength(c); }
        else if (c.state === 'transit') c.dir = -1;
      }
    } else if (st.rollers < 0 && !clawReady) {
      for (let i = carried.length - 1; i >= 0; i--) if (carried[i].state === 'held') { free(carried[i], st.clawDeg > 45 ? 10 : 0, vB.copy(seat.axis).negate()); noGrab = 1.0; }
    }
  }
  // ---- nesting ----
  // The manual says Pins and Cups nest with each other and with Goals (SC2) but only dimensions their outsides.
  // Built as plain shells they sit loose and a stack leans a few degrees per level, which real stacks six high
  // (RESEARCH.md, the Skills record runs) plainly do not. So a Pin standing in a Goal or a Cup, and a Cup standing
  // over a Pin, is steered gently onto the axis of what it stands in, the way matching cones centre each other.
  // It only acts on an object that is already at least 0.8 in inside its seat, less than 0.75 in off the axis and
  // tilted less than about 15 degrees, so anything knocked harder than that still falls (ASSUMPTIONS.md A36).
  const NEST_ASSIST = { blend: 0.2, maxSin: 0.26, maxSlide: 0.75, inserted: 0.8, depth: P.halfHeight + 0.3, maxSpeed: 8, maxSpin: 2 };
  const goalSeats = Object.values(field.goals).map((g) => ({ p: new THREE.Vector3(g.position.x, g.userData.height, g.position.z), b: UP }));
  const nA = new THREE.Vector3(), nD = new THREE.Vector3(), nE = new THREE.Vector3();
  function endsOf(o) {
    const t = o.body.translation(), r = o.body.rotation();
    qB.set(r.x, r.y, r.z, r.w);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(qB), a = new THREE.Vector3(t.x / IN, t.y / IN, t.z / IN), b = a.clone().addScaledVector(up, lenOf(o));
    return up.y < 0 ? { o, low: b, high: a, up: up.negate() } : { o, low: a, high: b, up };
  }
  // The correction of one object is applied to it and, as one rigid piece, to everything standing in it (`riders`).
  // Before, each object was steered on its own: straightening a Pin low in a stack meant shoving the whole
  // column above it sideways through its contacts, the engine pushed back, and the stack came to rest leaning
  // (about 1.3 degrees at nine objects high).
  const qK = new THREE.Quaternion(), nP = new THREE.Vector3(), nS = new THREE.Vector3(), QI = new THREE.Quaternion();
  function nestMove(X, pivot, q, shift, seen) {
    if (seen.has(X)) return;
    seen.add(X);
    const body = X.o.body, t = body.translation(), r = body.rotation(), lv = body.linvel(), av = body.angvel();
    nP.set(t.x / IN, t.y / IN, t.z / IN).sub(pivot).applyQuaternion(q).add(pivot).add(shift);
    qB.copy(q).multiply(qA.set(r.x, r.y, r.z, r.w)).normalize();
    if (!(Number.isFinite(nP.x + nP.y + nP.z) && Number.isFinite(qB.x + qB.y + qB.z + qB.w))) return;      // never hand the engine a bad pose
    body.setTranslation({ x: nP.x * IN, y: nP.y * IN, z: nP.z * IN }, true);
    body.setRotation({ x: qB.x, y: qB.y, z: qB.z, w: qB.w }, true);
    body.setLinvel({ x: lv.x * 0.7, y: lv.y, z: lv.z * 0.7 }, true);
    body.setAngvel({ x: av.x * 0.7, y: av.y, z: av.z * 0.7 }, true);
    for (const e of [X.low, X.high]) e.sub(pivot).applyQuaternion(q).add(pivot).add(shift);
    X.up.applyQuaternion(q);
    for (const rider of X.riders) nestMove(rider, pivot, q, shift, seen);
  }
  function nestAssist() {
    const free = dyn.filter((o) => !o.carried);
    if (!free.some((o) => !o.body.isSleeping())) return;
    const all = free.map(endsOf);
    // first, what each one stands in: a Goal (Pins only), or the open end of the other kind of object
    const fits = (A, p, b) => { nA.copy(A.low).sub(p); const s = nA.dot(b); return s < -NEST_ASSIST.inserted && s > -NEST_ASSIST.depth && nA.addScaledVector(b, -s).length() < NEST_ASSIST.maxSlide; };
    for (const A of all) {
      A.riders = []; A.goal = null; A.under = null;
      if (A.up.y < 0.9) continue;
      if (A.o.kind === 'pin') A.goal = goalSeats.find((g) => fits(A, g.p, g.b)) || null;
      if (!A.goal) A.under = all.find((x) => x !== A && x.o.kind !== A.o.kind && x.up.y > 0.9 && fits(A, x.high, x.up)) || null;
    }
    for (const A of all) if (A.under) A.under.riders.push(A);
    // then from the bottom of each stack upward, so a level is straightened after the one it stands in
    const seated = all.filter((A) => A.goal || A.under).sort((a, b) => a.low.y - b.low.y);
    for (const A of seated) {
      if (A.o.body.isSleeping()) continue;
      const p = A.goal ? A.goal.p : A.under.high, b = A.goal ? A.goal.b : A.under.up;
      nA.copy(A.low).sub(p); nD.copy(nA).addScaledVector(b, -nA.dot(b));      // how far its foot is off the seat's axis
      nE.copy(A.up).cross(b);                                                 // turn that would stand it along the axis
      // close enough: 0.002 in and about 0.03 degrees (it used to be 0.02 in and 0.6 degrees, which let a Cup
      // settle visibly crooked on its Pin with everything above following it)
      if (nE.length() > NEST_ASSIST.maxSin || (nD.length() < 0.002 && nE.length() < 0.0005)) continue;
      // only while it is settling: something being pushed or still dropping is left to the physics
      const lv = A.o.body.linvel(), av = A.o.body.angvel();
      if (Math.hypot(lv.x, lv.y, lv.z) > NEST_ASSIST.maxSpeed * IN || Math.hypot(av.x, av.y, av.z) > NEST_ASSIST.maxSpin) continue;
      // a fifth of the way onto the axis each step, moved directly so that friction in the seat cannot hold it off:
      // turned about its own foot, and slid sideways
      const k = NEST_ASSIST.blend;
      qK.copy(QI).slerp(qA.setFromUnitVectors(A.up, b), k);
      nS.set(-k * nD.x, 0, -k * nD.z);
      nestMove(A, A.low.clone(), qK, nS.clone(), new Set());
    }
  }
  // ---- coming to rest ----
  // A stack of nested Pins and Cups never quite stopped: the shells rock a hair in each other, the nesting above
  // nudges them back, and the engine's own "asleep" timer (2 s without movement, not adjustable from here) kept
  // being restarted. Real nested plastic holds still through friction. So a loose object that has been slower
  // than REST.speed and REST.spin for REST.time is put to rest where it is. The engine wakes it again by itself
  // the moment something that is moving touches it, so stacks still get knocked over. The limits are far below
  // anything that is falling or being pushed: a Pin leaning half a degree is past them in 0.05 s.
  const REST = { speed: 0.4, spin: 0.06, time: 0.35 };              // in/s, rad/s, s (ASSUMPTIONS.md A43)
  let restClock = 0;
  function comeToRest(dt) {
    for (const o of dyn) {
      if (o.carried) { o.quiet = 0; continue; }
      if (o.body.isSleeping()) { o.quiet = REST.time; continue; }
      const v = o.body.linvel(), w = o.body.angvel();
      o.quiet = Math.hypot(v.x, v.y, v.z) < REST.speed * IN && Math.hypot(w.x, w.y, w.z) < REST.spin ? (o.quiet || 0) + dt : 0;
    }
    // An object at rest that touches one still counting is woken by the engine on the next step. Its own count
    // is kept, so it goes straight back to rest, and the whole stack is at rest once its last member has
    // been still for long enough. Anything really moved has its count reset by the speed test above.
    // Done ten times a second, for every still object in the same step, rather than every step.
    restClock += dt;
    if (restClock < 0.1) return;
    restClock = 0;
    const ready = dyn.filter((o) => o.quiet >= REST.time && !o.body.isSleeping());
    if (!ready.length) return;
    // Something lying on the robot, or on a Loader's tube, cannot be put to rest: the robot never rests, so the
    // engine wakes it on the very next step, and being stopped dead and restarted ten times a second made it
    // buzz (up to 3 in/s). So what touches the robot is left to the engine, and so is anything that touches
    // one of those (a Pin in a Cup that lies on the robot).
    const byBody = new Map(dyn.map((o) => [o.body.handle, o]));
    const restless = new Set(), links = new Map();
    for (const o of ready) {
      const mine = links.get(o) ?? links.set(o, new Set()).get(o);
      for (let k = 0; k < o.body.numColliders(); k++) {
        const c = o.body.collider(k);
        world.contactPairsWith(c, (other) => {
          const b = other.parent(); if (!b || b.handle === o.body.handle || b.isFixed()) return;
          let touching = false;
          world.contactPair(c, other, (manifold) => { if (manifold.numContacts() > 0) touching = true; });
          if (!touching) return;
          const n = byBody.get(b.handle);
          if (n) mine.add(n); else restless.add(o);               // not a Pin or Cup: the robot, or a Loader's tube
        });
      }
    }
    for (let grew = true; grew;) { grew = false; for (const o of ready) if (!restless.has(o)) for (const n of links.get(o)) if (restless.has(n)) { restless.add(o); grew = true; break; } }
    for (const o of ready) if (!restless.has(o)) o.body.sleep();
  }
  // Put a new object straight into the intake (match loading through a Loader). `o` is { mesh, kind, colors | up }.
  function adopt(o) {
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(0, 1, 0).setLinearDamping(0.15).setAngularDamping(o.kind === 'pin' ? ASSUMED.pinAngularDamping : 0.5));
    for (const c of (o.kind === 'pin' ? pinColliders() : cupColliders())) world.createCollider(c, body);
    o.body = body; dyn.push(o);
    setCarried(o, true);
  }
  // `from` (robot frame) is where it is dropped from. Team 47874R loads through the raised Loader into the inside
  // of the intake - behind the front roller, onto the second stage - not through the front mouth (see
  // notebook slides 639 and 1041), so a dropped object joins the intake path at its third point.
  // `ramp` (robot frame: footX, footZ, length, angle) is the red plate on the intake arm. With it the load does
  // what the real one does: it falls from the tube onto
  // the ramp, slides down it under gravity and friction, and drops off the foot of the ramp behind the front
  // roller, where the rollers take it. Without `ramp` it goes straight from the tube to the intake as before.
  const RAMP_MU = 0.25;                     // plastic sliding on polycarbonate (assumed, A53)
  function feed(o, lead = 1, headStart = 0, from = null, ramp = null) {
    adopt(o);
    const start = from ? from.clone() : path[0].clone().setY(4.2);
    const c = { o, lead, s: headStart, s0: headStart, dir: 1, from: start, skip: from ? 2 : 1, dropped: !!from, state: 'transit' };
    if (from && ramp) {
      const u = new THREE.Vector3(Math.cos(ramp.angle), Math.sin(ramp.angle), 0), n = new THREE.Vector3(-u.y, u.x, 0);
      const r = o.kind === 'pin' ? 1.25 : 1.58;                              // how far its axis rides above the plate
      const t = THREE.MathUtils.clamp((start.x - ramp.footX) / u.x, 0.4, ramp.length);
      const land = new THREE.Vector3(ramp.footX, ramp.footZ, start.z).addScaledVector(u, t).addScaledVector(n, r);
      if (land.y > start.y - 0.2) land.y = start.y - 0.2;
      const foot = new THREE.Vector3(ramp.footX, ramp.footZ, start.z / 2).addScaledVector(n, r);
      c.via = [land, foot];
      const prev = carried[carried.length - 1];
      c.grp = prev?.grp?.fresh ? prev.grp : { v: 0, phase: 0, leader: c, fresh: true, fall: start.distanceTo(land), slide: land.distanceTo(foot), off: foot.distanceTo(path[2]),
        accel: Math.max(20, G_IN * (u.y - RAMP_MU * u.x)), slope: u.y };
      c.a0 = new THREE.Vector3(0, -lead, 0);                                  // it comes out of the tube end-on
    } else c.a0 = from ? path[2].clone().sub(start).normalize().multiplyScalar(lead) : new THREE.Vector3(-lead, 0, 0);
    carried.push(c);
  }
  // parking hold (see driveRobot): slower than this counts as stopped; a shove of more than slip in one step breaks it
  const PARK = { speed: 0.5, spin: 0.05, slip: 0.02 };
  let parked = null;
  // in/s and rad/s that one step may add to the robot. Ordinary contact adds a few in/s in a step, about thirty
  // times in a Skills run (the robot settling against a Goal or a Toggle); being flung adds 70. Limits of 0.5 and
  // 3 were tried first: they also caught the ordinary settling, and two drops in the tests then landed 0.5 in
  // off a Goal's axis instead of 0.15. So the limit sits between the two cases.
  const POP = { speed: 12, spin: 1.2 };
  let rampShape = null; const qRamp = new THREE.Quaternion(), zAxis = new THREE.Vector3(0, 0, 1);
  const api = {
    enabled: true, world, robot: rb, RAPIER, assumed: ASSUMED, pops: 0, slip: 0,
    // How far ahead of the middle of the drive base the robot's centre of mass is, in inches: the point it
    // turns about when it turns on the spot.
    get spinAhead() { return rb.localCom().x / IN; },
    rebuildObjects: buildObjects,
    // v: forward speed in in/s, w: yaw rate in rad/s (CCW seen from above)
    tipping: true,
    // tilt in degrees (pitch + = nose up, roll + = top to the right), whether it has gone over, and the centre of mass
    tip: () => ({ pitch: THREE.MathUtils.radToDeg(tip.pitch.ang), roll: THREE.MathUtils.radToDeg(tip.roll.ang), over: tip.over, com: tip.com }),
    centreOfMass,
    driveRobot(v, w, dt) {
      if (tip.over) { v = 0; w = 0; }                              // on its back: the wheels do nothing useful
      // Parked: asked to stand still and all but stopped. The pose is remembered and held in step(), the way
      // wheels that are not turning hold a robot through static grip. Without it a stopped robot crept and
      // twitched under anything resting on it (about 0.1 in in 3 s), which shook what it carried.
      {
        const lv0 = rb.linvel(), slow = Math.hypot(lv0.x, lv0.z) < PARK.speed * IN && Math.abs(rb.angvel().y) < PARK.spin;
        if (v === 0 && w === 0 && slow) { if (!parked) { const t = rb.translation(), r = rb.rotation(); parked = { x: t.x, z: t.z, r: { x: r.x, y: r.y, z: r.z, w: r.w } }; } }
        else parked = null;
      }
      const rot = rb.rotation(); const q = new THREE.Quaternion(rot.x, rot.y, rot.z, rot.w);
      const fwd = new THREE.Vector3(1, 0, 0).applyQuaternion(q), right = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
      const lv = rb.linvel(); const vel = new THREE.Vector3(lv.x, lv.y, lv.z);
      const vf = vel.dot(fwd), vs = vel.dot(right);
      const avail = Math.min(grip, stallForce * Math.max(0, 1 - Math.abs(vf) / freeSpeed) + (Math.sign(v * IN - vf) !== Math.sign(vf) ? stallForce : 0));
      const jf = THREE.MathUtils.clamp(mass * (v * IN - vf), -avail * dt, avail * dt);
      // The wheels resist side slip. api.slip (0 normally) makes the robot crab instead: for every inch it drives
      // it drifts that fraction of an inch to its right (negative: to its left), as a robot does whose wheels
      // or weight are not quite even. Used by the error tests.
      const js = THREE.MathUtils.clamp(mass * (api.slip * vf - vs), -grip * dt, grip * dt);
      rb.applyImpulse({ x: fwd.x * jf + right.x * js, y: 0, z: fwd.z * jf + right.z * js }, true);
      const inertia = mass * (0.19 * 0.19 + 0.16 * 0.16) / 3;
      const tmax = Math.min(grip, stallForce) * track / 2;
      const jw = THREE.MathUtils.clamp(inertia * (w - rb.angvel().y), -tmax * dt, tmax * dt);
      rb.applyTorqueImpulse({ x: 0, y: jw, z: 0 }, true);
    },
    clawCollides: true,
    clawSolid: () => clawSolid,
    solidCount,
    // Every collision shape that is switched on, for the "Collision shapes" view: what it belongs to, its shape
    // and where it is now (inches, scene frame). `id` stays the same for as long as the shape exists.
    shapes() {
      const out = [], T = RAPIER.ShapeType;
      world.forEachCollider((c) => {
        if (!c.isEnabled() || c.collisionGroups() === GHOST || c.handle === floorCol.handle) return;
        const b = c.parent(); if (!b || !b.isEnabled()) return;
        const sh = c.shape, p = c.translation(), q = c.rotation();
        const s = { id: c.handle, owner: b.handle === rb.handle ? 'robot' : b.isFixed() || b.isKinematic() ? 'field' : 'object', p: [p.x / IN, p.y / IN, p.z / IN], q: [q.x, q.y, q.z, q.w] };
        if (sh.type === T.Cuboid) s.half = [sh.halfExtents.x / IN, sh.halfExtents.y / IN, sh.halfExtents.z / IN];
        else if (sh.type === T.Cylinder) { s.radius = sh.radius / IN; s.halfHeight = sh.halfHeight / IN; }
        else if (sh.type === T.ConvexPolyhedron) s.points = Array.from(sh.vertices, (x) => x / IN);
        else return;
        out.push(s);
      });
      return out;
    },
    // Is the claw, or what it holds, inside a Goal or a wall at the pose the model is in right now? Used to stop
    // the lift and the claw pivot there, since the robot body cannot be pushed up or down out of the way.
    mechBlocked() {
      updateClaw(); syncHeld();
      const rq = rb.rotation(), rt = rb.translation();
      qR.set(rq.x, rq.y, rq.z, rq.w);
      const hit = (pLocal, qLocal, shape) => {
        vP.copy(pLocal).multiplyScalar(IN).applyQuaternion(qR);
        const q = qR.clone().multiply(qLocal);
        let found = false;
        world.intersectionsWithShape({ x: rt.x + vP.x, y: rt.y + vP.y, z: rt.z + vP.z }, { x: q.x, y: q.y, z: q.z, w: q.w }, shape, (other) => {
          const b = other.parent();
          if (other.handle !== floorCol.handle && b && (b.isFixed() || b.isKinematic())) found = true;
          return !found;
        });
        return found;
      };
      // everything that moves with the lift or the claw; the intake arm floats, so it never holds them up
      for (const part of moving) if (part.mover !== robot.intakeArm && (!part.claw || clawSolid) && hit(vA.copy(part.rp), part.rq, part.col.shape)) return true;
      for (const c of carried) if (c.cols) for (const s of c.cols) if (hit(s.p, c.q, s.col.shape)) return true;
      return false;
    },
    // The ramp (the red plate on the intake arm) at rest lies at `ramp.rest`. If the field is in its way there -
    // a wall, a Loader, a Goal, a Toggle - it bends up from its bottom edge: this returns the smallest angle at
    // which the plate is clear, found by halving, so its end lies on whatever it is pushed against.
    // A distance sensor's view: how far it is, in inches, from `origin` along `dir` (both in scene inches /
    // unit vector) to the first thing that is not the robot itself - a wall, a Goal, a Loader, a Toggle, a loose
    // Pin or Cup. null when nothing is within `max` inches.
    ray(origin, dir, max) {
      const hit = world.castRay(new RAPIER.Ray({ x: origin.x * IN, y: origin.y * IN, z: origin.z * IN }, { x: dir.x, y: dir.y, z: dir.z }), max * IN, true, undefined, undefined, undefined, rb,
        (col) => col.handle !== floorCol.handle);
      if (!hit) return null;
      return (hit.timeOfImpact ?? hit.toi) / IN;
    },
    rampAngle(ramp) {
      const rq = rb.rotation(), rt = rb.translation();
      qR.set(rq.x, rq.y, rq.z, rq.w);
      rampShape ??= new RAPIER.Cuboid(ramp.length / 2 * IN, 0.03 * IN, 1.8 * IN);
      const blocked = (a) => {
        vP.set(ramp.footX + Math.cos(a) * ramp.length / 2, ramp.footZ + Math.sin(a) * ramp.length / 2, 0).multiplyScalar(IN).applyQuaternion(qR);
        const q = qR.clone().multiply(qRamp.setFromAxisAngle(zAxis, a));
        let found = false;
        world.intersectionsWithShape({ x: rt.x + vP.x, y: rt.y + vP.y, z: rt.z + vP.z }, { x: q.x, y: q.y, z: q.z, w: q.w }, rampShape, (other) => {
          const b = other.parent();
          if (other.handle !== floorCol.handle && b && b.handle !== rb.handle && (b.isFixed() || b.isKinematic())) found = true;
          return !found;
        });
        return found;
      };
      if (!blocked(ramp.rest)) return ramp.rest;
      let lo = ramp.rest, hi = 1.45;                     // 83 degrees: as far up as it is allowed to fold
      if (blocked(hi)) return hi;
      for (let k = 0; k < 11; k++) { const mid = (lo + hi) / 2; if (blocked(mid)) lo = mid; else hi = mid; }
      return hi;
    },
    step(dt) {
      updateClaw();
      for (const l of loaderSlides) if (l.raise !== l.ld.userData.raise) { l.raise = l.ld.userData.raise; l.slide.setNextKinematicTranslation({ x: l.at.x, y: l.raise * l.lift * IN, z: l.at.z }); }
      nestAssist();
      api.acc = Math.min((api.acc || 0) + dt, 4 / 120);
      let steps = 0;
      while (api.acc >= world.timestep) {
        const lv0 = rb.linvel(), s0 = Math.hypot(lv0.x, lv0.z), w0 = Math.abs(rb.angvel().y);
        world.step(); api.acc -= world.timestep; steps++;
        // Nothing on the field can speed the robot up: the Goals, walls and Loaders are fixed and a Pin weighs a
        // hundredth of what it does. So a step that leaves the robot faster than it went in is the contact
        // solver throwing it out of something it was pressed into. Seen in a Skills test: seated on a Goal 0.04 in
        // deeper than usual, then flung 14 in forward in a quarter of a second. Whatever a step adds beyond
        // POP.speed and POP.spin is taken off again, and counted in `pops`.
        const lv1 = rb.linvel(), s1 = Math.hypot(lv1.x, lv1.z), cap = s0 + POP.speed * IN;
        if (s1 > cap) { const k = cap / s1; rb.setLinvel({ x: lv1.x * k, y: lv1.y, z: lv1.z * k }, true); api.pops++; }
        const av1 = rb.angvel(), wCap = w0 + POP.spin;
        if (Math.abs(av1.y) > wCap) { rb.setAngvel({ x: av1.x, y: Math.sign(av1.y) * wCap, z: av1.z }, true); api.pops++; }
        if (parked) {
          // held unless something shoves it further in one step than static grip would allow
          const t = rb.translation();
          if (Math.hypot(t.x - parked.x, t.z - parked.z) > PARK.slip * IN) parked = null;
          else { rb.setTranslation({ x: parked.x, y: 0, z: parked.z }, false); rb.setRotation(parked.r, false); rb.setLinvel({ x: 0, y: 0, z: 0 }, false); rb.setAngvel({ x: 0, y: 0, z: 0 }, false); }
        }
      }
      stepTip(steps * world.timestep);
      comeToRest(steps * world.timestep);
      for (const o of dyn) {
        if (o.carried) continue;
        const p = o.body.translation(), r = o.body.rotation();
        o.mesh.position.set(p.x / IN, p.y / IN, p.z / IN); o.mesh.quaternion.set(r.x, r.y, r.z, r.w);
      }
      const p = rb.translation(), r = rb.rotation();
      robot.group.position.set(p.x / IN, 0, p.z / IN); robot.group.quaternion.set(r.x, r.y, r.z, r.w);
      if (tip.pitch.ang !== 0 || tip.roll.ang !== 0) {             // draw it tilted about the wheels that are still down
        mBody.compose(robot.group.position, robot.group.quaternion, ONE).multiply(tiltMatrix());
        mBody.decompose(robot.group.position, robot.group.quaternion, vP);
      }
      pose.x = p.x / IN + FIELD.centre; pose.y = FIELD.centre - p.z / IN; pose.heading = 2 * Math.atan2(r.y, r.w);
      updateIntake(Math.min(dt, 0.05));
    },
    // run the world forward without rendering (used to let the starting layout settle)
    settle(steps = 240) { for (let i = 0; i < steps; i++) world.step(); api.step(0); },
    bodies: () => dyn, feed,
    // start with an object already in the claw (the Preload, SG5)
    hold(o, lead = 1) { adopt(o); carried.push({ o, lead, state: 'held' }); },
    // what the robot holds, in the order it went in (the first one is against the claw's stop)
    carried: () => carried.map((c) => ({ kind: c.o.kind, state: c.state === 'transit' && c.dir < 0 ? 'out' : c.state, colors: c.o.colors, up: c.o.up, loose: c.state === 'transit' && !!c.loose })),
    // how far what the claw holds reaches behind the Pin seat (below it once the claw is raised), and which kind is lowest
    heldReach() { let below = 0, bottom = null; for (const c of carried) { const b = station(c) + lenOf(c.o) / 2; if (b > below) { below = b; bottom = c.o.kind; } } return { below, bottom }; },
    refused: () => refused,
    // put the robot back at a pose (drawing-frame inches, heading in radians) with nothing moving
    resetRobot(x, y, heading) {
      const p = toScene(x, y); parked = null;
      tip.pitch.ang = tip.pitch.vel = tip.roll.ang = tip.roll.vel = 0; tip.over = false; tip.prevVf = 0;
      rb.setTranslation({ x: p.x * IN, y: 0, z: p.z * IN }, true); rb.setRotation(qy(heading), true);
      rb.setLinvel({ x: 0, y: 0, z: 0 }, true); rb.setAngvel({ x: 0, y: 0, z: 0 }, true);
    },
  };
  // Objects are created asleep at their exact manual positions and wake when something touches them.
  return api;
}
