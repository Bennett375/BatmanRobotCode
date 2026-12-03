// Live Robot Skills score, read from where the objects actually are.
// Rules implemented (game manual v2.1): SC2 Placed (p27-28), SC3 visible Pin Halves (p29), SC4 / Toggle glossary
// entry "viewed from inside the Field" (p29, p156), SC5 / RSC3 Ownership (p30, p59), SC6 Robot in Midfield (p31),
// RSC3 point values (p59): 5 per Scored red or blue Pin Half, 10 per Scored yellow Pin Half, 8 for the Robot
// ending in the Midfield.
import * as THREE from 'three';
import { GOALS, GOAL_DIMS as G, PIN_DIMS as P, CUP_DIMS as C, TAPE } from './field-data.js';

export const POINTS = { colourHalf: 5, yellowHalf: 10, robotInMidfield: 8 };   // RSC3 table
const UPRIGHT = 0.8;          // |axis.y| above this counts as standing in a stack (about 37 degrees of lean)
const NEST_RADIUS = 1.0;      // how far off-centre a nested part may sit (inches); the Cup rim is 1.58 in radius

const tmp = new THREE.Vector3();
function describe(o) {
  const len = o.kind === 'pin' ? P.height : C.height;
  const axis = new THREE.Vector3(0, 1, 0).applyQuaternion(o.mesh.quaternion);
  const a = o.mesh.position.clone(), b = a.clone().addScaledVector(axis, len);
  const flipped = axis.y < 0;                                  // its "top" end is the lower one
  const low = flipped ? b : a, high = flipped ? a : b;
  // colour of the lower and upper half as it stands now
  let halves;
  if (o.kind === 'pin') halves = flipped ? [o.colors[1], o.colors[0]] : [o.colors[0], o.colors[1]];
  else { const other = o.up === 'gray' ? 'clear' : 'gray'; halves = flipped ? [o.up, other] : [other, o.up]; }
  return { o, upright: Math.abs(axis.y) > UPRIGHT, low, high, mid: a.clone().lerp(b, 0.5), halves };
}
const flat = (p, q) => Math.hypot(p.x - q.x, p.z - q.z);

// Robot footprint sample points in its own frame (stowed outline), used for SC6.
const FOOT = [];
for (const x of [-7.5, -3, 1.5, 6, 9.9]) for (const z of [-6.7, 0, 6.7]) FOOT.push(new THREE.Vector3(x, 0, z));

export function scoreSkills({ field, objects, robot, robotAtToggle = () => false }) {
  const parts = objects.filter((o) => !o.carried).map(describe);
  const pins = parts.filter((d) => d.o.kind === 'pin' && d.upright), cups = parts.filter((d) => d.o.kind === 'cup' && d.upright);

  // SC6: the Robot is in the Midfield if any part of it is inside the Midfield, which the glossary bounds by the
  // INNER edges of the white tape square (p152).
  const half = (TAPE.midfieldOutside - 2 * TAPE.width) / Math.SQRT2;
  robot.group.updateMatrixWorld(true);
  const robotInMidfield = FOOT.some((p) => { tmp.copy(p).applyMatrix4(robot.group.matrixWorld); return Math.abs(tmp.x) + Math.abs(tmp.z) <= half; });

  // SC4 + glossary: a Toggle's colour is the face seen from inside the Field; it does not count while a Robot touches it.
  const toggles = {};
  for (const [id, tg] of Object.entries(field.toggles)) {
    const def = tg.userData.def, touching = robotAtToggle(id), moving = !!tg.userData.turning || !!tg.userData.unseated;   // SC4: turning or between faces = not seated
    const colour = touching || moving ? 'yellow' : tg.colorFacing(tg.userData.inwardIsPlusZ);
    toggles[def.quadrant] = { id, colour, own: def.side, matches: colour === def.side, touching, moving };
  }

  const goals = [];
  const tally = { red: 0, blue: 0, yellow: 0, yellowUnowned: 0, colourWrongQuadrant: 0, placedPins: 0, placedCups: 0 };
  for (const def of GOALS) {
    const mesh = field.goals[def.id], top = mesh.userData.height;
    const quadrantColour = def.quadrant === 'midfield' ? 'midfield' : def.quadrant.split('-')[0];
    const owned = def.quadrant === 'midfield' ? robotInMidfield : !!toggles[def.quadrant]?.matches;      // RSC3 a.iii
    const stack = [];
    // SC2 a: a Pin nested with the Goal (it breaks the plane of the Goal's opening); the Goal may hold one Pin Half.
    const inGoal = pins.filter((d) => flat(d.low, mesh.position) < G.holeDiameter / 2 + 0.2 && d.low.y < top - 0.05 && d.low.y > top - 3.4);
    let pin = inGoal.length === 1 ? inGoal[0] : null, hiddenLow = true, guard = 0;
    while (pin && guard++ < 12) {
      // SC2 b: a Cup nested with this Placed Pin (the Pin's upper half is inside the Cup's lower half)
      const cup = cups.find((d) => !stack.includes(d) && flat(d.low, pin.high) < NEST_RADIUS && d.low.y < pin.high.y - 0.05 && d.low.y > pin.mid.y - 1.2);
      // SC3: a half is visible unless it is nested in a Goal or in the opaque (gray) half of a Cup
      const lowVisible = !hiddenLow, highVisible = !(cup && cup.halves[0] === 'gray');
      stack.push({ kind: 'pin', halves: pin.halves, visible: [lowVisible, highVisible] });
      tally.placedPins++;
      [[pin.halves[0], lowVisible], [pin.halves[1], highVisible]].forEach(([colour, visible]) => {
        if (!visible) return;
        if (colour === 'yellow') { if (owned) tally.yellow++; else tally.yellowUnowned++; }
        else if (quadrantColour === 'midfield' || quadrantColour === colour) tally[colour]++;                 // RSC3 a.i, a.ii
        else tally.colourWrongQuadrant++;
      });
      if (!cup) break;
      stack.push(cup); tally.placedCups++;
      // the next Pin up: nested in the Cup's upper half, which may hold one Pin Half (SC2 a.ii)
      const next = pins.filter((d) => d !== pin && flat(d.low, cup.high) < NEST_RADIUS && d.low.y < cup.high.y - 0.05 && d.low.y > cup.mid.y - 0.6);
      hiddenLow = cup.halves[1] === 'gray';
      pin = next.length === 1 ? next[0] : null;
    }
    goals.push({ id: def.id, quadrant: def.quadrant, owned, pins: stack.filter((s) => s.kind === 'pin').length, cups: stack.filter((s) => s.kind !== 'pin').length });
  }

  const lines = [
    { label: 'Red Pin Halves', count: tally.red, each: POINTS.colourHalf },
    { label: 'Blue Pin Halves', count: tally.blue, each: POINTS.colourHalf },
    { label: 'Yellow Pin Halves (Owned)', count: tally.yellow, each: POINTS.yellowHalf },
    { label: 'Robot in Midfield', count: robotInMidfield ? 1 : 0, each: POINTS.robotInMidfield },
  ];
  const total = lines.reduce((s, l) => s + l.count * l.each, 0);
  return { total, lines, tally, goals, toggles, robotInMidfield };
}
