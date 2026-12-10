// Title screen: the team's two robots on a black stage, each under a small spotlight, angled toward each other.
// The Caped Crusader is the robot in the simulator and opens it; The Dark Knight is the same robot as a black
// silhouette, only its outline caught by the light behind it: not released yet.
import * as THREE from 'three';
import { buildRobot } from './robot.js';

export function initTitle({ renderer, scene, $, onStart }) {
  const stage = new THREE.Scene();
  stage.background = new THREE.Color(0x000000);
  stage.fog = new THREE.Fog(0x000000, 100, 170);   // the floor fades into the black, no horizon line
  // studio reflections: a dark room with a few soft light panels, so the metal catches bright, clean highlights
  const studio = new THREE.Scene();
  for (const [x, y, z, w, h, k] of [[0, 60, 0, 100, 50, 5], [-60, 20, 40, 40, 60, 4], [60, 20, 40, 40, 60, 4], [0, 25, -70, 100, 20, 2], [0, 20, 80, 60, 30, 2]]) {
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color().setScalar(k), side: THREE.DoubleSide }));
    panel.position.set(x, y, z); panel.lookAt(0, 8, 0); studio.add(panel);
  }
  stage.environment = new THREE.PMREMGenerator(renderer).fromScene(studio, 0.02).texture;
  const cam = new THREE.PerspectiveCamera(30, 1, 1, 3000);
  cam.position.set(0, 26, 92); cam.lookAt(0, 9, 0);

  // the robots face the camera, each turned 25 degrees in toward the other (a robot's front is its local +x)
  const turn = THREE.MathUtils.degToRad(25), gap = 12;
  const crusader = buildRobot().group;
  crusader.position.set(-gap, 0, 0); crusader.rotation.y = -Math.PI / 2 + turn;
  crusader.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  stage.add(crusader);
  const shade = new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 0.5, envMapIntensity: 0 });   // black, so only edges catch light
  const knight = buildRobot().group;
  knight.traverse((o) => { if (o.isMesh) { o.material = shade; o.castShadow = true; } if (o.isLineSegments || o.isLine) o.visible = false; });
  knight.position.set(gap, 0, 0); knight.rotation.y = -Math.PI / 2 - turn;
  stage.add(knight);

  // a small spotlight straight over each robot, lighting a pool on the black floor; the one you point at brightens
  const spots = [crusader, knight].map((r) => {
    const sp = new THREE.SpotLight(0xfff4e2, 0, 160, THREE.MathUtils.degToRad(14), 0.45, 0);
    sp.position.set(r.position.x, 80, r === knight ? -30 : 12);   // the silhouette is lit from behind, so its front stays dark
    sp.target = r; sp.castShadow = true; sp.shadow.mapSize.set(1024, 1024);
    stage.add(sp); return sp;
  });
  // a cool rim light behind each robot, outlining it against the black
  for (const r of [crusader, knight]) {
    const rim = new THREE.SpotLight(0xd8e6ff, r === knight ? 12 : 6, 160, THREE.MathUtils.degToRad(12), 0.5, 0);
    rim.position.set(r.position.x, 70, -45); rim.target = r; stage.add(rim);
  }
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ color: 0x0e0e0e, roughness: 0.95, envMapIntensity: 0 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; stage.add(floor);
  const lit = (i) => spots.forEach((sp, k) => { sp.intensity = k === i ? 9 : 5; });
  lit(-1);

  const el = $('title-screen');
  const state = { on: !sessionStorage.getItem('skip-title') };
  sessionStorage.removeItem('skip-title');
  const show = (on) => { state.on = on; el.hidden = !on; document.body.classList.toggle('title', on); if (on) $('pick-crusader').focus(); };
  $('pick-crusader').addEventListener('click', () => { show(false); onStart?.(); });
  $('pick-crusader').addEventListener('pointerenter', () => lit(0));
  $('pick-crusader').addEventListener('focus', () => lit(0));
  $('pick-knight').addEventListener('pointerenter', () => lit(1));
  $('pick-knight').addEventListener('focus', () => lit(1));
  el.addEventListener('pointerleave', () => lit(-1));
  show(state.on);

  // each name sits just under its robot: the front of the robot's base, carried to the screen
  const bases = [crusader, knight].map((r) => { const b = new THREE.Box3().setFromObject(r); return new THREE.Vector3((b.min.x + b.max.x) / 2, 0, b.max.z); });
  const names = [$('pick-crusader'), $('pick-knight')].map((b) => b.querySelector('.name'));
  const v = new THREE.Vector3();

  return {
    get on() { return state.on; },
    show: () => show(true),
    render() {
      const w = renderer.domElement.clientWidth, h = renderer.domElement.clientHeight;
      if (cam.aspect !== w / h) { cam.aspect = w / h; cam.updateProjectionMatrix(); }
      renderer.render(stage, cam);
      bases.forEach((p, i) => { v.copy(p).project(cam); names[i].style.left = `${(v.x + 1) / 2 * w}px`; names[i].style.top = `${(1 - v.y) / 2 * h + 16}px`; });
    },
  };
}
