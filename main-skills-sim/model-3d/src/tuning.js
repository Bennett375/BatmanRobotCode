// Tuning results from the real robot (robot code: include/robot/tuning.hpp). In tuning mode the robot runs short
// tests chosen on its controller and prints one `@tune` line per test; this page lists them, takes what the field
// tiles really show, works out how far off the robot is and suggests better numbers. Every change is saved to
// recordings/DATE-tuning.json in the desktop app.
//
//   @tune setup lin=KP,KI,KD ang=KP,KI,KD radius=R track=W
//   @tune start ID            @tune stop ID
//   @tune drive|turn|square|push|spin|still ID key=value ...
//
// Distances are inches, angles degrees (counter-clockwise positive), times milliseconds.

const KINDS = ['drive', 'turn', 'square', 'push', 'spin', 'still'];
const TOL = { drive: 0.5, turn: 1.0 };            // inside these a move counts as on target
const r2 = (v) => Math.round(v * 100) / 100;
const f = (v, n = 2) => (Number.isFinite(v) ? v.toFixed(n) : '–');
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export function initTuning(d) {
  const $ = (id) => document.getElementById(id);
  const state = { setup: null, running: null, results: [], file: null, startedAt: new Date() };

  function parse(text) {
    const w = text.trim().split(/\s+/);
    if (w[0] !== '@tune' || w.length < 2) return null;
    const out = { kind: w[1], id: w[2] ?? '' };
    for (const pair of w.slice(2)) {
      const i = pair.indexOf('=');
      if (i < 1) continue;
      const key = pair.slice(0, i), value = pair.slice(i + 1);
      out[key] = value.includes(',') ? value.split(',').map(Number) : Number(value);
    }
    return out;
  }

  function line(text) {
    const m = parse(text);
    if (!m) return false;
    if (m.kind === 'setup') {
      const was = JSON.stringify(state.setup);
      state.setup = { lin: m.lin, ang: m.ang, radius: m.radius, track: m.track, imu: Number.isFinite(m.imu) ? m.imu : 1 };
      if (was !== JSON.stringify(state.setup)) drawAll();
    } else if (m.kind === 'start') { state.running = m.id; drawAll(); }
    else if (m.kind === 'stop') { state.running = null; drawAll(); }
    else if (KINDS.includes(m.kind)) {
      state.running = null;
      m.at = new Date().toISOString();
      m.setup = state.setup;
      m.real = null;
      state.results.push(m);
      drawAll(); save();
      d.say(`Tuning test <b>${esc(m.id)}</b> done.`, 3);
    }
    return true;
  }

  // ---------- what each result means ----------
  const sign = (v) => (v < 0 ? -1 : 1);
  function judge(m) {
    const notes = [];
    if (m.kind === 'drive') {
      const over = (m.peak - m.target) * sign(m.target), miss = m.final - m.target;
      notes.push(over > TOL.drive ? `went ${f(over)} in past the target` : Math.abs(miss) > TOL.drive ? `stopped ${f(Math.abs(miss))} in ${miss * sign(m.target) < 0 ? 'short' : 'long'}` : 'on target');
      if (Math.abs(m.side) > 1) notes.push(`${f(Math.abs(m.side))} in sideways`);
      if (Math.abs(m.turn) > 2) notes.push(`turned ${f(m.turn, 1)}°`);
      if (m.real != null) notes.push(`odometry ${f(Math.abs(m.final) - Math.abs(m.real))} in off the tiles`);
    } else if (m.kind === 'turn') {
      const over = (m.peak - m.target) * sign(m.target), miss = m.final - m.target;
      notes.push(over > TOL.turn ? `turned ${f(over, 1)}° too far` : Math.abs(miss) > TOL.turn ? `stopped ${f(Math.abs(miss), 1)}° ${miss * sign(m.target) < 0 ? 'short' : 'past'}` : 'on target');
      if (m.drift > 1) notes.push(`centre moved ${f(m.drift)} in`);
      if (m.real != null) notes.push(`inertial sensor ${f(Math.abs(m.final) - Math.abs(m.real), 1)}° off the tiles`);
    } else if (m.kind === 'square') {
      notes.push(`ends ${f(m.err)} in and ${f(m.turn, 1)}° from the start (odometry)`);
      if (m.real != null) notes.push(`really ${f(m.real)} in from the start`);
    } else if (m.kind === 'push') {
      const real = Math.abs(m.real ?? m.target);
      notes.push(`wheel ${f(m.wheel)} in, odometry ${f(m.odom)} in for ${f(real)} real`);
    } else if (m.kind === 'spin') {
      const real = Math.abs(m.real ?? m.turns) * 360;
      notes.push(`inertial sensor ${f(m.imu, 1)}° for ${f(real, 0)}° real (${f((Math.abs(m.imu) / real - 1) * 100)}%)`);
    } else if (m.kind === 'still') {
      notes.push(`turned ${f(m.heading)}° and moved ${f(m.move, 3)} in while still`);
    }
    return notes.join('; ');
  }

  // Suggestions from the latest results: one number to change at a time.
  function suggest() {
    const s = state.setup, out = [];
    const last = (kind, n = 3) => state.results.filter((m) => m.kind === kind).slice(-n);
    const pid = (name, gains, tol, results, unit) => {
      if (!results.length || !gains) return;
      const over = Math.max(...results.map((m) => (m.peak - m.target) * sign(m.target)));
      const short = Math.max(...results.map((m) => -(m.final - m.target) * sign(m.target)));
      const [kP, , kD] = gains, k = name === 'Driving' ? 'linear' : 'angular';
      if (over > 2 * tol) out.push(`<b>${name}</b> goes ${f(over, 1)}${unit} past the target: raise <code>${k}_kD</code> from ${kD} to ${r2(kD * 1.5)}.`);
      else if (over > tol) out.push(`<b>${name}</b> goes ${f(over, 1)}${unit} past the target: raise <code>${k}_kD</code> from ${kD} to ${r2(kD * 1.25)}.`);
      else if (short > tol) out.push(`<b>${name}</b> stops ${f(short, 1)}${unit} short: raise <code>${k}_kP</code> from ${kP} to ${r2(kP * 1.2)}.`);
      else out.push(`<b>${name}</b> is on target in the last ${results.length} test${results.length > 1 ? 's' : ''}: keep <code>${k}_kP</code> ${kP} and <code>${k}_kD</code> ${kD}.`);
    };
    pid('Driving', s?.lin, TOL.drive, last('drive'), ' in');
    pid('Turning', s?.ang, TOL.turn, last('turn'), '°');

    // Tracking wheel: the real distance against what the wheel counted.
    const ratios = [];
    for (const m of state.results) {
      if (m.kind === 'push' && Math.abs(m.wheel) > 6) ratios.push(Math.abs(m.real ?? m.target) / Math.abs(m.wheel));
      if (m.kind === 'drive' && m.real != null && Math.abs(m.final) > 6) ratios.push(Math.abs(m.real) / Math.abs(m.final));
    }
    const radius = s?.radius;
    if (ratios.length && radius) {
      const ratio = ratios.reduce((a, b) => a + b, 0) / ratios.length, off = (ratio - 1) * 100;
      out.push(Math.abs(off) < 0.5
        ? `<b>Distance</b> is right within ${f(Math.abs(off), 1)}% (${ratios.length} test${ratios.length > 1 ? 's' : ''}): keep <code>tracking_wheel_radius</code> ${radius}.`
        : `<b>Distance</b> reads ${f(Math.abs(off), 1)}% ${off > 0 ? 'short' : 'long'} (${ratios.length} test${ratios.length > 1 ? 's' : ''}): change <code>tracking_wheel_radius</code> from ${radius} to ${(radius * ratio).toFixed(4)}.`);
    }

    // Inertial sensor scale.
    // Only spins made with the imu_scale the robot has now: an older scale is already in their readings.
    const scale = s?.imu ?? 1;
    const spins = last('spin', 5).filter((m) => Math.abs(m.imu) > 300 && (m.setup?.imu ?? 1) === scale);
    if (spins.length) {
      // The robot's reading already has its imu_scale in it, so the new scale is the old one times real / read.
      const ratio = spins.reduce((a, m) => a + (Math.abs(m.real ?? m.turns) * 360) / Math.abs(m.imu), 0) / spins.length;
      const off = (1 / ratio - 1) * 100;
      out.push(Math.abs(off) < 0.3
        ? `<b>Inertial sensor</b> is right within ${f(Math.abs(off), 2)}%.`
        : `<b>Inertial sensor</b> reads ${f(Math.abs(off), 2)}% ${off > 0 ? 'too much' : 'too little'} turn, about ${f(Math.abs(off) * 3.6, 1)}° every full turn. Change <code>imu_scale</code> from ${scale} to ${(scale * ratio).toFixed(5)}.`);
    }
    const still = last('still', 1)[0];
    if (still && (Math.abs(still.heading) > 0.2 || still.move > 0.1))
      out.push(`<b>Sitting still</b> it ${Math.abs(still.heading) > 0.2 ? `turned ${f(still.heading)}°` : ''}${Math.abs(still.heading) > 0.2 && still.move > 0.1 ? ' and ' : ''}${still.move > 0.1 ? `crept ${f(still.move)} in` : ''}: let the inertial sensor finish calibrating with the robot untouched, and check the tracking wheel does not slip.`);
    return out;
  }

  // ---------- the page ----------
  const REAL = { drive: 'real in', turn: 'real °', square: 'real miss in', push: 'real in', spin: 'real turns' };
  function robotSays(m) {
    switch (m.kind) {
      case 'drive': return `${f(m.final)} of ${f(m.target, 0)} in, peak ${f(m.peak)}, ${m.ms} ms`;
      case 'turn': return `${f(m.final, 1)} of ${f(m.target, 0)}°, peak ${f(m.peak, 1)}, ${m.ms} ms`;
      case 'square': return `off by ${f(m.err)} in, ${f(m.turn, 1)}°, ${(m.ms / 1000).toFixed(1)} s`;
      case 'push': return `wheel ${f(m.wheel)} in`;
      case 'spin': return `${f(m.imu, 1)}° for ${m.turns} turns`;
      case 'still': return `${f(m.heading)}°, ${f(m.move, 3)} in`;
      default: return '';
    }
  }
  function drawAll() {
    const s = state.setup;
    $('tu-setup').innerHTML = s
      ? `Robot code now: driving kP ${s.lin?.[0]} kI ${s.lin?.[1]} kD ${s.lin?.[2]} · turning kP ${s.ang?.[0]} kI ${s.ang?.[1]} kD ${s.ang?.[2]} · tracking wheel radius ${s.radius} in · imu_scale ${s.imu}`
      : 'No tuning build seen yet.';
    $('tu-running').textContent = state.running ? `Running ${state.running}...` : '';
    const rows = state.results.map((m, i) => `<tr><td>${esc(m.id)}</td><td>${robotSays(m)}</td>
      <td>${REAL[m.kind] ? `<input data-i="${i}" type="number" step="any" placeholder="${REAL[m.kind]}" value="${m.real ?? ''}">` : ''}</td>
      <td class="tu-judge">${judge(m)}</td></tr>`).reverse().join('');
    $('tu-results').innerHTML = rows ? `<tr><th>Test</th><th>Robot says</th><th>Tiles say</th><th></th></tr>${rows}` : '';
    $('tu-clear').disabled = !state.results.length;
    drawSuggestions();
  }
  function drawSuggestions() {
    const list = suggest();
    $('tu-suggest').innerHTML = list.length ? list.map((t) => `<li>${t}</li>`).join('') : '<li>Run a test to see suggestions.</li>';
    $('tu-file').textContent = state.file ? `Saved: ${state.file}` : '';
    state.results.forEach((m, i) => { const cell = document.querySelector(`#tu-results input[data-i="${i}"]`); if (cell) cell.closest('tr').querySelector('.tu-judge').innerHTML = judge(m); });
  }

  // ---------- saving ----------
  let saveTimer = 0;
  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
      if (!window.chrome?.webview || !state.results.length) return;
      const two = (v) => String(v).padStart(2, '0'), s = state.startedAt;
      const name = `${s.getFullYear()}-${two(s.getMonth() + 1)}-${two(s.getDate())}-${two(s.getHours())}${two(s.getMinutes())}${two(s.getSeconds())}-tuning`;
      const file = {
        format: 'main-skills-sim.tuning', version: 1, saved: new Date().toISOString(), started: s.toISOString(),
        units: 'inches, degrees (counter-clockwise positive) and milliseconds; x0 y0 h0 / x1 y1 h1 are the robot\'s odometry pose at the start and end in the robot code\'s field frame',
        real: 'what the field tiles showed, typed in on the Real robot page (null when not measured)',
        results: state.results, suggestions: suggest().map((t) => t.replace(/<[^>]+>/g, '')),
      };
      try {
        const res = await fetch(`/api/recordings/save?name=${name}`, { method: 'POST', body: JSON.stringify(file, null, 1) });
        const out = await res.json();
        if (!out.ok) throw new Error(out.error || res.status);
        state.file = out.file; drawSuggestions();
      } catch (err) { d.say('The tuning results could not be saved: ' + (err.message || err), 8); }
    }, 400);
  }

  $('tu-results').addEventListener('input', (e) => {
    const i = Number(e.target.dataset?.i);
    if (!Number.isInteger(i) || !state.results[i]) return;
    const v = parseFloat(e.target.value);
    state.results[i].real = Number.isFinite(v) ? v : null;
    drawSuggestions(); save();
  });
  $('tu-clear').addEventListener('click', () => { state.results = []; state.file = null; state.startedAt = new Date(); drawAll(); });
  drawAll();

  return { line, state, suggest };
}
