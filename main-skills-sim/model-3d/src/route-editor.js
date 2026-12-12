// The Route menu has two modes, Watch and Edit. Watch is the Route menu as it was: pick a route and see
// the robot drive it. Edit holds a working copy of the picked route:
//   - every point the robot drives to is a dot on the tiles that can be dragged, and a click can add one;
//   - a list of all the steps, with boxes for the selected step's numbers, and add / move / copy / delete;
//   - Play drives the working copy; stopping a run selects the step it had reached, ready to change;
//   - Save writes it as its own file (robot-copy/static/, mirrored to the repository's static/) and adds it to
//     the Route menu;
//   - "Load a file" opens any route file from the computer (batman.auton version 2 JSON, or an old text route)
//     into the working copy, so a route a teammate sends, or one taken out of the repository, can be played,
//     changed and saved into the menu without being put in the static folder by hand first.
// Building made easier:
//   - "+ New route" in the list of routes starts a route of your own, with clicking the field already switched on;
//   - ready-made moves (MOVES) add a whole action at once: the Toggle, a Goal, a stack, the Loader;
//   - dots jump onto the tile intersections and tile lines (GRID), which are drawn as white crosses;
//   - the section comments of a route file head their stretch of the step list.
// It never writes robot-copy/static/skills_route.txt, so the robot code's own route only changes when it is
// rebuilt on purpose. Saved routes are JSON in the static folder, beside that file.
import * as THREE from 'three';
import { FIELD, GOALS, TOGGLES, LOADERS, scoringObjects } from './field-data.js';
import { ROBOT } from './robot-config.js';
import { ROUTES, checkStep, parseDraft, draftText, stepText, saveUserRoute, deleteUserRoute, slugOf } from './route.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmt = (v) => (Math.round(v * 10) / 10).toFixed(1);                 // route numbers are written to 0.1
const rad = (deg) => (deg * Math.PI) / 180;
const wrapDeg = (d) => { let a = d % 360; if (a > 180) a -= 360; if (a <= -180) a += 360; return a; };
const C = FIELD.centre, HALF = FIELD.insideWallToWall / 2;
// A point in the route file's frame (origin field centre, red Alliance Station's wall at x = -72) on the tiles.
const onField = (x, y, h = 0.3) => new THREE.Vector3(x, h, -y);
const GOAL_BEHIND = 8.45;       // the aligner holds a Goal's axis this far behind the robot's centre (route grammar)

// ---------- what each kind of step is, in plain words, and how its words map to boxes ----------
const num = (key, label, more = {}) => ({ key, label, type: 'num', ...more });
const opt = (key, label, more = {}) => ({ key, label, type: 'num', optional: true, ...more });
const pick = (key, label, options) => ({ key, label, type: 'pick', options });
const tick = (key, label, more = {}) => ({ key, label, type: 'tick', ...more });
const has = (v) => v !== undefined && v !== null && String(v).trim() !== '';
const one = (key) => ({ parse: (a) => ({ [key]: a[0] ?? '' }), build: (v) => [v[key]] });
const none = { parse: () => ({}), build: () => [] };

const KINDS = {
  start: { name: 'Start', what: 'Where the robot is put down, and which way it faces. Inches from the centre of the field; 0 degrees faces the red Alliance Station wall.',
    fields: [num('x', 'X (in)'), num('y', 'Y (in)'), num('h', 'Heading (degrees)')],
    parse: (a) => ({ x: a[0] ?? '', y: a[1] ?? '', h: a[2] ?? '' }), build: (v) => [v.x, v.y, v.h], make: () => ['-59.95', '0.0', '180.0'] },
  goto: { name: 'Drive to a point', what: 'Drives to a point on the field, turning toward it on the way. This is the dot you can drag.',
    fields: [num('x', 'X (in)'), num('y', 'Y (in)'), tick('back', 'Drive there in reverse'), opt('speed', 'Top speed (1 to 127)'), opt('within', 'Pass through: end this many inches short'), opt('for', 'Give up after (ms)')],
    parse: (a) => { const v = { x: a[0] ?? '', y: a[1] ?? '', back: false, speed: '', within: '', for: '' }; for (let i = 2; i < a.length; i++) { if (a[i] === 'back') v.back = true; else if (a[i] === 'within') v.within = a[++i] ?? ''; else if (a[i] === 'for') v.for = a[++i] ?? ''; else v.speed = a[i]; } return v; },
    build: (v) => [v.x, v.y, ...(v.back ? ['back'] : []), ...(has(v.speed) ? [v.speed] : []), ...(has(v.within) ? ['within', v.within] : []), ...(has(v.for) ? ['for', v.for] : [])],
    make: (p) => [fmt(p.x + 12 * Math.cos(rad(p.h))), fmt(p.y + 12 * Math.sin(rad(p.h)))] },
  drive: { name: 'Drive a distance', what: 'Drives straight from wherever the robot is. A minus distance is backward. Use the time limit for a move that is meant to end against something.',
    fields: [num('in', 'Distance (in)'), opt('speed', 'Top speed (1 to 127)'), opt('for', 'Give up after (ms)')],
    parse: (a) => { const v = { in: a[0] ?? '', speed: '', for: '' }; for (let i = 1; i < a.length; i++) { if (a[i] === 'for') v.for = a[++i] ?? ''; else v.speed = a[i]; } return v; },
    build: (v) => [v.in, ...(has(v.speed) ? [v.speed] : []), ...(has(v.for) ? ['for', v.for] : [])], make: () => ['12'] },
  onto: { name: 'Back on until stopped', what: 'Reverses straight until something stops the robot: a Goal in the aligner. It gives up after the distance or the time, whichever comes first.',
    fields: [num('in', 'Furthest to go (in)'), opt('speed', 'Speed (1 to 127)'), opt('for', 'Give up after (ms)')],
    parse: (a) => { const v = { in: a[0] ?? '', speed: '', for: '' }; for (let i = 1; i < a.length; i++) { if (a[i] === 'for') v.for = a[++i] ?? ''; else v.speed = a[i]; } return v; },
    build: (v) => [v.in, ...(has(v.speed) ? [v.speed] : []), ...(has(v.for) ? ['for', v.for] : [])], make: () => ['8', '45', 'for', '900'] },
  turn: { name: 'Turn on the spot', what: 'Turns to face a heading. 0 faces the red Alliance Station wall, 90 is a quarter turn to the left of that.',
    fields: [num('h', 'Heading (degrees)'), pick('way', 'Which way round', [['', 'The short way'], ['left', 'Left (counter-clockwise)'], ['right', 'Right (clockwise)']]), opt('speed', 'Speed (1 to 127)'), opt('for', 'Give up after (ms)')],
    parse: (a) => { const v = { h: a[0] ?? '', way: '', speed: '', for: '' }; for (let i = 1; i < a.length; i++) { if (a[i] === 'left' || a[i] === 'right') v.way = a[i]; else if (a[i] === 'for') v.for = a[++i] ?? ''; else v.speed = a[i]; } return v; },
    build: (v) => [v.h, ...(has(v.way) ? [v.way] : []), ...(has(v.speed) ? [v.speed] : []), ...(has(v.for) ? ['for', v.for] : [])], make: (p) => [fmt(wrapDeg(p.h + 90))] },
  wait: { name: 'Wait', what: 'Stands still for a time.', fields: [num('ms', 'Time (ms)')], ...one('ms'), make: () => ['200'] },
  lift: { name: 'Lift', what: 'Moves the lift to a motor position (0 is down, 2147 is the top). With "do not wait" the route goes straight on while it moves.',
    fields: [pick('mode', 'What', [['position', 'Go to a position'], ['wait', 'Wait for the lift to arrive']]), num('pos', 'Position (0 to 2147)', { show: (v) => v.mode === 'position' }), tick('nowait', 'Do not wait for it', { show: (v) => v.mode === 'position' })],
    parse: (a) => (a[0] === 'wait' ? { mode: 'wait', pos: '', nowait: false } : { mode: 'position', pos: a[0] ?? '', nowait: a[1] === 'nowait' }),
    build: (v) => (v.mode === 'wait' ? ['wait'] : [has(v.pos) ? v.pos : '0', ...(v.nowait ? ['nowait'] : [])]), make: () => ['0'] },
  claw: { name: 'Claw', what: 'Swings the claw to an angle (0 is down at the intake, 90 is straight up), or right up.',
    fields: [pick('mode', 'What', [['angle', 'Go to an angle'], ['up', 'All the way up'], ['wait', 'Wait for the claw to arrive']]), num('deg', 'Angle (0 to 120)', { show: (v) => v.mode === 'angle' }), tick('nowait', 'Do not wait for it', { show: (v) => v.mode === 'angle' })],
    parse: (a) => (a[0] === 'up' || a[0] === 'wait' ? { mode: a[0], deg: '', nowait: false } : { mode: 'angle', deg: a[0] ?? '', nowait: a[1] === 'nowait' }),
    build: (v) => (v.mode === 'angle' ? [has(v.deg) ? v.deg : '0', ...(v.nowait ? ['nowait'] : [])] : [v.mode]), make: () => ['up'] },
  pickup: { name: 'Pick up a standing Pin', what: 'One press of the standing-pin macro the driver has on a button: the first press swings the claw up to its engagement angle with a gentle intake running, the second drops it onto the Pin, runs the rollers in and puts the claw back at 90 degrees. Press it twice, with the reverse over the Pin between. The lift is not moved (put it at 200 first).',
    fields: [], ...none, make: () => ['stand'] },
  rollers: { name: 'Claw rollers', what: 'The rollers in the claw: in grips what it holds, out lets it go.',
    fields: [pick('mode', 'What', [['in', 'In'], ['out', 'Out'], ['stop', 'Stop'], ['hold', 'Keep turning in at a speed'], ['release', 'Stop keeping them turning'], ['out_for', 'Out at a speed for a time']]), num('speed', 'Speed (1 to 127)', { show: (v) => v.mode === 'hold' || v.mode === 'out_for' }), num('ms', 'Time (ms)', { show: (v) => v.mode === 'out_for' })],
    parse: (a) => ({ mode: a[0] ?? 'in', speed: a[1] ?? '', ms: a[2] ?? '' }),
    build: (v) => (v.mode === 'hold' ? ['hold', has(v.speed) ? v.speed : '30'] : v.mode === 'out_for' ? ['out_for', has(v.speed) ? v.speed : '127', has(v.ms) ? v.ms : '300'] : [v.mode]), make: () => ['in'] },
  intake: { name: 'Intake', what: 'The front intake motor. It also turns the flippers.',
    fields: [pick('mode', 'What', [['in', 'In'], ['out', 'Out'], ['stop', 'Stop']])], parse: (a) => ({ mode: a[0] ?? 'in' }), build: (v) => [v.mode], make: () => ['in'] },
  toggle: { name: 'Turn the Toggle', what: 'Spins the flippers in one move. Four quarter turns are one full turn of the flippers.',
    fields: [opt('q', 'Quarter turns (1 to 8, 1 if empty)')], parse: (a) => ({ q: a[0] ?? '' }), build: (v) => (has(v.q) ? [v.q] : []), make: () => ['4'] },
  wait_load: { name: 'Wait for a load', what: 'Stands at the Loader until the load is inside the intake, no shorter and no longer than these times.',
    fields: [num('max', 'Longest wait (ms)'), opt('min', 'Shortest wait (ms)')], parse: (a) => ({ max: a[0] ?? '', min: a[1] ?? '' }), build: (v) => [v.max, ...(has(v.min) ? [v.min] : [])], make: () => ['3600', '2000'] },
  load: { name: 'What the drive team loads', what: 'Not a robot action: what the person at the Loader puts in from here on.',
    fields: [pick('what', 'Load', [['both', 'Pin and Cup'], ['pin', 'Pin only'], ['cup', 'Cup only']])], parse: (a) => ({ what: a[0] ?? 'both' }), build: (v) => [v.what], make: () => ['both'] },
  seat: { name: 'Backed onto a Goal', what: 'Tells the robot it has just backed onto the Goal at this point, so it corrects where it believes it is.',
    fields: [num('x', 'Goal X (in)'), num('y', 'Goal Y (in)'), opt('behind', 'Goal sits this far behind the centre (in)')],
    parse: (a) => ({ x: a[0] ?? '', y: a[1] ?? '', behind: a[2] ?? '' }), build: (v) => [v.x, v.y, ...(has(v.behind) ? [v.behind] : [])],
    make: (p) => { const bx = p.x - GOAL_BEHIND * Math.cos(rad(p.h)), by = p.y - GOAL_BEHIND * Math.sin(rad(p.h)); const g = GOALS.map((q) => ({ x: q.x - C, y: q.y - C })).sort((a, b) => Math.hypot(a.x - bx, a.y - by) - Math.hypot(b.x - bx, b.y - by))[0]; return [g.x.toFixed(2), g.y.toFixed(2)]; } },
  square: { name: 'Squared against a Toggle', what: 'Tells the robot it is pressed square against a Toggle, so it corrects the heading it believes it has.',
    fields: [num('h', 'Heading (degrees)')], ...one('h'), make: (p) => [fmt(p.h)] },
  setpose: { name: 'Set the believed position', what: 'Tells the robot outright where it is. Without a heading, the heading is kept.',
    fields: [num('x', 'X (in)'), num('y', 'Y (in)'), opt('h', 'Heading (degrees)')], parse: (a) => ({ x: a[0] ?? '', y: a[1] ?? '', h: a[2] ?? '' }), build: (v) => [v.x, v.y, ...(has(v.h) ? [v.h] : [])], make: (p) => [fmt(p.x), fmt(p.y)] },
  wall: { name: 'Check against a wall', what: 'Reads the distance sensor on one side and corrects the believed position from the wall it faces. With "only log" it changes nothing.',
    fields: [pick('side', 'Sensor', [['front', 'Front'], ['back', 'Back'], ['left', 'Left'], ['right', 'Right']]), opt('limit', 'Biggest correction to accept (in)'), tick('log', 'Only log it')],
    parse: (a) => { const log = a[a.length - 1] === 'log', r = log ? a.slice(0, -1) : a; return { side: r[0] ?? 'front', limit: r[1] ?? '', log }; },
    build: (v) => [v.side, ...(has(v.limit) ? [v.limit] : []), ...(v.log ? ['log'] : [])], make: () => ['front', 'log'] },
  deadline: { name: 'Time check', what: 'If more than this much of the run has gone by, skip to the step after the next "Carry on from here".', fields: [num('s', 'Seconds into the run')], ...one('s'), make: () => ['45'] },
  resume: { name: 'Carry on from here', what: 'Where a skipped stretch (see Time check) ends.', fields: [], ...none, make: () => [] },
};
const ADDABLE = Object.keys(KINDS).filter((k) => k !== 'start');
const DRAGGABLE = new Set(['start', 'goto', 'setpose']);      // steps whose first two numbers are a point on the field

// ---------- the tile grid: the tile intersections are the guide places to turn ----------
// The tile seams in the route file's frame. FIELD.seams puts them 23.11, 46.66, 70.20, 93.75 and 117.30 in from a
// wall, which is 0, 23.55 and 47.1 in each way from the centre; both red Goals and the tape-line stacks stand on
// intersections of these lines.
const GRID = [-47.1, -23.55, 0, 23.55, 47.1];
const SNAP_POINT = 3.0, SNAP_LINE = 1.5;        // inches: how near a dot must be to jump onto an intersection / a line
const nearestLine = (v) => GRID.reduce((best, g) => (Math.abs(g - v) < Math.abs(best - v) ? g : best), GRID[0]);
const gridText = (g) => (Number.isInteger(g * 10) ? g.toFixed(1) : String(g));           // 0.0, 47.1, 23.55
// A point moved onto the grid where it is close to it. `on` says what it landed on, for the status line.
function snapToGrid(p) {
  const gx = nearestLine(p.x), gy = nearestLine(p.y), dx = Math.abs(gx - p.x), dy = Math.abs(gy - p.y);
  if (Math.hypot(dx, dy) <= SNAP_POINT) return { x: gridText(gx), y: gridText(gy), on: 'a tile intersection' };
  if (dx <= SNAP_LINE && dx <= dy) return { x: gridText(gx), y: fmt(p.y), on: 'a tile line' };
  if (dy <= SNAP_LINE) return { x: fmt(p.x), y: gridText(gy), on: 'a tile line' };
  return { x: fmt(p.x), y: fmt(p.y), on: '' };
}

// ---------- ready-made moves ----------
// A move is a run of steps the robot always does together: backing onto a Goal and letting go is eight steps,
// a visit to the Loader thirteen. Each one here is written out from where the robot is planned to be at the
// selected step, with the numbers of route 22 (the lift heights, claw angles, speeds and waits that score in the
// simulator). What it adds are ordinary steps: every one can be changed, moved or deleted afterwards.
const two = (v) => String(Math.round(v * 100) / 100);                       // a Goal's place: 47.1, 23.55
const inRoute = (o) => ({ x: Math.round((o.x - C) * 100) / 100, y: Math.round((o.y - C) * 100) / 100 });
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const nearest = (list, p) => list.slice().sort((a, b) => dist(a, p) - dist(b, p))[0];
const facingAway = (p, from) => fmt(wrapDeg((Math.atan2(p.y - from.y, p.x - from.x) * 180) / Math.PI));    // back toward `from`
const FIELD_GOALS = GOALS.map((g) => ({ ...inRoute(g), type: g.type }));
const FIELD_TOGGLES = TOGGLES.map((t) => { const q = inRoute(t); return { ...q, h: Math.round((Math.atan2(q.y, q.x) * 180) / Math.PI) }; });
const RED_LOADERS = LOADERS.filter((l) => l.color === 'red').map((l) => ({ x: -HALF, y: Math.round((l.y - C) * 10) / 10 }));
// A Cup standing on the tiles with a Pin in it, away from the walls: what the claw can pick up from behind.
const FIELD_STACKS = scoringObjects('skills').filter((o) => o.kind === 'cup' && o.pin).map((o) => ({ ...inRoute(o), yellow: o.pin.every((c) => c === 'yellow'), pin: o.pin[0] === o.pin[1] ? o.pin[0] : o.pin.join(' and ') }))
  .filter((s) => Math.abs(s.x) < 60 && Math.abs(s.y) < 60);
const key = (o) => `${o.x} ${o.y}`;
// a stack this route has already picked up is gone: a reverse to within the claw's reach of it, then rollers in
const stackTaken = (s, before) => before.some((t, i) => t.command === 'goto' && Math.abs(dist({ x: Number(t.args[0]), y: Number(t.args[1]) }, s) - CLAW_REACH) < 2 && before.slice(i + 1, i + 4).some((n) => (n.command === 'rollers' && n.args[0] === 'in') || n.command === 'pickup'));
const TOGGLE_STANDOFF = 10.25;      // robot centre to the wall when the flippers reach the Toggle (the start pose)
const CLAW_REACH = 7.05;            // the claw is over a stack when the robot's centre is aimed this far short of it
// lift positions for the 1st to 5th Pin on a Goal: where the lift is before backing on, and where it goes to let go
const PIN_LIFT = [[0, null], [399, 495], [833, 931], [1268, 1366], [1704, 1801]];
const GOAL_NAME = { alliance: 'Alliance Goal', neutral: 'Neutral Goal', tall: 'Tall Goal' };
const MOVES = {
  toggle: { name: 'Turn the Toggle ahead', what: 'Faces the nearest Toggle, drives in until the robot is pressed against it and spins the flippers one full turn. The robot must already be in line with the Toggle.',
    make(p) {
      const t = nearest(FIELD_TOGGLES, p), u = { x: Math.cos(rad(t.h)), y: Math.sin(rad(t.h)) };
      const along = p.x * u.x + p.y * u.y, side = Math.abs(p.x * u.y - p.y * u.x), gap = HALF - TOGGLE_STANDOFF - along;
      if (side > 3) return { error: `the robot is ${fmt(side)} in to one side of that Toggle's line. Put a point in line with the Toggle first (on the tile line through the middle of the field)` };
      const spin = ['toggle 4'];
      if (gap <= 3) return { title: 'Toggle: three short presses square the robot, then the flippers turn one full turn', steps: ['drive 6 70 for 350', 'drive 6 70 for 350', 'drive 6 70 for 350', 'wait 100', `square ${fmt(t.h)}`, ...spin] };
      const go = gap + 2, ms = Math.round((350 + go * 37) / 50) * 50;
      return { title: 'Toggle: face it, drive in until pressed against it, flippers one full turn', steps: [`turn ${fmt(t.h)} for 2000`, `drive ${fmt(go)} 70 for ${ms}`, ...spin] };
    } },
  score: { name: 'Back onto a Goal and let go', what: 'Turns the back to the Goal you pick, reverses onto it, lets go of what the claw holds and drives 8 in clear. It counts the Pins this route has already put on that Goal and sets the lift height to match.',
    // which Goal: the robot is often the same distance from two (one tile from each), so it is asked, nearest first
    // (an Alliance Goal comes before another kind that is no nearer)
    targets: (p) => FIELD_GOALS.slice().sort((a, b) => (dist(a, p) - (a.type === 'alliance' ? 1 : 0)) - (dist(b, p) - (b.type === 'alliance' ? 1 : 0))).slice(0, 5)
      .map((g) => ({ value: key(g), label: `${GOAL_NAME[g.type] ?? 'Goal'} at ${two(g.x)}, ${two(g.y)} (${Math.round(dist(g, p))} in away)` })),
    make(p, before, target) {
      const g = FIELD_GOALS.find((q) => key(q) === (target ?? this.targets(p)[0].value)), d = dist(g, p);
      if (d < 13) return { error: `the robot is only ${fmt(d)} in from that Goal. Put a point at least 13 in from it first, so it can back on in a straight line` };
      const on = before.filter((s) => s.command === 'seat' && Math.abs(Number(s.args[0]) - g.x) < 0.2 && Math.abs(Number(s.args[1]) - g.y) < 0.2).length;
      const [up, clear] = PIN_LIFT[Math.min(on, PIN_LIFT.length - 1)], at = `${two(g.x)} ${two(g.y)}`, nth = ['first', 'second', 'third', 'fourth', 'fifth'][Math.min(on, 4)];
      const push = [`goto ${at} back 45 within 10.5 for 2200`, 'drive -3.5 45 for 600', `seat ${at}`, 'rollers release'];
      const steps = clear === null
        ? ['claw up', `turn ${facingAway(p, g)} for 2000`, 'claw wait', ...push, 'rollers out_for 127 150', 'wait 100', 'drive 8 80 for 1500']
        : ['claw up', `lift ${up} nowait`, `turn ${facingAway(p, g)} for 2000`, 'lift wait', 'claw wait', ...push, 'rollers out', `lift ${clear}`, 'wait 100', 'rollers stop', 'drive 8 80 for 1500'];
      return { title: `the Goal at ${at}, ${nth} Pin: turn the back to it, back on, let go, drive clear`, steps, warn: on >= 5 ? 'That Goal already has five Pins in this route, which is as tall as these lift heights go.' : '' };
    } },
  pickup: { name: 'Pick up a stack with the claw', what: 'Turns the back to a Cup that stands on the tiles with a Pin in it, reverses until the claw is over it and picks it up. The stacks this route has not picked up yet are listed, the yellow ones first.',
    // which stack: the ones still standing, yellow Pins first (the red Alliance's to score), then nearest first
    targets: (p, before) => FIELD_STACKS.filter((s) => !stackTaken(s, before)).sort((a, b) => (b.yellow - a.yellow) || (dist(a, p) - dist(b, p))).slice(0, 6)
      .map((s) => ({ value: key(s), label: `${s.pin} Pin in a Cup at ${two(s.x)}, ${two(s.y)} (${Math.round(dist(s, p))} in away)` })),
    make(p, before, target) {
      const open = this.targets(p, before);
      if (!open.length) return { error: 'this route has already picked up every stack on the tiles' };
      const s = FIELD_STACKS.find((q) => key(q) === (target ?? open[0].value)) ?? FIELD_STACKS.find((q) => key(q) === open[0].value), d = dist(s, p);
      if (d < 14) return { error: `the robot is only ${fmt(d)} in from that stack. Put a point at least 14 in from it first, so it can reverse up to it in a straight line` };
      const k = CLAW_REACH / d, stop = { x: s.x + (p.x - s.x) * k, y: s.y + (p.y - s.y) * k };
      // the driver's standing-pin macro does the picking: press 1 before the reverse, press 2 when the claw is over
      // the Pin (the first press also starts the gentle intake that draws the Pin in on the way back)
      return { title: `the stack at ${two(s.x)} ${two(s.y)}: turn the back to it, reverse until the claw is over it, pick it up`,
        steps: ['lift 200 nowait', 'pickup stand', `turn ${facingAway(p, s)} for 2000`, 'lift wait', `goto ${fmt(stop.x)} ${fmt(stop.y)} back 60 for 3000`, 'pickup stand', 'lift 0', 'wait 120', 'rollers hold 30'] };
    } },
  load: { name: 'Load at the Loader (Pin and Cup)', what: 'Drives to the point in front of the nearest red Loader, turns to face it, goes in under the tube, waits for the load and backs out. The drive team loads a Pin with its Cup.',
    make: (p) => loaderMove(p, 'both') },
  loadpin: { name: 'Load at the Loader (Pin only)', what: 'The same visit, but the drive team loads a Pin with no Cup. A Goal can only be started by a Pin with no Cup under it, so use this for the first Pin on an empty Goal.',
    make: (p) => loaderMove(p, 'pin') },
};
function loaderMove(p, what) {
  const l = nearest(RED_LOADERS, p), y = fmt(l.y);
  return { title: `match load (${what === 'pin' ? 'a Pin only' : 'a Pin with its Cup'}): to the point in front of the Loader, turn to face it, in under the tube, wait for the load, back out`,
    steps: [`load ${what}`, 'lift 0 nowait', 'claw 0 nowait', `goto -55.0 ${y} for 3000`, 'turn 180.0 for 2000', 'lift wait', 'claw wait', 'intake in', 'rollers in', 'drive 7 60 for 1300', 'wait_load 3600 2000', 'intake stop', 'rollers hold 30', `goto -54.0 ${y} back for 2500`] };
}
// A section comment above a step ("# --- match load 1: ..."), shortened, to head that stretch of the step list.
function sectionTitle(s) {
  for (const line of s.lead ?? []) { const m = /^#\s*-{2,}\s*(.+)$/.exec(line); if (m) { const t = m[1].split(':')[0].trim(); return t.length > 46 ? t.slice(0, 45).trimEnd() + '…' : t; } }
  return '';
}

// Where the robot is planned to be after each step, in the route file's frame. This is the plan, not a
// simulation: a set-distance drive is taken to finish, even one written to end against a wall or a Goal.
function plan(steps) {
  const out = []; let p = { x: -59.95, y: 0, h: 180 };
  for (const s of steps) {
    const a = s.args.map(Number); let q = { ...p };
    if (s.command === 'start') q = { x: a[0], y: a[1], h: a[2] };
    else if (s.command === 'setpose') q = { x: a[0], y: a[1], h: Number.isFinite(a[2]) ? a[2] : p.h };
    else if (s.command === 'turn' || s.command === 'square') q.h = a[0];
    else if (s.command === 'drive') { q.x += a[0] * Math.cos(rad(p.h)); q.y += a[0] * Math.sin(rad(p.h)); }
    else if (s.command === 'seat') { const b = Number.isFinite(a[2]) ? a[2] : GOAL_BEHIND; q.x = a[0] + b * Math.cos(rad(p.h)); q.y = a[1] + b * Math.sin(rad(p.h)); }
    else if (s.command === 'goto') {
      const v = KINDS.goto.parse(s.args), dx = a[0] - p.x, dy = a[1] - p.y, d = Math.hypot(dx, dy), short = has(v.within) ? Number(v.within) : 0;
      if (d > 0.05) { const go = Math.max(d - short, 0) / d; q.x = p.x + dx * go; q.y = p.y + dy * go; q.h = wrapDeg((Math.atan2(dy, dx) * 180) / Math.PI + (v.back ? 180 : 0)); }
    }
    if (![q.x, q.y, q.h].every(Number.isFinite)) q = { ...p };
    out.push(q); p = q;
  }
  return out;
}

export function initRouteEditor(deps) {
  const { scene, camera, canvas, controls, auto, say, store } = deps;
  const ed = { on: false, steps: [], bad: [], sel: 0, sourceId: null, sourceLabel: '', dirty: false, addByClick: false, snap: store.get('route:snap') !== 'off', drag: null, down: null, dots: [], undo: [], formSnap: null, loaded: false, canSave: true };

  // ---------- drawing on the field ----------
  const view = new THREE.Group(); view.visible = false; scene.add(view);
  const flat = (geo) => { geo.rotateX(-Math.PI / 2); return geo; };
  const basic = (color, opacity = 1) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthTest: false, side: THREE.DoubleSide });
  const dotGeo = flat(new THREE.CircleGeometry(1.15, 28)), ringGeo = flat(new THREE.RingGeometry(1.9, 2.5, 36));
  const MAT = { fwd: basic(0x4ade80), back: basic(0xff9a2e), start: basic(0xffffff), set: basic(0xb48cff) };
  const pathLine = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0x4ade80, transparent: true, opacity: 0.85, depthTest: false }));
  pathLine.frustumCulled = false; pathLine.renderOrder = 10; view.add(pathLine);
  // the tile intersections, as small crosses: the places a dot jumps to while "Snap to the tile grid" is lit
  const gridMarks = new THREE.Group(); view.add(gridMarks);
  {
    const pts = []; for (const x of GRID) for (const y of GRID) pts.push(onField(x - 1.3, y, 0.31), onField(x + 1.3, y, 0.31), onField(x, y - 1.3, 0.31), onField(x, y + 1.3, 0.31));
    const marks = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.75, depthTest: false }));
    marks.frustumCulled = false; marks.renderOrder = 9; gridMarks.add(marks);
  }
  const dotRoot = new THREE.Group(); view.add(dotRoot);
  const selRing =new THREE.Mesh(ringGeo, basic(0xf5c518)); selRing.renderOrder = 12; view.add(selRing);
  const ghost = new THREE.Group(); view.add(ghost);
  {
    const L = ROBOT.chassis.railLength.value / 2, W = ROBOT.chassis.outerWidth.value / 2, mat = new THREE.LineBasicMaterial({ color: 0xf5c518, transparent: true, opacity: 0.9, depthTest: false });
    const line = (pts) => { const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts.map(([x, z]) => new THREE.Vector3(x, 0, z))), mat); l.renderOrder = 11; l.frustumCulled = false; ghost.add(l); };
    line([[-L, -W], [L, -W], [L, W], [-L, W], [-L, -W]]);
    line([[0, 0], [L + 3, 0], [L + 1.5, -1.2], [L + 3, 0], [L + 1.5, 1.2]]);       // which way it faces
  }
  function redraw() {
    const poses = plan(ed.steps);
    pathLine.geometry.dispose(); pathLine.geometry = new THREE.BufferGeometry().setFromPoints(poses.map((p) => onField(p.x, p.y, 0.3)));
    dotRoot.clear(); ed.dots = [];
    ed.steps.forEach((s, i) => {
      if (!DRAGGABLE.has(s.command)) return;
      const x = Number(s.args[0]), y = Number(s.args[1]); if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      const mat = s.command === 'start' ? MAT.start : s.command === 'setpose' ? MAT.set : s.args.includes('back') ? MAT.back : MAT.fwd;
      const m = new THREE.Mesh(dotGeo, mat); m.position.copy(onField(x, y, 0.35)); m.renderOrder = 11; dotRoot.add(m);
      ed.dots.push({ i, mesh: m });
    });
    const s = ed.steps[ed.sel], p = poses[ed.sel], mine = ed.dots.find((d) => d.i === ed.sel);
    selRing.visible = !!mine; if (mine) selRing.position.copy(mine.mesh.position).setY(0.36);
    ghost.visible = !!(s && p); if (p) { ghost.position.copy(onField(p.x, p.y, 0.32)); ghost.rotation.set(0, rad(p.h), 0); }
  }

  // ---------- the working copy ----------
  const check = () => { ed.bad = ed.steps.map((s) => (KINDS[s.command] ? checkStep(s.command, s.args) : 'is not a step the editor knows')); };
  const rowClass = (i) => [ed.bad[i] ? 'bad' : '', i === ed.sel ? 'sel' : '', auto.active && i === auto.i ? 'now' : ''].filter(Boolean).join(' ');
  function drawList() {
    $('edit-list').innerHTML = ed.steps.map((s, i) => { const sec = i ? sectionTitle(s) : ''; return `<li class="${rowClass(i)}"${sec ? ` data-sec="${esc(sec)}"` : ''}>${esc(stepText(s))}</li>`; }).join('');
    $('edit-list').children[ed.sel]?.scrollIntoView({ block: 'nearest' });
  }
  function drawRow(i) { const li = $('edit-list').children[i]; if (li) { li.textContent = stepText(ed.steps[i]); li.className = rowClass(i); } }
  function drawNote() {
    const wrong = ed.bad.filter(Boolean).length;
    $('edit-note').textContent = `Working copy of ${ed.sourceLabel}: ${ed.steps.length} steps` + (ed.dirty ? ', changed and not saved.' : ', no changes yet.')
      + (wrong ? ` ${wrong} step${wrong > 1 ? 's' : ''} in red need${wrong > 1 ? '' : 's'} fixing before it will play.` : '')
      + (ed.steps[0]?.command === 'start' ? '' : ' The first step should be a Start step.')
      + (ed.canSave ? '' : ' Saving is not available in this window: close the simulator window and open "Start simulator.cmd" again.');
    const p = deps.routePick();
    $('edit-remove').disabled = !p.user; $('edit-undo').disabled = !ed.undo.length;
    $('edit-revert').textContent = 'Start again';
  }
  const persist = () => { if (ed.dirty) store.set('route:draft', JSON.stringify({ steps: ed.steps, sourceId: ed.sourceId, sourceLabel: ed.sourceLabel, name: $('edit-name').value })); else store.set('route:draft', ''); };
  const snap = () => JSON.stringify({ steps: ed.steps, sel: ed.sel });
  function remember(state = snap()) { ed.undo.push(state); if (ed.undo.length > 100) ed.undo.shift(); }
  function changed({ list = true } = {}) { ed.dirty = true; check(); if (list) drawList(); drawNote(); redraw(); persist(); showMove(); }
  function select(i, { form = true } = {}) {
    const was = ed.sel; ed.sel = Math.max(0, Math.min(i, ed.steps.length - 1)); ed.formSnap = null;
    for (const k of [was, ed.sel]) { const li = $('edit-list').children[k]; if (li) li.className = rowClass(k); }
    $('edit-list').children[ed.sel]?.scrollIntoView({ block: 'nearest' });
    if (form) drawForm(); redraw(); showMove();
  }
  function setSteps(steps, { sourceId, sourceLabel, name = '', dirty = false, sel = 0 }) {
    Object.assign(ed, { steps, sourceId, sourceLabel, dirty, sel: Math.max(0, Math.min(sel, steps.length - 1)), undo: [], formSnap: null, loaded: true });
    $('edit-name').value = name; check(); drawList(); drawForm(); drawNote(); redraw(); persist(); showMove();
  }
  async function load(pick) {
    try {
      const res = await fetch(pick.url, { cache: 'no-store' }); if (!res.ok) throw new Error(`could not read ${pick.file} (${res.status})`);
      setSteps(parseDraft(await res.text()), { sourceId: pick.id, sourceLabel: pick.label, name: pick.user ? pick.label : pick.label.replace(/\s*\(.*\)\s*$/, '') + ' edited' });
    } catch (err) { say('Route not loaded into the editor: ' + (err.message || err), 8); }
  }
  // A second press within five seconds is the "yes" to throwing something away; there are no pop-up questions.
  const arm = { key: null, t: 0 };
  function armed(key, question) { const now = performance.now(); if (arm.key === key && now - arm.t < 5000) { arm.key = null; return true; } arm.key = key; arm.t = now; say(question, 5); return false; }
  const mayDiscard = (key, what) => !ed.on || !ed.dirty || armed(key, `Your changes are not saved. Press again to ${what} and lose them.`);

  // ---------- the selected step's boxes ----------
  function drawForm() {
    const box = $('edit-form'), s = ed.steps[ed.sel]; box.innerHTML = '';
    if (!s) { box.innerHTML = '<div class="what">No step selected.</div>'; return; }
    const kind = KINDS[s.command];
    const head = document.createElement('h4'); head.textContent = `Step ${ed.sel + 1}: ${kind ? kind.name : s.command}`; box.append(head);
    const what = document.createElement('div'); what.className = 'what'; what.textContent = kind ? kind.what : 'The editor does not know this step. Delete it, or it will not play.'; box.append(what);
    if (kind) {
      const v = kind.parse(s.args), grid = document.createElement('div'); grid.className = 'fields';
      const apply = (rebuild) => {
        if (ed.formSnap) { remember(ed.formSnap); ed.formSnap = null; }
        s.args = kind.build(v).map((w) => String(w).trim().toLowerCase()).filter((w) => w !== '');
        changed({ list: false }); drawRow(ed.sel); showBad();
        if (rebuild) drawForm();
      };
      for (const f of kind.fields) {
        if (f.show && !f.show(v)) continue;
        const id = 'ef-' + f.key, label = document.createElement('label'); label.htmlFor = id; label.textContent = f.label; let input;
        if (f.type === 'pick') {
          input = document.createElement('select'); for (const [value, text] of f.options) input.add(new Option(text, value));
          input.value = v[f.key]; input.addEventListener('change', () => { v[f.key] = input.value; apply(true); });
        } else if (f.type === 'tick') {
          input = document.createElement('input'); input.type = 'checkbox'; input.checked = !!v[f.key];
          input.addEventListener('change', () => { v[f.key] = input.checked; apply(false); });
        } else {
          input = document.createElement('input'); input.type = 'text'; input.inputMode = 'decimal'; input.autocomplete = 'off'; input.value = v[f.key] ?? ''; if (f.optional) input.placeholder = 'not set';
          input.addEventListener('input', () => { v[f.key] = input.value.trim(); apply(false); });
          input.addEventListener('keydown', (e) => { if (e.key === 'Enter') input.blur(); });
        }
        input.id = id; grid.append(label, input);
      }
      if (kind.fields.length) box.append(grid);
    }
    const bad = document.createElement('div'); bad.className = 'bad'; bad.id = 'edit-bad'; box.append(bad); showBad();
  }
  function showBad() { const el = $('edit-bad'); if (el) { const m = ed.bad[ed.sel]; el.textContent = m ? 'This step ' + m + '.' : ''; el.hidden = !m; } }
  $('edit-form').addEventListener('focusin', () => { if (!ed.formSnap) ed.formSnap = snap(); });

  // ---------- list buttons ----------
  $('edit-list').addEventListener('click', (e) => { const li = e.target.closest('li'); if (li) select([...li.parentNode.children].indexOf(li)); });
  function insertAfter(step) { remember(); ed.steps.splice(ed.sel + 1, 0, step); ed.sel += 1; changed(); drawForm(); }
  function addStep(command, args) {
    const at = plan(ed.steps)[ed.sel] ?? { x: -59.95, y: 0, h: 180 };
    insertAfter({ command, args: (args ?? KINDS[command].make(at)).map(String), comment: '', lead: [] });
  }
  for (const k of ADDABLE) $('edit-kind').add(new Option(KINDS[k].name, k));
  $('edit-add').addEventListener('click', () => addStep($('edit-kind').value));
  $('edit-del').addEventListener('click', () => {
    if (ed.steps.length <= 1) { say('A route needs at least one step.', 3); return; }
    remember(); ed.steps.splice(ed.sel, 1); ed.sel = Math.min(ed.sel, ed.steps.length - 1); changed(); drawForm();
  });
  $('edit-copy').addEventListener('click', () => { const s = ed.steps[ed.sel]; if (s) insertAfter({ command: s.command, args: [...s.args], comment: s.comment, lead: [] }); });
  function move(by) {
    const to = ed.sel + by; if (to < 0 || to >= ed.steps.length) return;
    remember(); const [s] = ed.steps.splice(ed.sel, 1); ed.steps.splice(to, 0, s); ed.sel = to; changed(); drawForm();
  }
  $('edit-up').addEventListener('click', () => move(-1));
  $('edit-down').addEventListener('click', () => move(1));
  $('edit-undo').addEventListener('click', () => {
    const last = ed.undo.pop(); if (!last) return;
    const was = JSON.parse(last); ed.steps = was.steps; ed.sel = Math.min(was.sel, ed.steps.length - 1); ed.formSnap = null; changed(); drawForm();
  });
  function setAddByClick(on, quiet = false) { ed.addByClick = on; $('edit-click').classList.toggle('on', on); if (on && !quiet) say('Click on the tiles to add a point after the selected step. Press the button again when you are done.', 6); }
  $('edit-click').addEventListener('click', () => setAddByClick(!ed.addByClick));
  function showSnap() { $('edit-snap').classList.toggle('on', ed.snap); gridMarks.visible = ed.snap; }
  $('edit-snap').addEventListener('click', () => {
    ed.snap = !ed.snap; store.set('route:snap', ed.snap ? 'on' : 'off'); showSnap();
    say(ed.snap ? 'Snap is on: a dot dropped near a tile intersection (the white crosses) or a tile line jumps onto it.' : 'Snap is off: a dot stays exactly where you drop it.', 5);
  });
  showSnap();

  // ---------- ready-made moves ----------
  for (const [k, m] of Object.entries(MOVES)) $('edit-move').add(new Option(m.name, k));
  const plannedHere = () => plan(ed.steps)[ed.sel] ?? { x: -59.95, y: 0, h: 180 };
  // The move's own choice (which Goal), listed from where the robot is planned to be at the selected step.
  function showMove() {
    const move = MOVES[$('edit-move').value], box = $('edit-move-target'), kept = box.value;
    $('edit-move-what').textContent = move.what;
    box.hidden = !move.targets; box.innerHTML = '';
    if (move.targets) { for (const t of move.targets(plannedHere(), ed.steps.slice(0, ed.sel + 1))) box.add(new Option(t.label, t.value)); if ([...box.options].some((o) => o.value === kept) && box.dataset.at === String(ed.sel)) box.value = kept; box.dataset.at = String(ed.sel); }
  }
  $('edit-move').addEventListener('change', showMove); showMove();
  // `target` is the move's choice (which Goal, which stack); without one the move takes the first it would list.
  function addMove(name, target) {
    const move = MOVES[name], at = plannedHere();
    const made = move.make(at, ed.steps.slice(0, ed.sel + 1), target);
    if (made.error) { say(`Not added: ${made.error}.`, 9); return false; }
    const fresh = parseDraft(made.steps.join('\n')); fresh[0].lead = ['# --- ' + made.title];
    remember(); ed.steps.splice(ed.sel + 1, 0, ...fresh); ed.sel += fresh.length; changed(); drawForm();
    say(`Added <b>${esc(move.name)}</b>: ${fresh.length} steps, the last one is selected.` + (made.warn ? ' ' + esc(made.warn) : ''), 7);
    return true;
  }
  $('edit-move-add').addEventListener('click', () => addMove($('edit-move').value, MOVES[$('edit-move').value].targets ? $('edit-move-target').value || undefined : undefined));

  // ---------- dragging the dots, and clicking the tiles ----------
  const ray = new THREE.Raycaster(), ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), ndc = new THREE.Vector2();
  function fieldPoint(e) {
    const r = canvas.getBoundingClientRect(); ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera); const hit = ray.ray.intersectPlane(ground, new THREE.Vector3());
    if (!hit) return null;
    const lim = HALF - 1; return { x: Math.max(-lim, Math.min(lim, hit.x)), y: Math.max(-lim, Math.min(lim, -hit.z)) };
  }
  // The point as it is written into a step: on the tile grid where it is near it and Snap is lit (Alt held = not).
  const written = (p, e) => (ed.snap && !e.altKey ? snapToGrid(p) : { x: fmt(p.x), y: fmt(p.y), on: '' });
  function dotAt(e) {
    const r = canvas.getBoundingClientRect(); let best = null;
    for (const d of ed.dots) {
      const v = d.mesh.position.clone().project(camera); if (v.z > 1) continue;
      const px = Math.hypot(((v.x + 1) / 2) * r.width + r.left - e.clientX, ((1 - v.y) / 2) * r.height + r.top - e.clientY);
      if (px > 16) continue;
      // several steps can drive to the same point: the selected step's dot wins, otherwise the nearest
      const score = d.i === ed.sel ? -1 : px; if (!best || score < best.score) best = { i: d.i, score };
    }
    return best;
  }
  // capture phase, so this runs before the camera's own handler and can stop it from orbiting during a drag
  window.addEventListener('pointerdown', (e) => {
    if (!ed.on || e.target !== canvas || e.button !== 0) return;
    ed.down = { x: e.clientX, y: e.clientY, moved: false };
    const d = dotAt(e); if (!d) return;
    select(d.i); ed.drag = { i: d.i, before: snap(), moved: false }; controls.enabled = false;
  }, true);
  window.addEventListener('pointermove', (e) => {
    if (ed.down && Math.hypot(e.clientX - ed.down.x, e.clientY - ed.down.y) > 5) ed.down.moved = true;
    if (!ed.drag || !ed.down?.moved) return;
    const p = fieldPoint(e), s = ed.steps[ed.drag.i]; if (!p || !s) return;
    const w = written(p, e); s.args[0] = w.x; s.args[1] = w.y; ed.drag.moved = true; ed.dirty = true;
    if (w.on !== ed.drag.on) { ed.drag.on = w.on; if (w.on) say(`On ${w.on}. Hold Alt to place it freely.`, 3); }
    check(); drawRow(ed.drag.i); redraw();
    for (const [key, k] of [['ef-x', 0], ['ef-y', 1]]) { const el = $(key); if (el) el.value = s.args[k]; }
  });
  window.addEventListener('pointerup', (e) => {
    const down = ed.down, drag = ed.drag; ed.down = null; ed.drag = null;
    if (drag) { controls.enabled = true; if (drag.moved) { remember(drag.before); changed({ list: false }); drawRow(drag.i); showBad(); } return; }
    if (!ed.on || !ed.addByClick || !down || down.moved || e.target !== canvas || e.button !== 0) return;
    const p = fieldPoint(e); if (p) { const w = written(p, e); addStep('goto', [w.x, w.y]); }
  });

  // ---------- play, save, new ----------
  const sync = () => deps.readRoute(draftText(ed.steps));         // hands the working copy to the route player
  $('edit-play').addEventListener('click', (e) => deps.toggleRoute(e));
  $('edit-from').addEventListener('click', (e) => deps.toggleRoute(e, ed.sel));
  const today = () => { const d = new Date(), two = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`; };
  $('edit-save').addEventListener('click', async () => {
    const name = $('edit-name').value.replace(/["#\r\n]/g, '').trim(), slug = slugOf(name);
    if (!slug) { say('Give the route a name first (letters or digits), in the box beside Save.', 5); $('edit-name').focus(); return; }
    const there = ROUTES.find((r) => r.id === 'mine:' + slug);
    if (there && there.id !== ed.sourceId && !armed('save:' + slug, `There is already a saved route called "${there.label}". Press Save again to replace it.`)) return;
    const text = draftText(ed.steps, [`ROUTE "${name}"`, `Built in the simulator's route editor on ${today()}, starting from ${ed.sourceLabel}.`,
      'Saved in the static folder as batman.auton version 2 JSON. The robot code is not changed.',
      'The steps are explained at the top of robot-copy/static/skills_route.txt.']);
    try {
      const r = await saveUserRoute(name, text);
      Object.assign(ed, { dirty: false, sourceId: r.id, sourceLabel: r.label }); persist();
      await deps.pickRoute(r.id); drawNote();
      const wrong = ed.bad.filter(Boolean).length;
      say(`Saved as <b>${esc(name)}</b>. It is in the Route menu now` + (wrong ? `, but ${wrong} step${wrong > 1 ? 's' : ''} still need fixing.` : '.') + ' The robot code is not changed.', 8);
    } catch (err) { say('Not saved: ' + (err.message || err) + '.', 12); }
  });
  // A name no route has yet, built-in or saved: "My route", "My route 2", ...
  function freeName() { for (let n = 1; ; n++) { const name = n === 1 ? 'My route' : `My route ${n}`; const slug = slugOf(name); if (!ROUTES.some((r) => r.slug === slug)) return name; } }
  // A new route to build: the start pose every route here uses, the Preload held, and clicking the field switched
  // on, so the first click on the tiles is already the first point. Reached from "New route" in the list of routes
  // (Watch or Edit) and from the button at the bottom of the editor.
  async function startNew() {
    if (auto.active) { say('Stop the run before starting a new route.', 4); return; }
    if (!mayDiscard('new', 'start a new route')) return;
    if (!ed.on) { await setMode(true); if (!ed.on) return; if (!mayDiscard('new', 'start a new route')) return; }
    setSteps(parseDraft('start -59.95 0.0 180.0\nrollers hold 30   # keeps hold of the Preload'), { sourceId: null, sourceLabel: 'a new route', name: freeName(), sel: 1 });
    setAddByClick(true, true);
    say('<b>New route.</b> The robot starts in Red 1 with the Preload. Click the tiles to add points (they jump to the white crosses), or add a ready-made move. Play tries it; Save puts it in the menu.', 12);
  }
  $('edit-new').addEventListener('click', startNew);
  // ---------- loading a route file from the computer ----------
  // The Route menu lists the routes in the simulator's static folder. This takes any route file from anywhere on
  // the computer into the working copy, so one a teammate sends, or one copied out of the repository, can be
  // played and changed here and then saved into the menu. Both formats the player reads are accepted: batman.auton
  // version 2 JSON (what the robot runs) and the old one-step-per-line text route. Comment lines above a step
  // become its notes, as they do for a route picked from the menu.
  function loadText(text, fileName) {
    const steps = parseDraft(text);
    if (!steps.length) throw new Error('the file has no steps');
    let name = fileName.replace(/\.(auton\.)?(json|txt)$/i, '').trim();
    if (text.trimStart().startsWith('{')) {
      try { const routine = JSON.parse(text); if (typeof routine.name === 'string' && routine.name.trim()) name = routine.name.trim(); } catch { /* parseDraft has already said what is wrong with it */ }
    }
    setSteps(steps, { sourceId: null, sourceLabel: `the file ${fileName}`, name });
    const wrong = ed.bad.filter(Boolean).length;
    say(`<b>${esc(fileName)}</b> is in the editor: ${steps.length} steps` + (wrong ? `, ${wrong} of them red and needing fixing` : '')
      + '. Play tries it; Save puts it in the menu.', 12);
  }
  const loadGuard = () => {
    if (auto.active) { say('Stop the run before loading a route.', 4); return false; }
    return mayDiscard('loadfile', 'load a file over it');
  };
  $('edit-load').addEventListener('click', () => {
    if (!loadGuard()) return;
    $('edit-file').value = '';                       // picking the same file twice must count both times
    $('edit-file').click();
  });
  $('edit-file').addEventListener('change', async () => {
    const file = $('edit-file').files?.[0]; if (!file) return;
    try { loadText(await file.text(), file.name); }
    catch (err) { say(`That file was not loaded: ${esc(err.message || String(err))}.`, 12); }
  });
  // dropping a file on the editor panel is the same as Load a file
  $('route-edit').addEventListener('dragover', (e) => { if ([...e.dataTransfer.types].includes('Files')) e.preventDefault(); });
  $('route-edit').addEventListener('drop', async (e) => {
    const file = e.dataTransfer?.files?.[0]; if (!file) return;      // moving a step about in the list is not a file
    e.preventDefault();
    if (!loadGuard()) return;
    try { loadText(await file.text(), file.name); }
    catch (err) { say(`That file was not loaded: ${esc(err.message || String(err))}.`, 12); }
  });
  $('edit-revert').addEventListener('click', () => { if (mayDiscard('revert', 'load the picked route again')) load(deps.routePick()); });
  $('edit-remove').addEventListener('click', async () => {
    const p = deps.routePick(); if (!p.user) return;
    if (auto.active) { say('Stop the run first.', 3); return; }
    if (!armed('remove:' + p.id, `Press Delete route again to delete "${p.label}" for good.`)) return;
    try { await deleteUserRoute(p); ed.dirty = false; persist(); await deps.pickRoute(ROUTES[0].id); say(`Deleted "${esc(p.label)}".`, 5); }
    catch (err) { say('Not deleted: ' + (err.message || err) + '.', 10); }
  });
  $('edit-name').addEventListener('input', persist);

  // ---------- Watch / Edit ----------
  let viewed = false;
  async function setMode(on) {
    if (on === ed.on) return;
    if (auto.active) { say('Stop the run before changing between Watch and Edit.', 4); return; }
    ed.on = on; view.visible = on;
    $('mode-watch').classList.toggle('on', !on); $('mode-edit').classList.toggle('on', on);
    $('route-watch').hidden = on; $('route-edit').hidden = !on; $('p-route').classList.toggle('wide', on);
    $('route-pick-note').textContent = on ? 'Route to edit. You change a working copy; nothing is saved until you press Save.' : 'Route to play. Auto Skills and "Run the route" both play the one that is lit.';
    if (!on) { ed.addByClick = false; $('edit-click').classList.remove('on'); await deps.readRoute(); deps.placePage(); return; }
    const pick = deps.routePick();
    if (!ed.loaded) {
      let kept = null; try { kept = JSON.parse(store.get('route:draft') || 'null'); } catch { kept = null; }
      if (kept?.steps?.length) { setSteps(kept.steps, { sourceId: kept.sourceId, sourceLabel: kept.sourceLabel, name: kept.name || '', dirty: true }); say('Your unsaved changes from last time are back in the editor. "Start again" throws them away.', 8); }
      else await load(pick);
    } else if (!ed.dirty && ed.sourceId !== pick.id) await load(pick);
    else { drawList(); drawNote(); redraw(); }
    if (!viewed) { viewed = true; deps.setView('top'); }
    deps.placePage();
  }
  $('mode-watch').addEventListener('click', () => setMode(false));
  $('mode-edit').addEventListener('click', () => setMode(true));

  return {
    get on() { return ed.on; }, get dirty() { return ed.dirty; }, state: ed, kinds: KINDS, moves: MOVES, plan, setMode, sync, mayDiscard, select, addStep, addMove, startNew, snapToGrid,
    // the Route menu picked another route: Edit mode takes a working copy of it
    picked() { if (ed.on) { const p = deps.routePick(); if (ed.sourceId === p.id && !ed.dirty) drawNote(); else load(p); } },
    // a run was stopped part-way: select the step it had reached, ready to change
    stopped(i) { if (ed.on && i >= 0 && i < ed.steps.length) select(i); },
    showStep() { if (ed.on) { [...$('edit-list').children].forEach((li, k) => { li.className = rowClass(k); }); if (auto.active) $('edit-list').children[auto.i]?.scrollIntoView({ block: 'nearest' }); } },
    saveAvailable(ok) { ed.canSave = ok; },
  };
}
