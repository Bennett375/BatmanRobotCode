// The Skills route. The robot program's copy is written down once, in robot-copy/static/skills_route.txt, and read
// twice: by the robot program (robot-copy/src/autonomous/skills_route.cpp) and by this file. The grammar is
// described at the top of the route file; keep this reader and the C++ one in step when a command is added.
// The simulator's own routes, and everything saved from the route editor, are JSON instead (the batman.auton
// format, version 2) in robot-copy/static/, the folder shared with the robot code. Old text files are still read.
import { FIELD } from './field-data.js';

export const ROUTE_URL = '../robot-copy/static/skills-route-22.auton.json';
// The routes the Route menu offers. The first is the one played unless another is picked.
// The robot code's route is first, so the page opens with it unless another is remembered. All of them
// are batman.auton version 2 JSON in the simulator's static folder (robot-copy/static), the same folder
// the route editor saves into. The robot program's own copy of route 22 is still
// robot-copy/static/skills_route.txt, which is what the robot is built from.
export const ROUTES = [
  { id: '22', slug: 'skills-route-22', label: 'Route 22 (robot code)', file: 'robot-copy/static/skills-route-22.auton.json', url: ROUTE_URL, about: 'The route the robot program in VS Code is built from. Straight lines on the tile grid: the robot stops and turns only over tile intersections and drives straight from one to the next, along the tile lines or diagonally. It stays out of the lane beside the first Goal. 88 points in 57.0 s.' },
  { id: '21', slug: 'route-21', label: 'Route 21 (curves, quicker)', file: 'robot-copy/static/route-21.auton.json', url: '../robot-copy/static/route-21.auton.json', about: 'The same drops as route 22, driven in curves and down the lane between the first Goal and the red wall: 88 points in 54.9 s, and still 88 when every load comes 0.6 s late. Simulator only.' },
  { id: '20', slug: 'route-20', label: 'Route 20 (robot code until 2 Dec)', file: 'robot-copy/static/route-20.auton.json', url: '../robot-copy/static/route-20.auton.json', about: 'The robot code from 30 Nov to 2 Dec 2026. Route 17 with the stops taken out that could go: 88 points in 53.6 s. On the way to the second tape-line stack its back corner hits the Cups against the red wall. Simulator only.' },
  { id: '17', slug: 'route-17', label: 'Route 17 (robot code until 30 Nov)', file: 'robot-copy/static/route-17.auton.json', url: '../robot-copy/static/route-17.auton.json', about: 'The robot code until 30 Nov 2026. Reverses down the lane beside the first Goal, drives to points on the field, aims each push onto a Goal at the Goal, and waits at the Loader for the load itself. 88 points in 56.8 s. Simulator only.' },
  { id: '19', slug: 'route-19', label: 'Route 19 (wall checks on)', file: 'robot-copy/static/route-19.auton.json', url: '../robot-copy/static/route-19.auton.json', about: 'Route 17 with its distance-sensor wall checks switched on at each Loader visit. Not tested since the pushes onto the Goals were changed in both routes.' },
];

const num = (w) => (w !== undefined && w !== '' && Number.isFinite(Number(w)) ? Number(w) : null);
const nums = (args, from, count) => { const out = args.slice(from, from + count).map(num); return out.length === count && out.every((v) => v !== null) ? out : null; };

const speedOk = (w) => { const v = num(w); return v !== null && v >= 1 && v <= 127; };
// One checker per command; returns an error message, or nothing when the step is fine. Same limits as the C++.
const CHECK = {
  start: (a) => (a.length === 3 && nums(a, 0, 3) ? '' : 'needs X Y HEADING'),
  // drive INCHES [SPEED] [for MS]. `for` is the move's time limit, for moves meant to end against something.
  drive: (a) => {
    const r = a.slice(), f = r.indexOf('for');
    if (f >= 0) { const ms = num(r[f + 1]); if (f !== r.length - 2 || ms === null || ms < 100 || ms > 10000) return 'needs a time from 100 to 10000 ms after for'; r.splice(f, 2); }
    return nums(r, 0, 1) && (r.length === 1 || (r.length === 2 && speedOk(r[1]))) ? '' : 'needs a distance in inches, then optionally a speed from 1 to 127 and for MS';
  },
  // onto MAX_IN [SPEED] [for MS]: reverse straight until something (a Goal in the aligner) stops the robot
  onto: (a) => {
    const r = a.slice(), f = r.indexOf('for');
    if (f >= 0) { const ms = num(r[f + 1]); if (f !== r.length - 2 || ms === null || ms < 100 || ms > 10000) return 'needs a time from 100 to 10000 ms after for'; r.splice(f, 2); }
    const n = nums(r, 0, 1);
    return n && n[0] > 0 && n[0] <= 24 && (r.length === 1 || (r.length === 2 && speedOk(r[1]))) ? '' : 'needs the furthest to go in inches (up to 24), then optionally a speed from 1 to 127 and for MS';
  },
  turn: (a) => { const r = a.slice(1); if (r[0] === 'left' || r[0] === 'right') r.shift(); if (r.length && r[0] !== 'for') { if (!speedOk(r[0])) return 'needs a speed from 1 to 127'; r.shift(); }
    return (r.length === 0 || (r.length === 2 && r[0] === 'for' && num(r[1]) !== null && num(r[1]) >= 100 && num(r[1]) <= 10000)) && nums(a, 0, 1) ? '' : 'needs a heading in degrees, optionally left or right, a speed from 1 to 127 and for MS'; },
  // setpose X Y [HEADING]: tell the odometry where the robot is (after it has seated against something known)
  // seat GX GY [BEHIND]: the robot has backed onto the Goal at GX GY; its axis is BEHIND in (8.45) behind the centre
  seat: (a) => ((a.length === 2 || a.length === 3) && nums(a, 0, a.length) && (a.length === 2 || (Number(a[2]) > 0 && Number(a[2]) <= 18)) ? '' : 'needs the Goal\'s X Y, optionally how far behind the centre it sits'),
  // square HEADING: the robot is pressed square against something (both bumpers on a Toggle): set the odometry heading
  square: (a) => (a.length === 1 && nums(a, 0, 1) ? '' : 'needs a heading in degrees'),
  setpose: (a) => ((a.length === 2 || a.length === 3) && nums(a, 0, a.length) ? '' : 'needs X Y, optionally a heading in degrees'),
  // wall SIDE [LIMIT]: read the distance sensor on that side and correct the position from the wall it faces;
  // a correction bigger than LIMIT inches (3) is taken as something in the way and ignored
  // with log as the last word the correction is worked out and recorded but not applied
  wall: (a) => { const r = a[a.length - 1] === 'log' ? a.slice(0, -1) : a; return (r.length === 1 || (r.length === 2 && num(r[1]) !== null && num(r[1]) > 0 && num(r[1]) <= 12)) && ['front', 'back', 'left', 'right'].includes(r[0]) ? '' : 'needs front, back, left or right, optionally the biggest correction to accept (0 to 12 in), optionally log'; },
  goto: (a) => {
    const rest = a.slice(2); if (rest[0] === 'back') rest.shift();
    const f = rest.indexOf('for');
    if (f >= 0) { const ms = num(rest[f + 1]); if (ms === null || ms < 100 || ms > 10000) return 'needs a time from 100 to 10000 ms after for'; rest.splice(f, 2); }
    const w = rest.indexOf('within');
    if (w >= 0) { const r = num(rest[w + 1]); if (r === null || r < 0 || r > 24) return 'needs a distance from 0 to 24 in after within'; rest.splice(w, 2); }
    return nums(a, 0, 2) && rest.length <= 1 && (rest.length === 0 || speedOk(rest[0])) ? '' : 'needs X Y, then optionally back, a speed from 1 to 127, and within IN';
  },
  wait: (a) => { const n = a.length === 1 && nums(a, 0, 1); return n && n[0] >= 0 && n[0] <= 60000 ? '' : 'needs a time from 0 to 60000 ms'; },
  // deadline SECONDS ... resume: if more than SECONDS of the run have gone by, skip to the step after the next resume
  deadline: (a) => { const n = a.length === 1 && nums(a, 0, 1); return n && n[0] > 0 && n[0] < 60 ? '' : 'needs a time into the run in seconds (0 to 60)'; },
  resume: (a) => (a.length === 0 ? '' : 'takes nothing after it'),
  // wait_load MAX [MIN]: wait at the Loader until the load is inside the intake, no less than MIN and no more than MAX ms
  wait_load: (a) => { const n = (a.length === 1 || a.length === 2) && nums(a, 0, a.length); return n && n[0] >= 200 && n[0] <= 10000 && (a.length === 1 || (n[1] >= 0 && n[1] <= n[0])) ? '' : 'needs the longest wait in ms (200 to 10000), optionally the shortest'; },
  intake: (a) => (a.length === 1 && ['in', 'out', 'stop'].includes(a[0]) ? '' : 'needs in, out or stop'),
  toggle: (a) => { const n = a.length === 1 && nums(a, 0, 1); return a.length === 0 || (n && Number.isInteger(n[0]) && n[0] >= 1 && n[0] <= 8) ? '' : 'takes nothing, or a number of quarter-turns from 1 to 8'; },
  rollers: (a) => {
    if (a.length === 1 && ['in', 'out', 'stop', 'release'].includes(a[0])) return '';
    if (a.length === 2 && a[0] === 'hold') { const n = nums(a, 1, 1); if (n && n[0] >= 0) return ''; }
    if (a.length === 3 && a[0] === 'out_for') { const n = nums(a, 1, 2); if (n && n[0] >= 0 && n[1] >= 0 && n[1] <= 60000) return ''; }
    return 'needs in, out, stop, hold SPEED, release or out_for SPEED MS';
  },
  claw: (a) => { if (a.length === 1 && ['up', 'wait'].includes(a[0])) return ''; const n = (a.length === 1 || (a.length === 2 && a[1] === 'nowait')) && nums(a, 0, 1); return n && n[0] >= 0 && n[0] <= 120 ? '' : 'needs up, wait, or an angle from 0 to 120 (optionally followed by nowait)'; },
  // pickup stand: one press of the driver's standing-pin macro (controls.cpp, run_pickup_stand). A route
  // presses it twice, with the reverse over the Pin in between: the first raises the claw and starts a
  // gentle intake, the second drops it onto the Pin, runs the rollers in and returns the claw to 90.
  pickup: (a) => (a.length === 0 || (a.length === 1 && a[0] === 'stand') ? '' : 'takes stand, or nothing after it'),
  lift: (a) => { if (a.length === 1 && a[0] === 'wait') return ''; const n = (a.length === 1 || (a.length === 2 && a[1] === 'nowait')) && nums(a, 0, 1); return n && n[0] >= 0 && n[0] <= 5000 ? '' : 'needs wait, or a position from 0 to 5000 (optionally followed by nowait)'; },
  // what the drive team puts into the Loader next; the robot does nothing for this step
  load: (a) => (a.length === 1 && ['pin', 'cup', 'both'].includes(a[0]) ? '' : 'needs pin, cup or both'),
};

// The same check for one step, for the route editor: '' when the step is fine, otherwise what is wrong with it.
const hasCommand = (command) => Object.prototype.hasOwnProperty.call(CHECK, command);
export const checkStep = (command, args) => hasCommand(command) ? CHECK[command](args) : 'is not a route command';

// ---------- routes built in the route editor ----------
// They are saved by the simulator's own server (serve.ps1 or the desktop app) as versioned JSON in
// robot-copy/static/, the same folder the bundled routes live in. When the simulator runs inside the robot
// repository, the server also writes the same file to the repository's static/ folder, so the robot code and
// the simulator share one set of route files.
const API = '/api/routes';
export const slugOf = (name) => String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
export const userRoute = (slug, name) => ({ id: 'mine:' + slug, slug, user: true, label: name, file: `robot-copy/static/${slug}.auton.json`, url: `../robot-copy/static/${slug}.auton.json`, about: 'Built in the route editor and saved in the static folder. Simulator only: the robot code is not changed.' });
// Adds the saved routes to ROUTES. Returns false when the server cannot save routes (an older serve.ps1 still
// running, or the page served by something else), so the editor can say so.
export async function loadUserRoutes() {
  try {
    const res = await fetch(API, { cache: 'no-store' }); if (!res.ok) return false;
    const data = await res.json(); if (!data.ok) return false;
    for (const r of data.routes) if (!ROUTES.some((x) => x.slug === r.slug)) ROUTES.push(userRoute(r.slug, r.name));
    return true;
  } catch { return false; }
}
async function post(path, slug, body) {
  const res = await fetch(`${API}/${path}?name=${encodeURIComponent(slug)}`, { method: 'POST', headers: { 'Content-Type': 'text/plain; charset=utf-8' }, body: body ?? '' });
  let data = null; try { data = await res.json(); } catch { /* not this server */ }
  if (!res.ok || !data?.ok) throw new Error(data?.error || (res.status === 404 ? 'this simulator window cannot save routes; close it and open "Start simulator.cmd" again' : `the server answered ${res.status}`));
  return data;
}
// One route in the canonical format: every step is a command with its words as string arguments. The comment
// lines above a step are kept with it as that step's notes, so they come back when the route is opened again;
// the top-level notes hold them all for tools that read only those.
export function canonicalFromDraft(name, draft) {
  const notesOf = (step) => (step.lead || []).map((line) => line.replace(/^\s*#\s?/, '')).filter(Boolean);
  return {
    format: 'batman.auton',
    version: 2,
    name: String(name).trim() || 'route',
    mode: 'SKILLS',
    settings: { route: 'BOOMERANG', backwards: false, speed: 60 },
    steps: draft.map((step) => ({
      type: 'command',
      name: step.command,
      args: step.args,
      ...(step.comment ? { comment: step.comment } : {}),
      ...(notesOf(step).length ? { notes: notesOf(step) } : {}),
    })),
    notes: draft.flatMap(notesOf),
  };
}
export async function saveUserRoute(name, text) {
  const slug = slugOf(name); if (!slug) throw new Error('give the route a name with letters or digits in it');
  const builtin = ROUTES.find((r) => r.slug === slug && !r.user);
  if (builtin) throw new Error(`"${builtin.label}" is a built-in route; give this one another name`);
  const draft = parseDraft(text);
  if (!draft.length) throw new Error('the route file has no steps');
  const invalid = draft.find((step) => checkStep(step.command, step.args));
  if (invalid) throw new Error(`cannot save invalid step: ${stepText(invalid)}`);
  const canonical = canonicalFromDraft(name, draft);
  await post('save', slug, JSON.stringify(canonical, null, 2) + '\n');
  let r = ROUTES.find((x) => x.id === 'mine:' + slug);
  if (r) r.label = name; else { r = userRoute(slug, name); ROUTES.push(r); }
  return r;
}
export async function deleteUserRoute(r) {
  await post('delete', r.slug);
  const k = ROUTES.indexOf(r); if (k >= 0) ROUTES.splice(k, 1);
}

// A route file as the editor holds it: one entry per step, keeping the comment at the end of its line and the
// comment and blank lines above it, so that a saved copy still carries the notes. The block of comments at the
// top of the file (above the first step) is not kept; the editor writes its own.
export function parseDraft(text) {
  const source = String(text).replace(/^\uFEFF/, '');
  if (source.trimStart().startsWith('{')) {
    let routine;
    try { routine = JSON.parse(source); } catch (error) { throw new Error(`invalid autonomous JSON: ${error.message}`); }
    if (!routine || routine.format !== 'batman.auton' || routine.version !== 2 ||
        !Array.isArray(routine.steps)) {
      throw new Error('expected batman.auton version 2 with a steps array');
    }
    return routine.steps.map((step, index) => {
      if (!step || step.type !== 'command' || typeof step.name !== 'string' ||
          !Array.isArray(step.args) ||
          !step.args.every((arg) => typeof arg === 'string' || typeof arg === 'number' || typeof arg === 'boolean')) {
        throw new Error(`Main Skills editor requires command steps (invalid step ${index + 1})`);
      }
      return {
        command: step.name.toLowerCase(),
        args: step.args.map(String),
        comment: typeof step.comment === 'string' ? step.comment : '',
        lead: index && Array.isArray(step.notes) ? step.notes.filter((n) => typeof n === 'string').map((n) => '# ' + n) : [],
      };
    });
  }
  const steps = []; let lead = [];
  for (const raw of source.split(/\r?\n/)) {
    const hash = raw.indexOf('#'), body = (hash >= 0 ? raw.slice(0, hash) : raw).trim(), comment = hash >= 0 ? raw.slice(hash + 1).trim() : '';
    if (!body) { lead.push(raw.trimEnd()); continue; }
    const [command, ...args] = body.split(/\s+/).map((w) => w.toLowerCase());
    while (lead.length && !lead[0]) lead.shift();
    steps.push({ command, args, comment, lead: steps.length ? lead : [] }); lead = [];
  }
  return steps;
}
export const stepText = (s) => [s.command, ...s.args].join(' ');
export function draftText(steps, header = []) {
  const out = header.map((h) => (h ? '# ' + h : '#'));
  if (out.length) out.push('');
  for (const s of steps) { if (s.lead?.length) out.push('', ...s.lead); out.push(stepText(s) + (s.comment ? '   # ' + s.comment : '')); }
  return out.join('\n') + '\n';
}

export function parseRoute(text) {
  const source = String(text).replace(/^\uFEFF/, '');
  if (source.trimStart().startsWith('{')) {
    const steps = [], errors = [];
    let routine;
    try { routine = JSON.parse(source); } catch (error) {
      return { steps, errors: [{ line: 0, message: `invalid autonomous JSON: ${error.message}` }] };
    }
    if (!routine || routine.format !== 'batman.auton' || routine.version !== 2 ||
        !Array.isArray(routine.steps)) {
      return { steps, errors: [{ line: 0, message: 'expected batman.auton version 2 with a steps array' }] };
    }
    routine.steps.forEach((step, index) => {
      const line = index + 1;
      if (!step || step.type !== 'command' || typeof step.name !== 'string' ||
          !Array.isArray(step.args) ||
          !step.args.every((arg) => typeof arg === 'string' || typeof arg === 'number' || typeof arg === 'boolean')) {
        errors.push({ line, message: `line ${line}: Main Skills routes require command steps` });
        return;
      }
      const command = step.name.toLowerCase(), args = step.args.map(String);
      const problem = hasCommand(command) ? CHECK[command](args) : 'is not a route command';
      if (problem) errors.push({ line, message: `line ${line} (${command}): ${problem}` });
      steps.push({ line, command, args, text: [command, ...args].join(' ') });
    });
    if (!steps.length && !errors.length) errors.push({ line: 0, message: 'the route file has no steps' });
    return { steps, errors };
  }
  const steps = [], errors = [];
  text.split(/\r?\n/).forEach((raw, i) => {
    const words = raw.replace(/#.*/, '').trim().split(/\s+/).filter(Boolean).map((w) => w.toLowerCase());
    if (!words.length) return;
    const [command, ...args] = words;
    const problem = hasCommand(command) ? CHECK[command](args) : 'is not a route command';
    if (problem) errors.push({ line: i + 1, message: `line ${i + 1} (${command}): ${problem}` });
    steps.push({ line: i + 1, command, args, text: words.join(' ') });
  });
  if (!steps.length) errors.push({ line: 0, message: 'the route file has no steps' });
  return { steps, errors };
}

export async function loadRoute(url = ROUTE_URL) {
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error(`could not read ${url} (${res.status})`);
  return parseRoute(await res.text());
}

// The route file uses the frame of the robot code (include/localization/field_config.hpp): origin at the centre of
// the field, heading counter-clockwise in degrees, the red Alliance Station's wall at x = -72 (the robot starts at
// x = -59.95 facing it, heading 180). The simulator's drawing frame has that wall at x = 0 and the same axes, so the
// route frame is the drawing frame moved to the field centre.
export function routeToField(x, y, headingDeg) {
  const h = (headingDeg * Math.PI) / 180;                           // wrapped to -pi..pi
  return { x: FIELD.centre + x, y: FIELD.centre + y, heading: Math.atan2(Math.sin(h), Math.cos(h)) };
}
