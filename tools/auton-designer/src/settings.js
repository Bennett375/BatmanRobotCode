// Settings page: picture quality, lighting, what stands around the field, and sound.
// Nothing here changes the robot, the field or the physics - only how they are shown and heard.
// Every choice is kept in the browser (localStorage) so it is still there after a reload.
import * as THREE from 'three';

const QUALITY = { standard: 1, sharp: 1.5, ultra: 2 };          // how many screen pixels are drawn per pixel shown
const LIGHTING = {
  // key = the main light that casts the shadows; fill = from the other side; sky/ground = soft light from above and below
  gym: { name: 'Gym', key: [0xfff4e2, 1.9, [-90, 190, 120]], fill: [0xcfe0ff, 0.7], sky: 0xdfe8f5, ground: 0x3a3f47, hemi: 0.4, exposure: 0.95 },
  daylight: { name: 'Daylight', key: [0xffffff, 2.3, [70, 230, 90]], fill: [0xbcd4ff, 0.9], sky: 0xcfe4ff, ground: 0x6b6f66, hemi: 0.75, exposure: 1.0 },
  evening: { name: 'Evening', key: [0xffb070, 1.8, [-210, 80, 60]], fill: [0x6f86c9, 0.55], sky: 0x8ea0d8, ground: 0x2a2a30, hemi: 0.35, exposure: 1.05 },
  arena: { name: 'Arena lights', key: [0xffffff, 2.7, [20, 270, 30]], fill: [0xa9c4ff, 0.4], sky: 0x9fb4d8, ground: 0x101216, hemi: 0.22, exposure: 1.05 },
};
const BACKGROUNDS = {
  studio: { name: 'Dark studio', colour: 0x12161c, fog: [420, 1100], apron: 0x2a2e35 },
  stadium: { name: 'Stadium', colour: 0x070a10, fog: [900, 2600], apron: null },
  tiles: { name: 'Tiles', colour: 0x23272e, fog: [520, 1400], apron: null },
  gym: { name: 'Gym hall', colour: 0x1d1a16, fog: null, apron: null },
  sky: { name: 'Open sky', colour: 0xbfdcff, fog: [900, 2600], apron: null },
};

function canvasTex(w, h, draw, repeat) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (repeat) t.repeat.set(repeat[0], repeat[1]);
  return t;
}
const flatPlane = (size, mat, y) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), mat); m.rotation.x = -Math.PI / 2; m.position.y = y; m.receiveShadow = true; return m; };

// ---- what stands around the field. Each is built the first time it is chosen. ----
const builders = {
  // foam tiles carrying on past the field walls, like a practice room floored wall to wall
  tiles() {
    const g = new THREE.Group();
    const tex = canvasTex(256, 256, (c, w, h) => {
      c.fillStyle = '#6f757c'; c.fillRect(0, 0, w, h);
      for (let i = 0; i < 2600; i++) { c.fillStyle = `rgba(${Math.random() < 0.5 ? 255 : 0},${Math.random() < 0.5 ? 255 : 0},${Math.random() < 0.5 ? 255 : 0},0.035)`; c.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
      c.strokeStyle = 'rgba(20,22,26,0.85)'; c.lineWidth = 3; c.strokeRect(0, 0, w, h);
    }, [60, 60]);                                                   // 1440 in / 60 = one tile every 24 in
    g.add(flatPlane(1440, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 }), -0.32));
    return g;
  },
  // seating on all four sides with floodlights at the corners
  stadium() {
    const g = new THREE.Group();
    g.add(flatPlane(2400, new THREE.MeshStandardMaterial({ color: 0x2b3038, roughness: 0.9 }), -0.34));
    const crowd = canvasTex(1024, 512, (c, w, h) => {
      c.fillStyle = '#141a26'; c.fillRect(0, 0, w, h);
      const shirts = ['#d3202c', '#1e86cf', '#f5c518', '#f2f4f7', '#2f9e5b', '#8a5cd1', '#e8823a', '#30343b', '#c9ccd2'];
      const rows = 16, cols = 64, cw = w / cols, rh = h / rows;
      for (let r = 0; r < rows; r++) {
        c.fillStyle = r % 2 ? '#1a2233' : '#1f2940'; c.fillRect(0, r * rh + rh * 0.72, w, rh * 0.28);        // the seat row itself
        for (let k = 0; k < cols; k++) {
          if (Math.random() < 0.18) continue;                                                                 // an empty seat
          const x = k * cw + cw / 2 + (Math.random() - 0.5) * 2, y = r * rh;
          c.fillStyle = shirts[Math.floor(Math.random() * shirts.length)]; c.fillRect(x - cw * 0.3, y + rh * 0.38, cw * 0.6, rh * 0.42);
          c.fillStyle = ['#e8c39e', '#c58c5c', '#8d5a3b', '#f1d3b5'][Math.floor(Math.random() * 4)];
          c.beginPath(); c.arc(x, y + rh * 0.26, cw * 0.2, 0, Math.PI * 2); c.fill();
        }
      }
    }, [3, 3]);                                                    // people about 6 in wide and 7 in tall on the stand
    const standMat = new THREE.MeshStandardMaterial({ map: crowd, roughness: 0.9 });
    const concrete = new THREE.MeshStandardMaterial({ color: 0x3a3f48, roughness: 0.95 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x15181d, roughness: 0.9 });
    const near = 250, depth = 300, rise = 190, len = 1100, slope = Math.hypot(depth, rise), tilt = Math.atan2(rise, depth);
    for (let i = 0; i < 4; i++) {
      const side = new THREE.Group(); side.rotation.y = i * Math.PI / 2;
      const seats = new THREE.Mesh(new THREE.PlaneGeometry(len, slope), standMat);
      seats.rotation.x = -(Math.PI / 2 - tilt); seats.position.set(0, 14 + rise / 2, -(near + depth / 2)); side.add(seats);
      const wall = new THREE.Mesh(new THREE.BoxGeometry(len, 14, 4), concrete); wall.position.set(0, 7, -near); side.add(wall);          // the barrier in front of row one
      const back = new THREE.Mesh(new THREE.BoxGeometry(len + 2 * depth, 70, 10), dark); back.position.set(0, 14 + rise + 35, -(near + depth)); side.add(back);
      g.add(side);
    }
    const lampMat = new THREE.MeshBasicMaterial({ color: 0xfdfbf0 });
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const d = near + depth - 30;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(4, 6, 420, 10), dark); pole.position.set(sx * d, 210, sz * d); g.add(pole);
      const head = new THREE.Mesh(new THREE.BoxGeometry(90, 46, 8), dark); head.position.set(sx * d, 420, sz * d); head.lookAt(0, 60, 0); g.add(head);
      for (let r = 0; r < 3; r++) for (let k = 0; k < 6; k++) {
        const lamp = new THREE.Mesh(new THREE.CircleGeometry(5, 14), lampMat);
        lamp.position.set((k - 2.5) * 14, (r - 1) * 14, 4.2); head.add(lamp);
      }
    }
    return g;
  },
  // a school gym: wood floor, painted walls with a dark band, light panels overhead
  gym() {
    const g = new THREE.Group();
    const wood = canvasTex(512, 512, (c, w, h) => {
      const planks = 8, pw = w / planks;
      for (let k = 0; k < planks; k++) {
        const base = 168 + Math.random() * 26;
        c.fillStyle = `rgb(${base + 26},${base - 22},${base - 82})`; c.fillRect(k * pw, 0, pw, h);
        for (let i = 0; i < 46; i++) { c.fillStyle = `rgba(90,52,20,${Math.random() * 0.1})`; c.fillRect(k * pw + Math.random() * pw, 0, 1 + Math.random() * 2, h); }
        const cut = Math.random() * h; c.fillStyle = 'rgba(60,34,12,0.55)'; c.fillRect(k * pw, cut, pw, 2);
        c.fillStyle = 'rgba(60,34,12,0.5)'; c.fillRect(k * pw, 0, 1.5, h);
      }
    }, [14, 14]);
    g.add(flatPlane(1400, new THREE.MeshStandardMaterial({ map: wood, roughness: 0.42, metalness: 0.0 }), -0.33));
    const wallTex = canvasTex(64, 256, (c, w, h) => {
      c.fillStyle = '#e9e2d0'; c.fillRect(0, 0, w, h);
      c.fillStyle = '#1f4f8f'; c.fillRect(0, h * 0.66, w, h * 0.34);                 // painted band along the bottom
      c.fillStyle = '#f5c518'; c.fillRect(0, h * 0.64, w, h * 0.025);
    });
    const wallMat = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.9, side: THREE.BackSide });
    const room = new THREE.Mesh(new THREE.BoxGeometry(1400, 300, 1400), [wallMat, wallMat, new THREE.MeshStandardMaterial({ color: 0x22201d, roughness: 1, side: THREE.BackSide }), new THREE.MeshBasicMaterial({ visible: false }), wallMat, wallMat]);
    room.position.y = 150 - 0.33; g.add(room);
    const panel = new THREE.MeshBasicMaterial({ color: 0xfff6dd });
    for (let ix = -2; ix <= 2; ix++) for (let iz = -2; iz <= 2; iz++) {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(70, 26), panel); p.rotation.x = Math.PI / 2; p.position.set(ix * 240, 298, iz * 240); g.add(p);
    }
    return g;
  },
  // outdoors: grass to the horizon under a clear sky
  sky() {
    const g = new THREE.Group();
    const grass = canvasTex(256, 256, (c, w, h) => {
      c.fillStyle = '#4c8a3d'; c.fillRect(0, 0, w, h);
      for (let i = 0; i < 5200; i++) { c.fillStyle = `rgba(${30 + Math.random() * 60},${110 + Math.random() * 80},${30 + Math.random() * 40},0.5)`; c.fillRect(Math.random() * w, Math.random() * h, 1.5, 3 + Math.random() * 3); }
    }, [90, 90]);
    g.add(flatPlane(5000, new THREE.MeshStandardMaterial({ map: grass, roughness: 1 }), -0.35));
    const dome = new THREE.Mesh(new THREE.SphereGeometry(2600, 32, 16), new THREE.MeshBasicMaterial({ side: THREE.BackSide, fog: false, map: canvasTex(8, 256, (c, w, h) => {
      const grad = c.createLinearGradient(0, 0, 0, h); grad.addColorStop(0, '#3f8fe6'); grad.addColorStop(0.42, '#9ccbff'); grad.addColorStop(0.5, '#e6f2ff'); grad.addColorStop(1, '#e6f2ff');
      c.fillStyle = grad; c.fillRect(0, 0, w, h);
    }) }));
    g.add(dome);
    return g;
  },
};

export function initSettings({ scene, renderer, lights, field, store, say, applyPixelRatio }) {
  const $ = (id) => document.getElementById(id);
  const read = (k, fallback) => { const v = store.get('set:' + k); return v === null || v === undefined ? fallback : v; };
  const state = {
    quality: read('quality', 'sharp'), light: read('light', 'gym'), bright: Number(read('bright', 100)), bg: read('bg', 'studio'),
    robotSound: read('robotSound', '1') === '1', scoreSound: read('scoreSound', '1') === '1', volume: Number(read('volume', 50)),
  };
  if (!QUALITY[state.quality]) state.quality = 'sharp';
  if (!LIGHTING[state.light]) state.light = 'gym';
  if (!BACKGROUNDS[state.bg]) state.bg = 'studio';
  const keep = (k, v) => store.set('set:' + k, String(v));
  const mark = (attr, value) => document.querySelectorAll(`[data-${attr}]`).forEach((b) => b.classList.toggle('on', b.dataset[attr] === value));

  // ---- picture ----
  // Small parts far from the camera are thinner than one screen pixel, which is what looked "pixelly" zoomed
  // out. Drawing more pixels than the screen shows and averaging them down smooths that; so does letting the
  // hole pattern in the VEX metal fade at its edges instead of being cut hard, and sharper texture filtering.
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  scene.traverse((o) => {
    for (const m of [].concat(o.material || [])) {
      for (const key of ['map', 'alphaMap', 'roughnessMap', 'normalMap']) if (m[key]) { m[key].anisotropy = maxAniso; m[key].needsUpdate = true; }
      if (m.alphaTest > 0 && !m.alphaToCoverage) { m.alphaToCoverage = true; m.needsUpdate = true; }
    }
  });
  function setQuality(q, quiet) {
    state.quality = q; keep('quality', q); mark('quality', q);
    applyPixelRatio(Math.min(window.devicePixelRatio * QUALITY[q], 3));
    if (!quiet) say(`Picture: <b>${q}</b>, ${QUALITY[q]} drawn pixel${QUALITY[q] === 1 ? '' : 's'} per screen pixel each way.`, 3);
  }

  // ---- lighting ----
  function setLight(id) {
    state.light = id; keep('light', id); mark('light', id);
    const L = LIGHTING[id];
    lights.key.color.setHex(L.key[0]); lights.key.intensity = L.key[1]; lights.key.position.set(...L.key[2]);
    lights.fill.color.setHex(L.fill[0]); lights.fill.intensity = L.fill[1];
    lights.hemi.color.setHex(L.sky); lights.hemi.groundColor.setHex(L.ground); lights.hemi.intensity = L.hemi;
    renderer.toneMappingExposure = L.exposure * state.bright / 100;
  }
  function setBright(v) { state.bright = v; keep('bright', v); $('set-bright').value = v; $('set-bright-o').textContent = v + '%'; renderer.toneMappingExposure = LIGHTING[state.light].exposure * v / 100; }

  // ---- background ----
  const apron = field.group.getObjectByName('apron');
  const built = {};
  function setBackground(id) {
    state.bg = id; keep('bg', id); mark('bg', id);
    const B = BACKGROUNDS[id];
    scene.background = new THREE.Color(B.colour);
    scene.fog = B.fog ? new THREE.Fog(B.colour, B.fog[0], B.fog[1]) : null;
    if (apron) { apron.visible = B.apron !== null; if (B.apron !== null) apron.material.color.setHex(B.apron); }
    for (const [k, g] of Object.entries(built)) g.visible = k === id;
    if (builders[id] && !built[id]) {
      const g = built[id] = builders[id]();
      g.traverse((o) => { for (const m of [].concat(o.material || [])) if (m.map) m.map.anisotropy = maxAniso; });
      scene.add(g);
    }
  }

  // ---- sound: synthesized motor, gearbox and chime layers; no sound files ----
  let ctx = null, master = null, noiseSource = null;
  const voice = (type, freq, filterType, cutoff) => {
    const osc = ctx.createOscillator(), filter = ctx.createBiquadFilter(), gain = ctx.createGain();
    osc.type = type; osc.frequency.value = freq; filter.type = filterType; filter.frequency.value = cutoff; gain.gain.value = 0;
    osc.connect(filter); filter.connect(gain); gain.connect(master); osc.start();
    return { osc, filter, gain, baseFrequency: freq };
  };
  const motor = (frequency, noiseFrequency) => {
    const tone = voice('sawtooth', frequency, 'lowpass', frequency * 10);
    const overtone = voice('triangle', frequency * 2.01, 'lowpass', frequency * 14);
    const noiseFilter = ctx.createBiquadFilter();
    const noiseGain = ctx.createGain();
    noiseFilter.type = 'bandpass';
    noiseFilter.frequency.value = noiseFrequency;
    noiseFilter.Q.value = 0.75;
    noiseGain.gain.value = 0;
    noiseSource.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    noiseGain.connect(master);
    return { tone, overtone, noiseFilter, noiseGain, noiseFrequency };
  };
  function runMotor(channel, effort, now) {
    const load = Math.max(0, Math.min(1, Math.abs(effort)));
    const pitch = 0.8 + load * 1.75;
    channel.tone.osc.frequency.setTargetAtTime(channel.tone.baseFrequency * pitch, now, 0.045);
    channel.overtone.osc.frequency.setTargetAtTime(channel.overtone.baseFrequency * pitch, now, 0.045);
    channel.tone.filter.frequency.setTargetAtTime(320 + load * 1250, now, 0.06);
    channel.overtone.filter.frequency.setTargetAtTime(650 + load * 2100, now, 0.06);
    channel.noiseFilter.frequency.setTargetAtTime(channel.noiseFrequency * (0.75 + load * 1.15), now, 0.055);
    channel.tone.gain.gain.setTargetAtTime(load * 0.065, now, 0.035);
    channel.overtone.gain.gain.setTargetAtTime(load * 0.018, now, 0.045);
    channel.noiseGain.gain.setTargetAtTime(load * 0.045, now, 0.04);
  };
  // Browsers only allow sound after a click or a key press, so it is started on the first one.
  function wake() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    ctx = new AC(); master = ctx.createGain(); master.gain.value = state.volume / 100 * 0.6; master.connect(ctx.destination);
    const noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const noise = noiseBuffer.getChannelData(0);
    for (let i = 0; i < noise.length; i++) noise[i] = Math.random() * 2 - 1;
    noiseSource = ctx.createBufferSource();
    noiseSource.buffer = noiseBuffer;
    noiseSource.loop = true;
    noiseSource.start();
    channels.drive = motor(48, 430);
    channels.intake = motor(92, 690);
    channels.rollers = motor(118, 880);
    channels.lift = motor(68, 560);
  }
  window.addEventListener('pointerdown', wake); window.addEventListener('keydown', wake);
  const channels = {};
  function chime(freq, start, length, level = 0.12) {
    const t = ctx.currentTime + start;
    for (const [partial, volume] of [[1, 1], [2.76, 0.22], [4.08, 0.08]]) {
      const osc = ctx.createOscillator(), gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq * partial;
      osc.detune.value = partial === 1 ? -2 : 1;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(level * volume, t + 0.009);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
      osc.connect(gain); gain.connect(master); osc.start(t); osc.stop(t + length + 0.04);
    }
  }
  let lastScore = null;
  const api = {
    state,
    // Called with simulator speeds and motor activity; separate channels keep each mechanism recognizable.
    frame(robot) {
      if (!ctx || ctx.state !== 'running') return;
      const now = ctx.currentTime, on = state.robotSound ? 1 : 0;
      runMotor(channels.drive, on * Math.min(1, (Math.abs(robot.v) + Math.abs(robot.w) * 5) / 60), now);
      runMotor(channels.intake, on * robot.intake, now);
      runMotor(channels.rollers, on * robot.rollers, now);
      runMotor(channels.lift, on * (robot.liftSpeed ?? (robot.liftMoving ? 0.45 : 0)), now);
    },
    // Called whenever the score changes.
    score(total) {
      const before = lastScore; lastScore = total;
      if (before === null || total === before || !ctx || ctx.state !== 'running' || !state.scoreSound) return;
      if (total > before) { chime(740, 0, 0.32); chime(988, 0.075, 0.42, 0.1); if (total - before >= 10) chime(1480, 0.16, 0.48, 0.08); }
      else { chime(392, 0, 0.3, 0.09); chime(294, 0.11, 0.42, 0.08); }
    },
    scoreReset() { lastScore = null; },          // the field was reset: the next score is a starting point, not a change
  };

  // ---- the page's buttons and sliders ----
  document.querySelectorAll('[data-quality]').forEach((b) => b.addEventListener('click', () => setQuality(b.dataset.quality)));
  document.querySelectorAll('[data-light]').forEach((b) => b.addEventListener('click', () => setLight(b.dataset.light)));
  document.querySelectorAll('[data-bg]').forEach((b) => b.addEventListener('click', () => setBackground(b.dataset.bg)));
  $('set-bright').addEventListener('input', (e) => setBright(Number(e.target.value)));
  const showSound = () => { $('set-snd-robot').classList.toggle('on', state.robotSound); $('set-snd-score').classList.toggle('on', state.scoreSound); $('set-volume').value = state.volume; $('set-volume-o').textContent = state.volume + '%'; };
  $('set-snd-robot').addEventListener('click', () => { state.robotSound = !state.robotSound; keep('robotSound', state.robotSound ? '1' : '0'); showSound(); });
  $('set-snd-score').addEventListener('click', () => { state.scoreSound = !state.scoreSound; keep('scoreSound', state.scoreSound ? '1' : '0'); showSound(); if (state.scoreSound && ctx) { chime(740, 0, 0.32); chime(988, 0.075, 0.42, 0.1); } });
  $('set-volume').addEventListener('input', (e) => { state.volume = Number(e.target.value); keep('volume', state.volume); showSound(); if (master) master.gain.setTargetAtTime(state.volume / 100 * 0.6, ctx.currentTime, 0.03); });
  for (const id of ['set-bright', 'set-volume']) for (const ev of ['change', 'pointerup']) $(id).addEventListener(ev, (e) => e.target.blur());   // so the driving keys work again

  // If the picture cannot keep up at the chosen quality, step it down once and say so.
  let slow = 0, checked = 0;
  api.watchFrame = (dt) => {
    // A frame of a fifth of a second or more is the browser holding back a tab that is not in view, not a slow
    // graphics card, so those are not counted.
    if (state.quality === 'standard' || document.hidden || dt >= 0.2) { slow = checked = 0; return; }
    checked += dt; if (dt > 0.045) slow += dt;
    if (checked < 4) return;
    if (slow / checked > 0.6) { const down = state.quality === 'ultra' ? 'sharp' : 'standard'; setQuality(down, true); say(`The picture was slow, so quality is now <b>${down}</b>. Change it under Settings.`, 6); }
    slow = checked = 0;
  };

  setQuality(state.quality, true); setLight(state.light); setBright(state.bright); setBackground(state.bg); showSound();
  return api;
}
