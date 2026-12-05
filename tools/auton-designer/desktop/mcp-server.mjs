import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

const require = createRequire(import.meta.url);
const toolRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const electronPath = require('electron');
const server = new McpServer({ name: 'batman-auton-planner', version: '1.0.0' });
const runs = new Map();
let activeRunId = null;
let debugPort = null;
let electron = null;
let browserPage = null;
let cdp = null;
let lastRunStatusAt = null;
let lastRunHidden = false;
let nextMessageId = 0;
let startInProgress = false;
const pendingMessages = new Map();

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function availablePort() {
  const listener = createServer();
  await new Promise((resolve, reject) => {
    listener.once('error', reject);
    listener.listen(0, '127.0.0.1', resolve);
  });
  const { port } = listener.address();
  await new Promise((resolve, reject) => listener.close((error) => error ? reject(error) : resolve()));
  return port;
}

function connectToPage(webSocketUrl) {
  const socket = new WebSocket(webSocketUrl);
  const ready = new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', () => reject(new Error('Could not connect to the planner window.')), { once: true });
  });
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(String(event.data));
    if (message.id === undefined) return;
    const pending = pendingMessages.get(message.id);
    if (!pending) return;
    pendingMessages.delete(message.id);
    clearTimeout(pending.timer);
    if (message.error) pending.reject(new Error(message.error.message));
    else pending.resolve(message.result);
  });
  socket.addEventListener('close', () => {
    for (const pending of pendingMessages.values()) {
      clearTimeout(pending.timer);
      pending.reject(new Error('The planner window closed.'));
    }
    pendingMessages.clear();
    if (cdp?.socket === socket) cdp = null;
  });
  return {
    socket,
    async ready() { await ready; },
    send(method, params = {}) {
      const id = ++nextMessageId;
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          pendingMessages.delete(id);
          reject(new Error(`Planner request timed out: ${method}`));
        }, 15000);
        pendingMessages.set(id, { resolve, reject, timer });
        socket.send(JSON.stringify({ id, method, params }));
      });
    },
  };
}

async function evaluate(expression) {
  if (!cdp) throw new Error('The planner window is not connected.');
  const response = await cdp.send('Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true,
    userGesture: true,
  });
  if (response.exceptionDetails) {
    throw new Error(response.exceptionDetails.exception?.description || response.exceptionDetails.text);
  }
  return response.result?.value;
}

async function ensurePlanner() {
  if (cdp && browserPage) return;
  if (electron && electron.exitCode !== null) {
    throw new Error(`The planner app exited with code ${electron.exitCode}.`);
  }
  if (!electron) {
    debugPort = await availablePort();
    electron = spawn(electronPath, [
      `--remote-debugging-port=${debugPort}`,
      '--remote-allow-origins=*',
      '.',
    ], { cwd: toolRoot, stdio: 'ignore', windowsHide: true });
    electron.once('error', (error) => {
      electron = null;
      console.error('Could not start the planner app:', error);
    });
  }

  const deadline = Date.now() + 90000;
  while (Date.now() < deadline) {
    if (!electron || electron.exitCode !== null) {
      throw new Error('The planner app exited before its simulation was ready.');
    }
    try {
      const response = await fetch(`http://127.0.0.1:${debugPort}/json/list`);
      if (response.ok) {
        const targets = await response.json();
        const page = targets.find((item) =>
          item.type === 'page' && item.url.includes('/tools/auton-designer/'));
        if (page?.webSocketDebuggerUrl) {
          const connection = connectToPage(page.webSocketDebuggerUrl);
          await connection.ready();
          cdp = connection;
          browserPage = page;
          const ready = await evaluate('typeof window.sim !== "undefined"');
          if (ready) return;
          cdp.socket.close();
          cdp = null;
          browserPage = null;
        }
      }
    } catch (error) {
      if (cdp) {
        cdp.socket.close();
        cdp = null;
        browserPage = null;
      }
      if (electron?.exitCode !== null) throw error;
    }
    await wait(250);
  }
  throw new Error('The planner simulation did not become ready within 90 seconds.');
}

function toolResult(value) {
  return {
    content: [{ type: 'text', text: JSON.stringify(value) }],
    structuredContent: value,
  };
}

function toolError(error) {
  return { content: [{ type: 'text', text: error.message }], isError: true };
}

async function currentState() {
  await ensurePlanner();
  return evaluate('window.sim.getRunState()');
}

async function waitForPhysics() {
  const deadline = Date.now() + 90000;
  while (Date.now() < deadline) {
    const state = await evaluate(`({
      ready: Boolean(window.sim.physics),
      offline: document.querySelector('#btn-physics')?.textContent.includes('offline')
    })`);
    if (state.ready) return;
    if (state.offline) throw new Error('The planner physics engine could not load. Check the internet connection and restart the MCP server.');
    await wait(250);
  }
  throw new Error('The planner physics engine did not become ready within 90 seconds.');
}

async function callBuild(method, ...args) {
  await ensurePlanner();
  return evaluate(`window.sim.build.${method}(${args.map((value) => JSON.stringify(value)).join(',')})`);
}

server.registerTool('start_auton_run', {
  title: 'Start autonomous simulation',
  description: 'Start a Skills or game autonomous routine in the planner simulation. Returns the initial robot pose, target, and error as JSON.',
  inputSchema: {
    routeId: z.enum(['override-game', 'override-skills']),
  },
}, async ({ routeId }) => {
  if (startInProgress) return toolError(new Error('Another autonomous route is still starting.'));
  startInProgress = true;
  try {
    await ensurePlanner();
    await waitForPhysics();
    const state = await currentState();
    if (state.status === 'running') throw new Error('An autonomous route is already running in this planner instance.');
    if (activeRunId) {
      const previous = runs.get(activeRunId);
      if (previous) runs.set(activeRunId, { ...previous, ...state });
    }
    const routeLoaded = await evaluate(`window.sim.pickRoute(${JSON.stringify(routeId)}, { remember: false })`);
    if (!routeLoaded) {
      const errors = await evaluate('window.sim.route.errors');
      throw new Error(`Could not load route ${routeId}: ${errors.map((item) => item.message).join('; ')}`);
    }
    const started = await evaluate('window.sim.startRoute()');
    if (!started) throw new Error('The planner could not start the route. Check that the physics engine is ready.');

    const runId = randomUUID();
    activeRunId = runId;
    const snapshot = { runId, routeId, ...(await currentState()) };
    runs.set(runId, snapshot);
    lastRunStatusAt = Date.now();
    lastRunHidden = await evaluate('document.hidden');
    return toolResult(snapshot);
  } catch (error) {
    return toolError(error);
  } finally {
    startInProgress = false;
  }
});

server.registerTool('get_auton_run_status', {
  title: 'Get autonomous simulation status',
  description: 'Return the latest JSON pose, route target, position/heading error, current route step, elapsed time, and result for a simulation run.',
  inputSchema: {
    runId: z.string().uuid(),
  },
}, async ({ runId }) => {
  try {
    if (startInProgress) throw new Error('Wait for the route start to finish before checking its status.');
    const previous = runs.get(runId);
    if (!previous) throw new Error(`Unknown simulation run: ${runId}`);
    if (runId !== activeRunId) return toolResult(previous);
    let state = await currentState();
    const hidden = await evaluate('document.hidden');
    if (state.status === 'running' && hidden && lastRunHidden && lastRunStatusAt !== null) {
      const elapsed = Math.min((Date.now() - lastRunStatusAt) / 1000, 60);
      if (elapsed > 0) {
        await evaluate(`(() => {
          let remaining = ${JSON.stringify(elapsed)};
          while (remaining > 0) {
            const step = Math.min(remaining, 0.25);
            window.sim.advance(step);
            remaining -= step;
          }
        })()`);
        state = await currentState();
      }
    }
    lastRunStatusAt = Date.now();
    lastRunHidden = hidden;
    const snapshot = { runId, routeId: previous.routeId, ...state };
    runs.set(runId, snapshot);
    if (snapshot.status !== 'running') lastRunStatusAt = null;
    return toolResult(snapshot);
  } catch (error) {
    return toolError(error);
  }
});

server.registerTool('stop_auton_run', {
  title: 'Stop autonomous simulation',
  description: 'Stop a running autonomous route and return its final pose and target error as JSON.',
  inputSchema: {
    runId: z.string().uuid(),
  },
}, async ({ runId }) => {
  try {
    if (startInProgress) throw new Error('Wait for the route start to finish before stopping a run.');
    const previous = runs.get(runId);
    if (!previous) throw new Error(`Unknown simulation run: ${runId}`);
    if (runId === activeRunId) {
      await ensurePlanner();
      await evaluate('window.sim.stopRoute(); window.sim.run.active = false; window.sim.run.over = true; window.sim.getRunState()');
      const snapshot = { runId, routeId: previous.routeId, ...(await currentState()) };
      runs.set(runId, snapshot);
      lastRunStatusAt = null;
      return toolResult(snapshot);
    }
    return toolResult(previous);
  } catch (error) {
    return toolError(error);
  }
});

const waypointSchema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
  headingDeg: z.number().finite().optional().describe('Counter-clockwise from +X; omitted headings follow the path.'),
}).strict();
const actionSchema = z.object({
  point: z.number().int().min(0),
  name: z.string().regex(/^[a-z][a-z0-9_]*$/i),
  values: z.array(z.number().finite()).default([]),
}).strict();

server.registerTool('list_auton_routines', {
  title: 'List saved autonomous routines',
  description: 'List routines saved in the planner library, including IDs for editing or exporting.',
}, async () => {
  try {
    return toolResult({ routines: await callBuild('listAutonRoutines') });
  } catch (error) {
    return toolError(error);
  }
});

server.registerTool('get_auton_routine', {
  title: 'Get autonomous routine',
  description: 'Read one saved routine including its centered .auton.json waypoints, settings, and actions.',
  inputSchema: { routineId: z.string().min(1) },
}, async ({ routineId }) => {
  try {
    return toolResult(await callBuild('getAutonRoutine', routineId));
  } catch (error) {
    return toolError(error);
  }
});

server.registerTool('create_auton_routine', {
  title: 'Create autonomous routine',
  description: 'Create and save an editable robot routine. Waypoints use centered field coordinates in inches; optional headingDeg is counter-clockwise from +X. Omit headings to have them inferred from the path.',
  inputSchema: {
    name: z.string().trim().min(1).max(100),
    mode: z.enum(['GAME', 'SKILLS']).optional(),
    route: z.enum(['BOOMERANG', 'TURN_DRIVE_TURN']).optional(),
    backwards: z.boolean().optional(),
    speed: z.number().int().min(1).max(127).optional(),
    waypoints: z.array(waypointSchema).max(500).optional(),
    actions: z.array(actionSchema).max(500).optional(),
  },
}, async (input) => {
  try {
    return toolResult(await callBuild('createAutonRoutine', input));
  } catch (error) {
    return toolError(error);
  }
});

server.registerTool('edit_auton_routine', {
  title: 'Edit autonomous routine',
  description: 'Update a saved routine by ID. Supplied waypoints replace the full waypoint list; supplied actions replace the full action list. Coordinates are centered field inches; headings are counter-clockwise from +X.',
  inputSchema: {
    routineId: z.string().min(1),
    name: z.string().trim().min(1).max(100).optional(),
    mode: z.enum(['GAME', 'SKILLS']).optional(),
    route: z.enum(['BOOMERANG', 'TURN_DRIVE_TURN']).optional(),
    backwards: z.boolean().optional(),
    speed: z.number().int().min(1).max(127).optional(),
    waypoints: z.array(waypointSchema).max(500).optional(),
    actions: z.array(actionSchema).max(500).optional(),
  },
}, async ({ routineId, ...patch }) => {
  try {
    if (Object.values(patch).every((value) => value === undefined)) {
      throw new Error('Provide at least one routine field to edit.');
    }
    return toolResult(await callBuild('editAutonRoutine', routineId, patch));
  } catch (error) {
    return toolError(error);
  }
});

server.registerTool('export_auton_routine', {
  title: 'Export autonomous routine',
  description: 'Export a saved routine as robot-compatible .auton.json content. The returned JSON includes the filename and exact file text.',
  inputSchema: { routineId: z.string().min(1) },
}, async ({ routineId }) => {
  try {
    const exported = await callBuild('exportAutonRoutine', routineId);
    const name = String(exported.routine?.name || 'robot-routine')
      .trim().replace(/[^a-z0-9_-]+/gi, '-') || 'robot-routine';
    return toolResult({
      routineId,
      filename: `${name}.auton.json`,
      contentType: 'application/json',
      content: exported.text,
      routine: exported.routine,
    });
  } catch (error) {
    return toolError(error);
  }
});

function shutdown() {
  cdp?.socket.close();
  if (electron && electron.exitCode === null) electron.kill();
}

process.once('exit', shutdown);
process.once('SIGINT', async () => {
  shutdown();
  await server.close();
});
process.once('SIGTERM', async () => {
  shutdown();
  await server.close();
});

await server.connect(new StdioServerTransport());
process.stdin.once('end', shutdown);
process.stdin.once('close', shutdown);
