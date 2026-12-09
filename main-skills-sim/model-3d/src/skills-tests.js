// Skills route tests: plays the route file again and again, each time with one of the errors a real robot makes
// (see "what the robot believes" in main.js), and records what each run scored and where it lost time.
// Results of each round are written up in SKILLS_REPORT.md.
//
// In the page console:
//   sim.tests.run()                  the 10 runs in QUICK below, back to back, in the background
//   sim.tests.run({ all: true })     all 22
//   sim.tests.run({ only: [0, 6] })  just those (0 is the error-free check and is always run first)
//   sim.tests.state                  how far it has got
//   sim.tests.table()                one line per finished run
const D = Math.PI / 180;
const ZERO = { dx: 0, dy: 0, dh: 0, scale: 0, gyro: 0, loadDelay: 0, range: 0, rangeBias: 0, slip: 0 };
const T = (name, o = {}) => ({ name, ...ZERO, ...o });

export const TRIALS = [
  T('no error (check)'),
  T('set down 0.5 in further from the wall', { dx: 0.5 }),
  T('set down 0.25 in nearer the wall', { dx: -0.25 }),
  T('set down 0.5 in to one side', { dy: 0.5 }),
  T('set down 0.5 in to the other side', { dy: -0.5 }),
  T('set down 1 in to one side', { dy: 1 }),
  T('set down turned 2 degrees one way', { dh: 2 * D }),
  T('set down turned 2 degrees the other way', { dh: -2 * D }),
  T('set down turned 4 degrees', { dh: 4 * D }),
  T('tracking wheel reads 1 % long', { scale: 0.01 }),
  T('tracking wheel reads 1 % short', { scale: -0.01 }),
  T('tracking wheel reads 2 % long', { scale: 0.02 }),
  T('tracking wheel reads 2 % short', { scale: -0.02 }),
  T('inertial sensor reads 0.5 % long', { gyro: 0.005 }),
  T('inertial sensor reads 0.5 % short', { gyro: -0.005 }),
  T('inertial sensor reads 1 % long', { gyro: 0.01 }),
  T('inertial sensor reads 1 % short', { gyro: -0.01 }),
  T('every load 0.3 s late', { loadDelay: 0.3 }),
  T('every load 0.6 s late', { loadDelay: 0.6 }),
  T('every load 1.0 s late', { loadDelay: 1.0 }),
  T('mild mix of all of them', { dx: 0.3, dy: 0.3, dh: 1 * D, scale: 0.01, gyro: 0.005 }),
  T('mild mix, the other way', { dx: 0.3, dy: -0.3, dh: -1 * D, scale: -0.01, gyro: -0.005 }),
  // 22, 23: the robot crabs. Not in the 10 that run by default: sim.tests.run({ only: [22, 23] })
  T('drifts 2 % to its right as it drives', { slip: 0.02 }),
  T('drifts 2 % to its left as it drives', { slip: -0.02 }),
];

// Every run with an error in it also has distance sensors that read wrong: 3 % and SENSOR_BIAS inches, long in
// the odd-numbered runs and short in the even ones. It only matters to routes that have `wall` steps.
// A V5 Distance Sensor is good to about 15 mm (0.6 in) close up and 5 % further away. A fixed error of that
// size looks exactly like a sensor entered in the wrong place, and is taken out when the sensor positions are
// calibrated on the robot (robot-copy/README.md), so the default is what is left after that: 0.15 in.
// Measured on route 17 on 2026-11-26 with 0.4 in, as if not calibrated: only 5 of the 10 runs kept all 88,
// against 9 with no wall checks at all. sim.tests.sensorBias = 0.4 runs them that way again.
const SENSOR = { bias: 0.15, scale: 0.03 };
const sensorError = (i) => (i ? { range: SENSOR.scale * (i % 2 ? 1 : -1), rangeBias: SENSOR.bias * (i % 2 ? 1 : -1) } : { range: 0, rangeBias: 0 });

// The 10 that are run by default: the error-free check and the hardest case of each kind of error.
//   5 set down 1 in to one side          8 set down turned 4 degrees
//   11 / 12 tracking wheel 2 % long / short        15 / 16 inertial sensor 1 % long / short
//   17 / 18 every load 0.3 s / 0.6 s late          21 several small errors at once
export const QUICK = [0, 5, 8, 11, 12, 15, 16, 17, 18, 21];

export function attachTests(sim) {
  const state = { running: false, done: false, k: -1, of: 0, err: null };
  const results = [];
  let order = [], at = -1, base = null, cur = null;
  const clock = () => 60 - sim.run.t;

  function begin() {
    at++;
    if (at >= order.length) { state.running = false; state.done = true; Object.assign(sim.noise, { on: false, ...ZERO }); return false; }
    state.k = order[at];
    const tr = TRIALS[state.k];
    Object.assign(sim.noise, { on: true, dx: tr.dx, dy: tr.dy, dh: tr.dh, scale: tr.scale, gyro: tr.gyro, loadDelay: tr.loadDelay, slip: tr.slip, ...sensorError(state.k) });
    sim.startRoute();
    cur = { step: -1, since: 0, took: [], pts: 0, when: [], pops: sim.physics.pops };
    return true;
  }
  function watch() {                       // called after every simulated frame of a run
    if (sim.auto.i !== cur.step) { if (cur.step >= 0) cur.took[cur.step] = clock() - cur.since; cur.step = sim.auto.i; cur.since = clock(); }
  }
  function finish() {
    if (cur.step >= 0 && cur.took[cur.step] === undefined) cur.took[cur.step] = clock() - cur.since;
    const sc = sim.score(), tr = TRIALS[state.k];
    if (state.k === 0) base = cur.took.slice();
    // the steps that took the longest compared with the error-free run
    const slow = base ? cur.took.map((t, i) => ({ i, more: (t ?? 0) - (base[i] ?? 0) })).filter((s) => s.more > 0.4).sort((a, b) => b.more - a.more).slice(0, 3)
      .map((s) => `step ${s.i + 1} (${sim.route.steps[s.i]?.text}) +${s.more.toFixed(1)} s`) : [];
    const goal = (id) => { const g = sc.goals.find((x) => x.id === id); return g ? `${g.pins}${g.pins && !g.owned ? ' not counted' : ''}` : '0'; };
    const finite = sim.auto.drops.filter(Number.isFinite);
    results.push({
      k: state.k, name: tr.name, points: sc.total, seconds: +clock().toFixed(1), ranOut: sim.run.over && !sim.auto.result,
      first: goal('red-A'), second: goal('red-B'), toggles: sc.toggles['red-left'].colour + '/' + sc.toggles['red-bottom'].colour,
      midfield: !!sc.lines.find((l) => /Midfield/.test(l.label))?.count,
      notes: sim.auto.log.slice(0, 5), noteCount: sim.auto.log.length, worstDrop: finite.length ? +Math.max(...finite).toFixed(2) : null,
      worstTurn: sim.auto.turns.length ? +Math.max(...sim.auto.turns).toFixed(2) : null,   // degrees off as each turn ended
      scored: cur.when.join(' '), slow, pops: sim.physics.pops - cur.pops,
    });
  }

  const ch = new MessageChannel();
  ch.port1.onmessage = () => {
    if (!state.running) return;
    const t0 = performance.now();
    try {
      while (performance.now() - t0 < 150 && sim.auto.active) { sim.advance(1 / 60); watch(); }
      if (sim.auto.active) { const pts = sim.score().total; if (pts !== cur.pts) { cur.pts = pts; cur.when.push(`${pts}@${clock().toFixed(1)}`); } }
      else { finish(); if (!begin()) return; }
    } catch (e) { state.err = String(e).slice(0, 160); state.running = false; return; }
    ch.port2.postMessage(0);
  };

  sim.tests = {
    trials: TRIALS, state, results, baseTimes: () => base,
    quick: QUICK,
    get sensorBias() { return SENSOR.bias; }, set sensorBias(v) { SENSOR.bias = v; },
    run({ only = null, all = false } = {}) {
      if (state.running) return 'already running';
      const rest = (only ?? (all ? TRIALS.map((_, i) => i) : QUICK)).filter((i) => i > 0 && i < TRIALS.length);
      order = [0, ...rest]; at = -1; results.length = 0; base = null;
      Object.assign(state, { running: true, done: false, k: -1, of: order.length, err: null });
      begin(); ch.port2.postMessage(0);
      return `${order.length} runs started`;
    },
    stop() { state.running = false; sim.stopRoute(); Object.assign(sim.noise, { on: false, ...ZERO }); },
    // Collision check: drives the robot at full speed through loose Pins and Cups, into walls, Goals and a Toggle,
    // spins among what it has knocked over, and watches every object on every frame for things real plastic
    // cannot do. Finished when `sim.tests.collision.done`; the Skills route is read back in afterwards.
    //   fast      frames on which some object moved faster than 120 in/s (twice the robot's top speed)
    //   floor     frames on which some object was more than 0.3 in below the tiles
    //   nan       frames on which some object had no valid position
    //   out       objects that ended outside the walls or under the field
    //   pops      times the robot itself had to be stopped from being thrown (physics.js POP)
    collision: null,
    collisions() {
      if (state.running || sim.tests.collision?.running) return 'busy';
      const mk = (text) => { const w = text.split(/\s+/); return { command: w[0], args: w.slice(1), text, line: 0 }; };
      const plan = ['start -59.75 0.0 180.0', 'intake in', 'rollers in', 'drive -6 for 2000', 'turn -33 for 2000', 'goto -23.5 -23.5 for 4000', 'goto 0.0 -23.5 for 4000',
        'goto 20.0 -23.5 for 4000', 'turn -90 for 2000', 'goto 20.0 -62.0 for 4000', 'drive -10 for 2000', 'turn 180 for 2000', 'goto -23.5 -60.0 for 5000', 'turn -90 for 2000',
        'drive 12 for 2000', 'drive -8 for 2000', 'intake stop', 'turn 90 for 3000', 'turn -90 for 3000', 'goto -47.1 -40.0 back for 5000', 'claw 0', 'goto -40.0 0.0 back for 5000',
        'turn 180 for 3000', 'drive 30 for 3000'];
      const A = sim.tests.collision = { running: true, done: false, frames: 0, maxSpeed: 0, worst: '', fast: 0, floor: 0, nan: 0, out: [], robotMax: 0, pops: sim.physics.pops, tippedOver: false };
      sim.route.steps.length = 0; for (const p of plan) sim.route.steps.push(mk(p));
      sim.startRoute();
      const slice = () => {
        const t0 = performance.now();
        while (performance.now() - t0 < 150 && sim.auto.active) {
          sim.advance(1 / 60); A.frames++;
          for (const o of sim.objects) {
            if (!o.body || o.carried) continue;
            const v = o.body.linvel(), p = o.body.translation(), speed = Math.hypot(v.x, v.y, v.z) / 0.0254;
            if (!Number.isFinite(speed) || !Number.isFinite(p.x)) { A.nan++; continue; }
            if (speed > A.maxSpeed) { A.maxSpeed = +speed.toFixed(1); A.worst = `${o.kind}, ${clock().toFixed(1)} s, ${sim.route.steps[sim.auto.i]?.text}`; }
            if (speed > 120) A.fast++;
            if (p.y / 0.0254 < -0.3) A.floor++;
          }
          const rv = sim.physics.robot.linvel(); A.robotMax = Math.max(A.robotMax, +(Math.hypot(rv.x, rv.z) / 0.0254).toFixed(1));
        }
        if (sim.auto.active) return setTimeout(slice, 0);
        for (const o of sim.objects) { const p = o.mesh.position; if (Math.abs(p.x) > 71.3 || Math.abs(p.z) > 71.3 || p.y < -0.5) A.out.push(`${o.kind} at ${p.x.toFixed(0)}, ${p.z.toFixed(0)}, height ${p.y.toFixed(1)}`); }
        Object.assign(A, { running: false, done: true, seconds: +clock().toFixed(1), pops: sim.physics.pops - A.pops, tippedOver: sim.physics.tip().over, notes: sim.auto.log.slice() });
        sim.readRoute();
      };
      slice();
      return 'collision check started';
    },
    table: () => results.map((r) => `${r.k} ${r.name} | ${r.points} | ${r.ranOut ? 'out of time' : r.seconds + ' s'} | A ${r.first} | B ${r.second} | ${r.toggles} | mid ${r.midfield ? 'y' : 'n'} | notes ${r.noteCount} | worst ${r.worstDrop} | turn ${r.worstTurn} | pops ${r.pops}` + (r.slow.length ? ' | slow: ' + r.slow.join('; ') : '')),
  };
}
