const FORMAT = 'batman.auton';
const VERSION = 2;
const finiteNumber = (value) => typeof value === 'number' && Number.isFinite(value);
const wrapDegrees = (value) => ((value % 360) + 360) % 360;
const validActionName = (value) => typeof value === 'string' && /^[a-z][a-z0-9_]*$/i.test(value);

function parseCanonicalRoutine(text, fallbackName) {
  let routine;
  try {
    routine = JSON.parse(text);
  } catch (error) {
    throw new Error(`Invalid autonomous JSON: ${error.message}`);
  }
  if (!routine || typeof routine !== 'object' || Array.isArray(routine) ||
      routine.format !== FORMAT || routine.version !== VERSION) {
    throw new Error(`Expected ${FORMAT} version ${VERSION}.`);
  }
  if (!Array.isArray(routine.steps) || routine.steps.length === 0) {
    throw new Error('The routine contains no steps.');
  }

  const name = typeof routine.name === 'string' && routine.name.trim()
    ? routine.name.trim() : String(fallbackName).replace(/\.[^.]+$/, '');
  const mode = String(routine.mode ?? 'GAME').toUpperCase();
  const settings = routine.settings ?? {};
  if (!settings || typeof settings !== 'object' || Array.isArray(settings)) {
    throw new Error('Routine settings must be an object.');
  }
  const route = String(settings.route ?? 'BOOMERANG').toUpperCase();
  const backwards = settings.backwards ?? false;
  const speed = settings.speed ?? 60;
  if (!['GAME', 'SKILLS'].includes(mode)) throw new Error(`Unknown autonomous mode "${mode}".`);
  if (!['BOOMERANG', 'TURN_DRIVE_TURN'].includes(route)) throw new Error(`Unknown autonomous route "${route}".`);
  if (typeof backwards !== 'boolean') throw new Error('Routine setting "backwards" must be a boolean.');
  if (!finiteNumber(speed) || speed < 1 || speed > 127) throw new Error('Routine setting "speed" must be from 1 to 127.');

  const points = [];
  const actions = [];
  const scriptCommands = [];
  const steps = routine.steps.map((step, index) => {
    if (!step || typeof step !== 'object' || Array.isArray(step)) {
      throw new Error(`Invalid routine step ${index + 1}.`);
    }
    if (step.type === 'pose') {
      const { x, y, headingDeg, speed: pointSpeed = speed } = step;
      if (![x, y, headingDeg, pointSpeed].every(finiteNumber) ||
          pointSpeed < 0 || pointSpeed > 127) {
        throw new Error(`Invalid pose step ${index + 1}.`);
      }
      const point = {
        x, y, speed: pointSpeed,
        heading: wrapDegrees(90 - headingDeg),
        line: index + 1,
      };
      points.push(point);
      return { type: 'pose', x, y, headingDeg: wrapDegrees(headingDeg), speed: pointSpeed };
    }
    if (step.type === 'action') {
      const point = step.point ?? points.length;
      if (!Number.isInteger(point) || point < 0 || point !== points.length ||
          !validActionName(step.name) || !Array.isArray(step.values ?? []) ||
          !(step.values ?? []).every(finiteNumber)) {
        throw new Error(`Invalid action step ${index + 1}; its point must match the next path point.`);
      }
      const action = { point, name: step.name, values: [...(step.values ?? [])], line: index + 1 };
      actions.push(action);
      return { type: 'action', ...action };
    }
    if (step.type === 'command') {
      if (!validActionName(step.name) || !Array.isArray(step.args) ||
          !step.args.every((value) =>
            typeof value === 'string' || typeof value === 'boolean' || finiteNumber(value))) {
        throw new Error(`Invalid command step ${index + 1}.`);
      }
      const command = {
        name: step.name,
        args: step.args.map(String),
        line: index + 1,
      };
      scriptCommands.push(command);
      return { type: 'command', ...command };
    }
    throw new Error(`Unknown routine step type "${step.type}" on step ${index + 1}.`);
  });

  if (points.length === 0 && scriptCommands.length === 0) {
    throw new Error('The routine contains no executable steps.');
  }
  if (actions.some((action) => action.point > points.length)) {
    throw new Error('An autonomous action refers to a point outside the routine.');
  }
  return {
    name, mode, route, backwards, speed, points, actions, scriptCommands, steps,
    notes: Array.isArray(routine.notes) ? routine.notes.filter((note) => typeof note === 'string') : [],
  };
}

function parseLegacyRoutine(text, fallbackName) {
  const points = [];
  const actions = [];
  const scriptCommands = [];
  const lines = String(text).replace(/^\uFEFF/, '').split(/\r?\n/);
  let inPoints = false;
  let foundPoints = false;
  let name = fallbackName.replace(/\.[^.]+$/, '');
  let mode = 'GAME';
  let route = 'BOOMERANG';
  let backwards = false;

  lines.forEach((raw, index) => {
    const lineNumber = index + 1;
    const line = raw.trim();
    if (line.startsWith('#PATH-POINTS-START')) {
      inPoints = true;
      foundPoints = true;
      name = line.slice('#PATH-POINTS-START'.length).trim() || name;
      return;
    }
    if (line.startsWith('#PATH.JERRYIO-DATA')) {
      inPoints = false;
      return;
    }

    const words = line.split(/\s+/);
    if (words[0] === '#AUTON-MODE' && words[1]) mode = words[1].toUpperCase();
    if (words[0] === '#AUTON-ROUTE' && words[1]) route = words[1].toUpperCase();
    if (words[0] === '#AUTON-BACKWARDS') backwards = words[1] === '1';

    if (words[0] === '#AUTON-ACTION' && words.length >= 3) {
      const point = Number(words[1]);
      const values = words.slice(3);
      if (!Number.isInteger(point) || point < 0 ||
          !validActionName(words[2]) || !values.every((value) => Number.isFinite(Number(value)))) {
        throw new Error(`Invalid autonomous action on line ${lineNumber}.`);
      }
      actions.push({ point, name: words[2], values: values.map(Number), line: lineNumber });
      return;
    }
    if (words[0] === '#AUTON-COMMAND' && words.length >= 2) {
      const values = words.slice(2);
      if (!validActionName(words[1]) || !values.every((value) => Number.isFinite(Number(value)))) {
        throw new Error(`Invalid autonomous command on line ${lineNumber}.`);
      }
      scriptCommands.push({
        name: words[1],
        args: values,
        values: values.map(Number),
        line: lineNumber,
      });
      return;
    }

    if (!inPoints || !line || line.startsWith('#')) return;
    const fields = line.split(',').map((field) => field.trim());
    if ((fields.length !== 3 && fields.length !== 4) ||
        !fields.every((field) => field !== '' && Number.isFinite(Number(field)))) {
      throw new Error(`Invalid path point on line ${lineNumber}.`);
    }
    const [x, y, speed, heading] = fields.map(Number);
    if (speed < 0 || speed > 127) {
      throw new Error(`Path speed must be from 0 to 127 on line ${lineNumber}.`);
    }
    points.push({
      x, y, speed,
      heading: fields.length === 4 ? wrapDegrees(heading) : null,
      line: lineNumber,
    });
  });

  if (!foundPoints) throw new Error('Missing #PATH-POINTS-START marker.');
  if (!points.length && !scriptCommands.length) throw new Error('The routine contains no executable steps.');
  inferHeadings(points);
  if (!['GAME', 'SKILLS'].includes(mode)) throw new Error(`Unknown autonomous mode "${mode}".`);
  if (!['BOOMERANG', 'TURN_DRIVE_TURN'].includes(route)) throw new Error(`Unknown autonomous route "${route}".`);
  if (actions.some((action) => action.point > points.length)) {
    throw new Error('An autonomous action refers to a point outside the routine.');
  }

  return { name, mode, route, backwards, points, actions, scriptCommands };
}

export function parseRobotRoutine(text, fallbackName = 'imported-routine') {
  const source = String(text).replace(/^\uFEFF/, '');
  if (source.trimStart().startsWith('{')) return parseCanonicalRoutine(source, fallbackName);
  return parseLegacyRoutine(source, fallbackName);
}

function inferHeadings(points) {
  for (let i = 0; i < points.length; i++) {
    if (points[i].heading !== null) continue;
    let other = null;
    for (let j = i + 1; j < points.length; j++) {
      if (points[i].x !== points[j].x || points[i].y !== points[j].y) {
        other = points[j];
        break;
      }
    }
    if (!other) {
      for (let j = i - 1; j >= 0; j--) {
        if (points[i].x !== points[j].x || points[i].y !== points[j].y) {
          other = points[j];
          break;
        }
      }
    }
    points[i].heading = other
      ? wrapDegrees(Math.atan2(other.x - points[i].x, other.y - points[i].y) * 180 / Math.PI)
      : 0;
  }
}

export function exportRobotRoutine({
  name,
  mode = 'GAME',
  route = 'BOOMERANG',
  backwards = false,
  speed = 60,
  points,
  actions = [],
}) {
  if (!Array.isArray(points) || points.length === 0) {
    throw new Error('Add at least one waypoint before exporting.');
  }
  if (!Array.isArray(actions)) throw new Error('Autonomous actions must be an array.');
  if (!Number.isFinite(Number(speed)) || Number(speed) < 1 || Number(speed) > 127) {
    throw new Error('Robot speed must be from 1 to 127.');
  }
  const autonMode = String(mode).toUpperCase();
  const routeStyle = String(route).toUpperCase();
  if (!['GAME', 'SKILLS'].includes(autonMode)) throw new Error(`Unknown autonomous mode "${autonMode}".`);
  if (!['BOOMERANG', 'TURN_DRIVE_TURN'].includes(routeStyle)) throw new Error(`Unknown autonomous route "${routeStyle}".`);
  if (typeof backwards !== 'boolean') throw new Error('Routine direction must be a boolean.');
  if (actions.some((action) => !action || typeof action !== 'object' ||
    !Number.isInteger(action.point) || action.point < 0 || action.point > points.length)) {
    throw new Error('An autonomous action refers to a point outside the routine.');
  }

  const steps = [];
  for (let point = 0; point <= points.length; point++) {
    actions.filter((action) => action.point === point).forEach((action) => {
      if (!validActionName(action.name) || !Array.isArray(action.values) ||
          !action.values.every((value) => Number.isFinite(Number(value)))) {
        throw new Error('An autonomous action is invalid.');
      }
      steps.push({
        type: 'action',
        point,
        name: action.name,
        values: action.values.map(Number),
      });
    });
    if (point === points.length) break;
    const item = points[point];
    if (![item.x, item.y, item.heading].every((value) => Number.isFinite(Number(value)))) {
      throw new Error('Every waypoint must have finite coordinates and a heading.');
    }
    const pointSpeed = item.speed === undefined ? Number(speed) : Number(item.speed);
    if (!Number.isFinite(pointSpeed) || pointSpeed < 0 || pointSpeed > 127) {
      throw new Error('Waypoint speed must be from 0 to 127.');
    }
    steps.push({
      type: 'pose',
      x: Number(item.x),
      y: Number(item.y),
      headingDeg: wrapDegrees(90 - Number(item.heading)),
      speed: pointSpeed,
    });
  }

  const safeName = String(name || 'robot-routine').trim() || 'robot-routine';
  return `${JSON.stringify({
    format: FORMAT,
    version: VERSION,
    name: safeName,
    mode: autonMode,
    settings: { route: routeStyle, backwards, speed: Number(speed) },
    steps,
  }, null, 2)}\n`;
}
