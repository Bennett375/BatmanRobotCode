const finiteNumber = (value) => value !== '' && Number.isFinite(Number(value));
const wrapDegrees = (value) => ((value % 360) + 360) % 360;

export function parseRobotRoutine(text, fallbackName = 'imported-routine') {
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
          !values.every(finiteNumber)) {
        throw new Error(`Invalid autonomous action on line ${lineNumber}.`);
      }
      actions.push({ point, name: words[2], values: values.map(Number), line: lineNumber });
      return;
    }
    if (words[0] === '#AUTON-COMMAND' && words.length >= 2) {
      const values = words.slice(2);
      if (!values.every(finiteNumber)) {
        throw new Error(`Invalid autonomous command on line ${lineNumber}.`);
      }
      scriptCommands.push({
        name: words[1],
        values: values.map(Number),
        line: lineNumber,
      });
      return;
    }

    if (!inPoints || !line || line.startsWith('#')) return;
    const fields = line.split(',').map((field) => field.trim());
    if ((fields.length !== 3 && fields.length !== 4) ||
        !fields.every(finiteNumber)) {
      throw new Error(`Invalid path point on line ${lineNumber}.`);
    }
    const [x, y, speed, heading] = fields.map(Number);
    if (speed < 0 || speed > 127) {
      throw new Error(`Path speed must be from 0 to 127 on line ${lineNumber}.`);
    }
    points.push({
      x,
      y,
      speed,
      heading: fields.length === 4 ? wrapDegrees(heading) : null,
      line: lineNumber,
    });
  });

  if (!foundPoints) throw new Error('Missing #PATH-POINTS-START marker.');
  if (!points.length) throw new Error('The routine contains no path points.');
  inferHeadings(points);
  if (!['GAME', 'SKILLS'].includes(mode)) {
    throw new Error(`Unknown autonomous mode "${mode}".`);
  }
  if (!['BOOMERANG', 'TURN_DRIVE_TURN'].includes(route)) {
    throw new Error(`Unknown autonomous route "${route}".`);
  }
  if (actions.some((action) => action.point > points.length)) {
    throw new Error('An autonomous action refers to a point outside the routine.');
  }

  return { name, mode, route, backwards, points, actions, scriptCommands };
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
  if (!Number.isFinite(Number(speed)) || Number(speed) < 1 || Number(speed) > 127) {
    throw new Error('Robot speed must be from 1 to 127.');
  }
  const safeName = String(name || 'robot-routine').replace(/[^a-z0-9_-]/gi, '-') || 'robot-routine';
  const autonMode = String(mode).toUpperCase();
  const routeStyle = String(route).toUpperCase();
  if (!['GAME', 'SKILLS'].includes(autonMode)) throw new Error(`Unknown autonomous mode "${autonMode}".`);
  if (!['BOOMERANG', 'TURN_DRIVE_TURN'].includes(routeStyle)) throw new Error(`Unknown autonomous route "${routeStyle}".`);

  const lines = [
    '#BATMAN-AUTON V1',
    `#AUTON-MODE ${autonMode}`,
    `#AUTON-ROUTE ${routeStyle}`,
  ];
  if (backwards) lines.push('#AUTON-BACKWARDS 1');
  lines.push(`#PATH-POINTS-START ${safeName}`);
  points.forEach((point) => {
    const values = [point.x, point.y, speed, point.heading];
    if (!values.every((value) => Number.isFinite(Number(value)))) {
      throw new Error('Every waypoint must have finite coordinates and a heading.');
    }
    lines.push(`${Number(point.x).toFixed(3)},${Number(point.y).toFixed(3)},${Number(speed).toFixed(1)},${wrapDegrees(Number(point.heading)).toFixed(1)}`);
  });
  actions.forEach((action) => {
    if (!Number.isInteger(action.point) || action.point < 0 || action.point > points.length ||
        !/^[a-z][a-z0-9_]*$/i.test(action.name) ||
        !Array.isArray(action.values) ||
        !action.values.every((value) => Number.isFinite(Number(value)))) {
      throw new Error('An autonomous action is invalid.');
    }
    lines.push(`#AUTON-ACTION ${action.point} ${action.name}${action.values.length ? ` ${action.values.join(' ')}` : ''}`);
  });
  lines.push('#PATH.JERRYIO-DATA {"format":"path.jerryio v0.1","source":"Batman 3D Autonomous Studio"}');
  return lines.join('\n') + '\n';
}
