// Shared materials and procedural textures. All geometry in this project is authored in inches.
import * as THREE from 'three';

function canvasTexture(size, draw, { repeat = true, srgb = true } = {}) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 8;
  return t;
}

// VEX structure hole pattern: one 0.5 in cell, square hole 0.182 in. Used as an alpha map so holes are see-through.
const holeAlpha = canvasTexture(128, (g, s) => {
  g.fillStyle = '#fff'; g.fillRect(0, 0, s, s);
  const h = s * 0.37, o = (s - h) / 2, r = s * 0.05;
  g.fillStyle = '#000';
  g.beginPath(); g.roundRect(o, o, h, h, r); g.fill();
}, { srgb: false });

const brushed = canvasTexture(256, (g, s) => {
  g.fillStyle = '#f4f5f6'; g.fillRect(0, 0, s, s);
  for (let i = 0; i < 900; i++) {
    const y = Math.random() * s, a = Math.random() * 0.06;
    g.fillStyle = `rgba(${Math.random() < 0.5 ? 255 : 60},${Math.random() < 0.5 ? 255 : 60},70,${a})`;
    g.fillRect(0, y, s, 1);
  }
});

// Moulded plastic grain: a fine speckle used as a bump and roughness map, so the plastic parts break up the light
// the way real textured plastic does instead of looking like smooth paint.
const grain = canvasTexture(256, (g, s) => {
  const img = g.createImageData(s, s);
  for (let i = 0; i < s * s; i++) { const v = 150 + Math.random() * 70; img.data.set([v, v, v, 255], i * 4); }
  g.putImageData(img, 0, 0);
}, { srgb: false });
grain.repeat.set(3, 3);
const plastic = (color, roughness) => new THREE.MeshStandardMaterial({ color, metalness: 0, roughness, roughnessMap: grain, bumpMap: grain, bumpScale: 0.6 });

export const M = {
  aluminium: new THREE.MeshStandardMaterial({ color: 0xf0f2f5, metalness: 0.5, roughness: 0.32, map: brushed, alphaMap: holeAlpha, alphaTest: 0.5, side: THREE.DoubleSide }),
  aluminiumSolid: new THREE.MeshStandardMaterial({ color: 0xf0f2f5, metalness: 0.5, roughness: 0.32 }),
  blackMetal: new THREE.MeshStandardMaterial({ color: 0x2a2b2f, metalness: 0.6, roughness: 0.4, alphaMap: holeAlpha, alphaTest: 0.5, side: THREE.DoubleSide }),
  steel: new THREE.MeshStandardMaterial({ color: 0x70757b, metalness: 0.9, roughness: 0.35 }),
  shaft: new THREE.MeshStandardMaterial({ color: 0x2a2c30, metalness: 0.7, roughness: 0.4 }),
  screw: new THREE.MeshStandardMaterial({ color: 0xbfc3c8, metalness: 0.95, roughness: 0.25 }),
  redPlastic: new THREE.MeshStandardMaterial({ color: 0xcf1f2b, metalness: 0.0, roughness: 0.68 }),
  blackPlastic: plastic(0x1e1f22, 0.85),
  motorBlack: plastic(0x2a2b2e, 0.9),   // V5 electronics: matte dark grey textured plastic
  greyRubber: new THREE.MeshStandardMaterial({ color: 0x8e9195, metalness: 0.0, roughness: 0.92 }),
  lightRubber: new THREE.MeshStandardMaterial({ color: 0xc9cac6, metalness: 0.0, roughness: 0.8 }),
  rollerGrey: new THREE.MeshStandardMaterial({ color: 0x9c9d98, metalness: 0.0, roughness: 0.75 }),
  blackRubber: new THREE.MeshStandardMaterial({ color: 0x0f0f10, metalness: 0.0, roughness: 0.9 }),
  standoffGreen: new THREE.MeshStandardMaterial({ color: 0x2f7d46, metalness: 0.8, roughness: 0.32 }),
  standoffPink: new THREE.MeshStandardMaterial({ color: 0xd9468a, metalness: 0.8, roughness: 0.32 }),
  standoffRed: new THREE.MeshStandardMaterial({ color: 0xb3262b, metalness: 0.8, roughness: 0.32 }),
  nylon: new THREE.MeshStandardMaterial({ color: 0xf1efe6, metalness: 0.0, roughness: 0.75 }),
  string: new THREE.MeshStandardMaterial({ color: 0x0c0c0d, roughness: 0.95 }),
  chain: new THREE.MeshStandardMaterial({ color: 0x4a4c50, metalness: 0.2, roughness: 0.6 }),
  polycarb: new THREE.MeshPhysicalMaterial({ color: 0xe9f1f5, metalness: 0, roughness: 0.08, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false, clearcoat: 1, clearcoatRoughness: 0.05 }),
  polycarbRed: new THREE.MeshStandardMaterial({ color: 0xd3121b, emissive: 0x4a0407, metalness: 0, roughness: 0.6, envMapIntensity: 0.25, transparent: true, opacity: 0.82, side: THREE.DoubleSide, depthWrite: false }),
  screen: new THREE.MeshStandardMaterial({ color: 0x0a0f18, metalness: 0.2, roughness: 0.15, emissive: 0x0b2a55, emissiveIntensity: 0.5 }),
  batYellow: new THREE.MeshStandardMaterial({ color: 0xf5c518, roughness: 0.65 }),

  // Game objects (colours matched to the manual renders, p132-p136)
  pinRed: new THREE.MeshStandardMaterial({ color: 0xd41f2e, roughness: 0.6 }),
  pinBlue: new THREE.MeshStandardMaterial({ color: 0x1b8fd6, roughness: 0.6 }),
  pinYellow: new THREE.MeshStandardMaterial({ color: 0xf2df1b, roughness: 0.6 }),
  cupGray: new THREE.MeshStandardMaterial({ color: 0x3d3f45, roughness: 0.68, side: THREE.DoubleSide }),
  cupClear: new THREE.MeshPhysicalMaterial({ color: 0xf4f7f9, roughness: 0.12, transparent: true, opacity: 0.3, side: THREE.DoubleSide, depthWrite: false, clearcoat: 1, clearcoatRoughness: 0.1 }),
  goalRed: new THREE.MeshStandardMaterial({ color: 0xc81f2d, roughness: 0.66, flatShading: true }),
  goalBlue: new THREE.MeshStandardMaterial({ color: 0x1887cf, roughness: 0.66, flatShading: true }),
  goalBlack: new THREE.MeshStandardMaterial({ color: 0x1b1c1f, roughness: 0.7, flatShading: true }),
  goalHole: new THREE.MeshStandardMaterial({ color: 0x050506, roughness: 0.9, side: THREE.DoubleSide }),
  wallWhite: new THREE.MeshStandardMaterial({ color: 0xe6e7e4, roughness: 0.7 }),
  wallFrame: new THREE.MeshStandardMaterial({ color: 0xdfe1de, roughness: 0.36, metalness: 0.5 }),
  tapeWhite: new THREE.MeshStandardMaterial({ color: 0xf4f4f0, roughness: 0.85 }),
  tapeRed: new THREE.MeshStandardMaterial({ color: 0xd3202c, roughness: 0.85 }),
  tapeBlue: new THREE.MeshStandardMaterial({ color: 0x1e86cf, roughness: 0.85 }),
  loaderClear: new THREE.MeshPhysicalMaterial({ color: 0xf2f5f7, roughness: 0.1, transparent: true, opacity: 0.25, side: THREE.DoubleSide, depthWrite: false }),
};

export function goalMaterial(color) { return color === 'red' ? M.goalRed : color === 'blue' ? M.goalBlue : M.goalBlack; }
export function pinMaterial(color) { return color === 'red' ? M.pinRed : color === 'blue' ? M.pinBlue : M.pinYellow; }

// Foam tile floor: 6 x 6 tiles with the manual's seam positions, a light/dark checker like the manual renders,
// interlocking-tooth seams and a marbled foam grain like the team's practice field photos.
export function floorTexture(seams, size) {
  const px = 2048;
  return canvasTexture(px, (g, s) => {
    const k = s / size;
    const edges = [0, ...seams, size];
    for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) {
      const shade = (i + j) % 2 === 0 ? 104 : 96;
      g.fillStyle = `rgb(${shade},${shade},${shade + 2})`;
      g.fillRect(edges[i] * k, s - edges[j + 1] * k, (edges[i + 1] - edges[i]) * k + 1, (edges[j + 1] - edges[j]) * k + 1);
    }
    // marbling
    for (let i = 0; i < 2600; i++) {
      const x = Math.random() * s, y = Math.random() * s, r = 6 + Math.random() * 46;
      const a = 0.012 + Math.random() * 0.03;
      const grd = g.createRadialGradient(x, y, 0, x, y, r);
      grd.addColorStop(0, `rgba(${Math.random() < 0.5 ? 235 : 40},${Math.random() < 0.5 ? 235 : 40},${Math.random() < 0.5 ? 235 : 40},${a})`);
      grd.addColorStop(1, 'rgba(128,128,128,0)');
      g.fillStyle = grd; g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    // seams with interlocking teeth
    g.strokeStyle = 'rgba(28,28,30,0.75)'; g.lineWidth = 1.6;
    const tooth = 1.17 * k, depth = 0.42 * k;
    for (const v of seams) {
      for (const vertical of [true, false]) {
        g.beginPath();
        const c = vertical ? v * k : s - v * k;
        let on = false;
        for (let d = 0; d <= s; d += tooth) {
          const o = on ? depth : -depth;
          if (vertical) { g.lineTo(c + o, d); g.lineTo(c + o, d + tooth); g.lineTo(c - o, d + tooth); }
          else { g.lineTo(d, c + o); g.lineTo(d + tooth, c + o); g.lineTo(d + tooth, c - o); }
          on = !on;
        }
        g.stroke();
      }
    }
  }, { repeat: false });
}

// Black / white code band on the top rail of the portable perimeter, as seen in every notebook photo (the VEX
// GPS field code strip, required for Autonomous Coding Skills by RSC4a). Two rows of blocks; the exact code
// sequence is not in the manual, so this pattern is only a look-alike.
export const checkerTexture = (() => {
  const cols = 64, c = document.createElement('canvas'); c.width = cols * 16; c.height = 32;
  const g = c.getContext('2d'); g.fillStyle = '#f1f1ee'; g.fillRect(0, 0, c.width, c.height);
  let seed = 47874; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  g.fillStyle = '#111214';
  for (let i = 0; i < cols; i++) { const top = rnd() < 0.5; g.fillRect(i * 16, top ? 0 : 16, 16, 16); if (rnd() < 0.22) g.fillRect(i * 16, top ? 16 : 0, 16, 16); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
})();
// Stand-in for the AprilTag panel on each Goal face (the real tag IDs are on manual p143; not needed for geometry).
export function tagTexture(id) {
  return canvasTexture(128, (g, s) => {
    g.fillStyle = '#2b2c30'; g.fillRect(0, 0, s, s);
    g.fillStyle = '#f5f5f5'; g.fillRect(s * 0.14, s * 0.14, s * 0.72, s * 0.72);
    g.fillStyle = '#0a0a0b'; g.fillRect(s * 0.24, s * 0.24, s * 0.52, s * 0.52);
    g.fillStyle = '#f5f5f5';
    const cells = [[0, 1, 1], [1, 0, 1], [1, 1, 0]];
    const c = s * 0.52 / 5;
    for (let r = 0; r < 3; r++) for (let q = 0; q < 3; q++) if ((cells[r][q] + id + r * q) % 2) g.fillRect(s * 0.24 + c * (q + 1), s * 0.24 + c * (r + 1), c, c);
  }, { repeat: false });
}

// Yellow line art on the neutral Goal plinths (manual p134 shows hexagon outlines).
export const plinthTexture = canvasTexture(256, (g, s) => {
  g.fillStyle = '#1b1c1f'; g.fillRect(0, 0, s, s);
  g.strokeStyle = '#d8b21c'; g.lineWidth = 3;
  const hex = (cx, cy, r) => { g.beginPath(); for (let i = 0; i < 6; i++) { const a = Math.PI / 3 * i + Math.PI / 6; g.lineTo(cx + r * Math.cos(a), cy + r * Math.sin(a)); } g.closePath(); g.stroke(); };
  hex(s / 2, s * 0.62, s * 0.3); hex(s / 2, s * 0.62, s * 0.14);
  hex(0, s * 0.2, s * 0.22); hex(s, s * 0.2, s * 0.22);
}, { repeat: false });

export const batLogoTexture = canvasTexture(256, (g, s) => {
  g.clearRect(0, 0, s, s);
  g.fillStyle = '#f5c518'; g.beginPath(); g.ellipse(s / 2, s / 2, s * 0.46, s * 0.27, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#0b0b0c'; g.beginPath();
  const cx = s / 2, cy = s / 2;
  g.moveTo(cx - s * 0.38, cy - s * 0.02);
  g.quadraticCurveTo(cx - s * 0.3, cy - s * 0.2, cx - s * 0.12, cy - s * 0.16);
  g.lineTo(cx - s * 0.07, cy - s * 0.04); g.lineTo(cx - s * 0.04, cy - s * 0.14); g.lineTo(cx, cy - s * 0.08);
  g.lineTo(cx + s * 0.04, cy - s * 0.14); g.lineTo(cx + s * 0.07, cy - s * 0.04); g.lineTo(cx + s * 0.12, cy - s * 0.16);
  g.quadraticCurveTo(cx + s * 0.3, cy - s * 0.2, cx + s * 0.38, cy - s * 0.02);
  g.quadraticCurveTo(cx + s * 0.24, cy + s * 0.02, cx + s * 0.2, cy + s * 0.14);
  g.quadraticCurveTo(cx + s * 0.1, cy + s * 0.06, cx, cy + s * 0.2);
  g.quadraticCurveTo(cx - s * 0.1, cy + s * 0.06, cx - s * 0.2, cy + s * 0.14);
  g.quadraticCurveTo(cx - s * 0.24, cy + s * 0.02, cx - s * 0.38, cy - s * 0.02);
  g.fill();
}, { repeat: false });
