// The real robot beside the simulator. Only in the desktop app (Main Skills Sim.exe): the app reads the robot
// program's output through a USB cable to the VEX controller (or the brain) and hands every line to this page as
// a message. The robot code sends its state ten times a second (include/robot/sim_link.hpp in the robot code):
//   @sim 1 MS MODE X Y HEADING LY LX RY RX BUTTONS      and now and then      @sim hello CODE_NAME
// With that the page
//   - draws the real robot on the field: an orange outline where the robot's odometry says it is, and its path;
//   - lets the robot's controller drive the simulated robot in Driver Control, with the same sticks and buttons;
//   - starts the simulator's route when the robot's Autonomous starts, and a Free run when Driver Control starts;
//   - records the real and the simulated robot side by side, ten pairs a second, and saves each run to a file
//     (recordings\ beside the app, or Documents\Main Skills Sim\recordings).
// Positions are compared in the route file's frame: inches from the field's centre, the red wall at x = -72,
// heading in degrees counter-clockwise with 180 facing the red wall. The simulator's own frame is moved into it
// with fieldToRoute below (the reverse of routeToField in route.js).
import * as THREE from 'three';

const BUTTONS = { L1: 1, L2: 2, R1: 4, R2: 8, Up: 16, Down: 32, Left: 64, Right: 128, X: 256, B: 512, Y: 1024, A: 2048 };
// Where each controller button sits on a standard gamepad, so the robot's controller reads like one (main.js).
const PAD_INDEX = { A: 0, B: 1, X: 2, Y: 3, L1: 4, R1: 5, L2: 6, R2: 7, Up: 12, Down: 13, Left: 14, Right: 15 };
const MODES = { a: 'Autonomous', d: 'Driver control', x: 'Disabled' };
const FRESH_MS = 600;            // a robot line older than this no longer drives the simulated robot

export function initRobotLink(d) {
  const $ = (id) => document.getElementById(id);
  const app = window.chrome?.webview;
  const wrap180 = (deg) => { let a = deg % 360; if (a > 180) a -= 360; if (a <= -180) a += 360; return a; };
  const fieldToRoute = (p) => ({ x: p.x - d.FIELD.centre, y: p.y - d.FIELD.centre, h: wrap180(p.heading * 180 / Math.PI) });

  const saved = (() => { try { return JSON.parse(d.store.get('robot:options') || '{}'); } catch { return {}; } })();
  const opt = { show: saved.show ?? true, drive: saved.drive ?? true, start: saved.start ?? true, record: saved.record ?? true };
  const state = { status: app ? 'off' : 'browser', words: '', code: null, last: null, lastAt: 0, mode: null, joinedLate: false, log: [], rec: null, savedFile: null, connected: false };

  // ---------- the real robot on the field ----------
  const ghost = new THREE.Group(); ghost.visible = false;
  {
    const L = d.ROBOT.chassis.railLength.value / 2, W = d.ROBOT.chassis.outerWidth.value / 2;
    const mat = new THREE.LineBasicMaterial({ color: 0xff8a2a, transparent: true, opacity: 0.95, depthTest: false });
    const line = (pts) => { const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts.map(([x, z]) => new THREE.Vector3(x, 0, z))), mat); l.renderOrder = 11; l.frustumCulled = false; ghost.add(l); };
    line([[-L, -W], [L, -W], [L, W], [-L, W], [-L, -W]]);
    line([[-L + 1, -W + 1], [L - 1, -W + 1], [L - 1, W - 1], [-L + 1, W - 1], [-L + 1, -W + 1]]);
    line([[0, 0], [L + 3, 0], [L + 1.5, -1.2], [L + 3, 0], [L + 1.5, 1.2]]);
    d.scene.add(ghost);
  }
  const path = { pts: [], line: new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xff8a2a, transparent: true, opacity: 0.9, depthTest: false })) };
  path.line.frustumCulled = false; path.line.renderOrder = 9; d.scene.add(path.line);
  function pathReset() { path.pts.length = 0; path.line.geometry.dispose(); path.line.geometry = new THREE.BufferGeometry(); }
  function pathAdd(f) {
    const p = d.toScene(f.x, f.y, 0.3), last = path.pts[path.pts.length - 1];
    if (last && last.distanceTo(p) < 0.2) return;
    path.pts.push(p); if (path.pts.length > 4000) path.pts.shift();
    path.line.geometry.dispose(); path.line.geometry = new THREE.BufferGeometry().setFromPoints(path.pts);
  }

  // ---------- the robot's lines ----------
  function parse(text) {
    const w = text.trim().split(/\s+/);
    if (w[0] !== '@sim') return null;
    if (w[1] === 'hello') return { hello: w.slice(2).join(' ') || 'robot' };
    if (w[1] !== '1' || w.length < 12) return null;
    const n = w.slice(2).map(Number), mode = w[3];
    if (!MODES[mode] || [n[0], ...n.slice(2)].some((v) => !Number.isFinite(v))) return null;
    return { ms: n[0], mode, x: n[2], y: n[3], h: n[4], ly: n[5], lx: n[6], ry: n[7], rx: n[8], buttons: n[9] };
  }

  function onLine(text) {
    if (text.startsWith('@tune')) { if (d.onTune?.(text)) return; }   // tuning results (tuning.js)
    const m = parse(text);
    if (!m) { state.log.push(text); if (state.log.length > 8) state.log.shift(); return; }
    if (m.hello) { if (state.code !== m.hello) { state.code = m.hello; } return; }
    const prev = state.mode;
    state.last = m; state.lastAt = performance.now(); state.mode = m.mode;
    if (prev === null) state.joinedLate = m.mode !== 'x';           // the robot was already running when the link came up
    else if (prev !== m.mode) { state.joinedLate = false; modeChanged(prev, m.mode); }
    if (state.rec) record(m);
    if (state.rec || opt.show) pathAdd(d.routeToField(m.x, m.y, m.h));
   
  }

  function modeChanged(prev, mode) {
    if (state.rec?.auto) finishRecording();                         // a run the robot started has ended
    if (mode === 'a') {
      if (opt.start) { if (d.auto.active) d.toggleRoute(); d.toggleRoute(); }
      if (opt.record) startRecording('autonomous', true);
      d.say('The real robot started <b>Autonomous</b>' + (opt.start ? '; the route started here too.' : '.'), 5);
    } else if (mode === 'd') {
      if (opt.start) d.startFree();                                  // also ends a route still playing here
      if (opt.record) startRecording('driver', true);
      d.say('The real robot is in <b>Driver control</b>' + (opt.start ? '; a Free run started here too.' : '.'), 5);
    } else d.say('The real robot is disabled.', 4);
  }

  // The robot's controller as a gamepad for main.js, while the robot is in Driver control and its lines are fresh.
  function pad() {
    const m = state.last;
    if (!opt.drive || !m || m.mode !== 'd' || performance.now() - state.lastAt > FRESH_MS) return null;
    const buttons = Array.from({ length: 16 }, () => ({ pressed: false }));
    for (const [name, bit] of Object.entries(BUTTONS)) if (m.buttons & bit) buttons[PAD_INDEX[name]] = { pressed: true };
    return { connected: true, robot: true, axes: [m.lx / 127, -m.ly / 127, m.rx / 127, -m.ry / 127], buttons };
  }

  // ---------- recording ----------
  function startRecording(mode, auto) {
    if (state.rec) finishRecording();
    pathReset();
    state.rec = { mode, auto, ms0: null, startedAt: new Date(), route: mode === 'autonomous' ? d.routeLabel() : null, samples: [] };
   
  }
  function record(m) {
    const r = state.rec;
    if (r.ms0 === null) r.ms0 = m.ms;
    const sim = fieldToRoute(d.pose), believed = fieldToRoute(d.odo), round = (v) => Math.round(v * 100) / 100;
    r.samples.push({ t: round((m.ms - r.ms0) / 1000), robotMode: m.mode, real: [m.x, m.y, m.h], sim: [round(sim.x), round(sim.y), round(sim.h)],
      simOdometry: [round(believed.x), round(believed.y), round(believed.h)], sticks: [m.ly, m.lx, m.ry, m.rx], buttons: m.buttons });
  }
  async function finishRecording() {
    const r = state.rec; state.rec = null;
    if (!r || !r.samples.length) return;
    const two = (v) => String(v).padStart(2, '0'), s = r.startedAt;
    const name = `${s.getFullYear()}-${two(s.getMonth() + 1)}-${two(s.getDate())}-${two(s.getHours())}${two(s.getMinutes())}${two(s.getSeconds())}-${r.mode}`;
    const file = {
      format: 'main-skills-sim.recording', version: 1, saved: new Date().toISOString(), started: s.toISOString(),
      robotCode: state.code, mode: r.mode, startedBy: r.auto ? 'the robot' : 'the Record button', route: r.route,
      simulatorPoints: d.score(), seconds: r.samples[r.samples.length - 1].t,
      units: 'inches and degrees in the route file frame: origin at the field centre, red wall at x = -72, heading counter-clockwise, 180 facing the red wall',
      columns: { t: 'seconds since the recording started (robot clock)', real: 'the real robot\'s odometry [x, y, heading]',
        sim: 'where the simulated robot really is [x, y, heading]', simOdometry: 'where the simulated robot believes it is [x, y, heading]',
        sticks: 'controller sticks [left Y, left X, right Y, right X], -127..127', buttons: 'L1 1, L2 2, R1 4, R2 8, Up 16, Down 32, Left 64, Right 128, X 256, B 512, Y 1024, A 2048' },
      samples: r.samples,
    };
    try {
      const res = await fetch(`/api/recordings/save?name=${name}`, { method: 'POST', body: JSON.stringify(file) });
      const out = await res.json();
      if (!out.ok) throw new Error(out.error || res.status);
      state.savedFile = out.file;
      d.say(`Recording saved: <b>${name}.json</b> (${r.samples.length} pairs).`, 6);
    } catch (err) { d.say('The recording could not be saved: ' + (err.message || err), 8); }
   
  }

  // ---------- the page ----------
  let uiT = 0;
  function onStatus(status, words) {
    state.status = status; state.words = words; state.connected = status === 'connected';
    if (!state.connected) { state.mode = null; state.last = null; if (state.rec) finishRecording(); }
   
  }
  const rows = (pairs) => pairs.map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('');
  const fmt = (p) => p ? `x ${p.x.toFixed(1)} &nbsp;y ${p.y.toFixed(1)} &nbsp;${p.h.toFixed(1)}&deg;` : '&ndash;';
  function draw() {
    const fresh = state.last && performance.now() - state.lastAt < 2000;
    $('rl-status').textContent = state.status === 'browser' ? 'The robot link works in the desktop app (Main Skills Sim.exe), not in the browser.' : state.words || 'Not connected.';
    const on = state.status !== 'off' && state.status !== 'browser';
    $('rl-connect').textContent = on ? 'Disconnect' : 'Connect to the robot';
    $('rl-connect').classList.toggle('on', on); $('rl-connect').disabled = !app;
    for (const k of Object.keys(opt)) $('rl-' + k).classList.toggle('on', opt[k]);
    const m = state.last, real = m && { x: m.x, y: m.y, h: m.h }, sim = fieldToRoute(d.pose), believed = fieldToRoute(d.odo);
    const off = real ? `<b>${Math.hypot(real.x - believed.x, real.y - believed.y).toFixed(2)} in</b>, ${Math.abs(wrap180(real.h - believed.h)).toFixed(1)}&deg;` : '&ndash;';
    $('rl-now').innerHTML = rows([
      ['Robot code', state.code ?? '&ndash;'],
      ['Mode', m ? MODES[m.mode] + (state.joinedLate ? ' (was already running)' : '') + (fresh ? '' : ' &ndash; no news for a while') : '&ndash;'],
      ['Real robot (its odometry)', fmt(real)], ['Simulated robot believes', fmt(believed)], ['Simulated robot is at', fmt(sim)],
      ['Real vs simulated odometry', off],
      ['Sticks', m ? `left ${m.ly} / ${m.lx}, right ${m.ry} / ${m.rx}` : '&ndash;'],
      ['Buttons', m ? Object.keys(BUTTONS).filter((k) => m.buttons & BUTTONS[k]).join(' ') || 'none' : '&ndash;'],
    ]);
    const r = state.rec;
    $('rl-rec').innerHTML = r ? `Recording ${r.mode}: <b>${r.samples.length}</b> pairs, ${(r.samples.length ? r.samples[r.samples.length - 1].t : 0).toFixed(1)} s.`
      : state.savedFile ? `Last saved: ${state.savedFile}` : 'Nothing recorded yet.';
    $('rl-rec-btn').textContent = r ? 'Stop and save' : 'Start recording';
    $('rl-rec-btn').classList.toggle('on', !!r);
    $('rl-log').textContent = state.log.length ? state.log.join('\n') : '(none yet)';
  }

  function frame(dt) {
    const m = state.last, fresh = m && performance.now() - state.lastAt < 2000;
    ghost.visible = opt.show && !!fresh;
    path.line.visible = opt.show;
    if (ghost.visible) { const f = d.routeToField(m.x, m.y, m.h); ghost.position.copy(d.toScene(f.x, f.y, 0.5)); ghost.rotation.set(0, f.heading, 0); }
    uiT += dt;
    if (uiT > 0.2) { uiT = 0; if (!$('p-robot').classList.contains('min')) draw(); }   // the page is only filled in while open
  }

  $('rl-connect').addEventListener('click', () => {
    if (!app) return;
    const on = state.status !== 'off';
    app.postMessage(on ? 'robot-disconnect' : 'robot-connect');
    if (!on) onStatus('searching', 'Looking for the robot...');
  });
  for (const k of Object.keys(opt)) $('rl-' + k).addEventListener('click', () => { opt[k] = !opt[k]; d.store.set('robot:options', JSON.stringify(opt)); draw(); });
  $('rl-rec-btn').addEventListener('click', () => {
    if (state.rec) finishRecording();
    else { startRecording(state.last?.mode === 'a' ? 'autonomous' : 'driver', false); d.say('Recording. It is saved when you press Stop and save.', 4); }
    draw();
  });
  app?.addEventListener('message', (e) => {
    const msg = e.data;
    if (!msg || typeof msg.robot !== 'string') return;
    if (msg.robot === 'line') onLine(String(msg.text));
    else if (msg.robot.startsWith('status:')) onStatus(msg.robot.slice(7), String(msg.text));
  });
  draw();

  // feed: hands the page a line as if the robot had sent it (for tests from the console).
  return { pad, frame, feed: onLine, status: onStatus, state, opt, fieldToRoute, finishRecording };
}
