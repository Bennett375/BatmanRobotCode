import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { ROBOT } from './robot-config.js';

export const ROBOT_ANIMATION_ACTIONS = [
  { id: 'drive', label: 'Drivetrain', mode: 'loop' },
  { id: 'lift', label: 'Lift', mode: 'position' },
  { id: 'claw', label: 'Claw', mode: 'position' },
  { id: 'intake', label: 'Intake', mode: 'loop' },
  { id: 'rollers', label: 'Claw rollers', mode: 'loop' },
  { id: 'flipper', label: 'Flippers', mode: 'cycle' },
  { id: 'arm', label: 'Intake arm', mode: 'position' },
];

function disposeModel(root) {
  const geometries = new Set(), materials = new Set(), textures = new Set();
  root.traverse((object) => {
    if (object.geometry) geometries.add(object.geometry);
    if (object.skeleton?.boneTexture) textures.add(object.skeleton.boneTexture);
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      if (!material) continue;
      materials.add(material);
      for (const value of Object.values(material)) if (value?.isTexture) textures.add(value);
    }
  });
  geometries.forEach((geometry) => geometry.dispose());
  materials.forEach((material) => material.dispose());
  textures.forEach((texture) => texture.dispose());
}

export function createRobotModelController(robot) {
  const targetLength = robot.measure().length;
  const mappings = Object.fromEntries(ROBOT_ANIMATION_ACTIONS.map(({ id }) => [id, null]));
  let modelFrame = null, modelScene = null, mixer = null, clips = [], actions = new Map(), activeLoops = new Set();

  function rebuildActions() {
    mixer.stopAllAction();
    actions.clear();
    activeLoops.clear();
    for (const definition of ROBOT_ANIMATION_ACTIONS) {
      const clipIndex = mappings[definition.id];
      if (clipIndex === null) continue;
      const clip = clips[clipIndex];
      const action = mixer.clipAction(clip);
      action.enabled = true;
      if (definition.mode === 'loop') action.setLoop(THREE.LoopRepeat, Infinity);
      else { action.setLoop(THREE.LoopOnce, 1); action.clampWhenFinished = true; }
      action.play();
      action.paused = true;
      actions.set(definition.id, action);
    }
    mixer.update(0);
  }

  function releaseCurrent() {
    if (mixer) {
      mixer.stopAllAction();
      if (modelScene) mixer.uncacheRoot(modelScene);
    }
    mixer = null;
    robot.setCustomVisual(null);
    if (modelFrame) disposeModel(modelFrame);
    modelFrame = null;
    modelScene = null;
    clips = [];
    actions.clear();
    activeLoops.clear();
    for (const id of Object.keys(mappings)) mappings[id] = null;
  }

  async function load(file) {
    if (!file || !/\.glb$/i.test(file.name)) throw new Error('Choose a binary .glb file.');
    const data = await file.arrayBuffer();
    if (data.byteLength < 12 || new DataView(data).getUint32(0, true) !== 0x46546c67) {
      throw new Error('The file is not a valid binary glTF (GLB).');
    }
    const gltf = await new GLTFLoader().parseAsync(data, '');
    if (!gltf.scene) throw new Error('The GLB does not contain a scene.');
    gltf.scene.traverse((object) => {
      if (object.isMesh) { object.castShadow = true; object.receiveShadow = true; }
    });
    gltf.scene.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(gltf.scene);
    const size = bounds.getSize(new THREE.Vector3());
    if (!Number.isFinite(size.x) || size.x < 1e-4 || !Number.isFinite(targetLength) || targetLength <= 0) {
      disposeModel(gltf.scene);
      throw new Error('Could not measure the model. Check that it faces +X and contains visible geometry.');
    }
    const scale = targetLength / size.x;
    const center = bounds.getCenter(new THREE.Vector3());
    const frame = new THREE.Group();
    frame.name = 'uploaded-robot-frame';
    frame.scale.setScalar(scale);
    frame.position.set(-center.x * scale, -bounds.min.y * scale, -center.z * scale);
    frame.add(gltf.scene);
    const nextMixer = new THREE.AnimationMixer(gltf.scene);

    releaseCurrent();
    modelFrame = frame;
    modelScene = gltf.scene;
    mixer = nextMixer;
    clips = gltf.animations || [];
    robot.setCustomVisual(frame);
    rebuildActions();
    return { name: file.name, animationCount: clips.length };
  }

  function setMapping(actionId, clipIndex) {
    if (!(actionId in mappings)) return false;
    const index = clipIndex === null || clipIndex === '' ? null : Number(clipIndex);
    if (index !== null && (!Number.isInteger(index) || index < 0 || index >= clips.length)) return false;
    if (index !== null && Object.entries(mappings).some(([id, value]) => id !== actionId && value === index)) return false;
    mappings[actionId] = index;
    if (mixer) rebuildActions();
    return true;
  }

  function positionFor(id) {
    const state = robot.state;
    if (id === 'lift') return state.liftDeg / ROBOT.lift.maxMotorDeg.value;
    if (id === 'claw') return state.clawDeg / ROBOT.claw.angles.value.fullUp;
    if (id === 'arm') return state.armDeg / ROBOT.intake.armMaxRaise.value;
    if (id === 'flipper') {
      const turn = state.flipper % (Math.PI * 2);
      return (turn + Math.PI * 2) % (Math.PI * 2) / (Math.PI * 2);
    }
    return 0;
  }

  function update(dt, driveV, driveW) {
    if (!mixer) return;
    const state = robot.state;
    for (const definition of ROBOT_ANIMATION_ACTIONS) {
      const action = actions.get(definition.id);
      if (!action) continue;
      if (definition.mode !== 'loop') {
        action.paused = true;
        action.time = THREE.MathUtils.clamp(positionFor(definition.id), 0, 1) * action.getClip().duration;
        continue;
      }
      let value = 0;
      if (definition.id === 'drive') value = Math.abs(driveV) > 0.1 ? driveV : driveW * 10;
      else value = state[definition.id] || 0;
      const active = Math.abs(value) > 0.01;
      if (active) {
        if (!activeLoops.has(definition.id)) action.reset().play();
        action.paused = false;
        action.setEffectiveTimeScale(Math.sign(value) * THREE.MathUtils.clamp(Math.abs(value) / (definition.id === 'drive' ? 12 : 1), 0.15, 3));
        activeLoops.add(definition.id);
      } else {
        action.paused = true;
        action.time = 0;
        activeLoops.delete(definition.id);
      }
    }
    mixer.update(dt);
  }

  function clear() { releaseCurrent(); }

  return {
    load,
    clear,
    update,
    setMapping,
    getMappings: () => ({ ...mappings }),
    getClips: () => clips.map((clip, index) => ({ id: index, name: clip.name || `Animation ${index + 1}` })),
    isLoaded: () => !!modelFrame,
  };
}
