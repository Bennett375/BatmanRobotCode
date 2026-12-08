const { app, BrowserWindow } = require('electron');
const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');

const toolRoot = path.resolve(__dirname, '..');
const repositoryRoot = path.resolve(toolRoot, '..', '..');
const staticRoot = app.isPackaged
  ? path.join(process.resourcesPath, 'static')
  : path.join(repositoryRoot, 'static');
const appRoute = '/tools/auton-designer/';
const staticRoute = '/static/';
const mimeTypes = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.wasm': 'application/wasm',
};

function fileWithin(root, relativePath) {
  const resolvedRoot = path.resolve(root);
  const filePath = path.resolve(resolvedRoot, relativePath);
  if (filePath !== resolvedRoot && !filePath.startsWith(`${resolvedRoot}${path.sep}`)) {
    return null;
  }
  return filePath;
}

function readRequestBody(request) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    request.on('data', (chunk) => chunks.push(chunk));
    request.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    request.on('error', reject);
  });
}

async function serve(request, response) {
  if (request.method === 'POST' || request.method === 'DELETE') {
    const parsed = new URL(request.url, 'http://127.0.0.1');
    const pathname = decodeURIComponent(parsed.pathname);
    if (pathname.startsWith('/static/')) {
      const name = pathname.slice('/static/'.length);
      const filePath = fileWithin(staticRoot, name);
      if (!filePath) {
        response.writeHead(400).end(JSON.stringify({ error: 'Invalid routine file name.' }));
        return;
      }
      if (request.method === 'DELETE') {
        try {
          await fs.unlink(filePath);
        } catch (error) {
          if (error?.code !== 'ENOENT') {
            response.writeHead(500).end(JSON.stringify({ error: 'Failed to delete routine file.' }));
            return;
          }
        }
        response.writeHead(200, { 'Content-Type': 'application/json', 'X-Content-Type-Options': 'nosniff' }).end(JSON.stringify({ ok: true }));
        return;
      }
      const body = await readRequestBody(request);
      await fs.writeFile(filePath, body, 'utf8');
      response.writeHead(200, { 'Content-Type': 'application/json', 'X-Content-Type-Options': 'nosniff' }).end(JSON.stringify({ ok: true }));
      return;
    }
    response.writeHead(405, { Allow: 'GET, HEAD, POST, DELETE' }).end();
    return;
  }

  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405, { Allow: 'GET, HEAD, POST, DELETE' }).end();
    return;
  }

  let pathname;
  try {
    pathname = decodeURIComponent(new URL(request.url, 'http://127.0.0.1').pathname);
  } catch (error) {
    response.writeHead(400).end('Bad request');
    return;
  }

  if (pathname === '/tools/auton-designer') {
    response.writeHead(308, { Location: appRoute, 'Cache-Control': 'no-store' }).end();
    return;
  }

  let root;
  let relativePath;
  if (pathname.startsWith(appRoute)) {
    root = toolRoot;
    relativePath = pathname.slice(appRoute.length) || 'index.html';
  } else if (pathname.startsWith(staticRoute)) {
    root = staticRoot;
    relativePath = pathname.slice(staticRoute.length);
  } else {
    response.writeHead(404).end('Not found');
    return;
  }

  const filePath = fileWithin(root, relativePath);
  if (!filePath) {
    response.writeHead(403).end('Forbidden');
    return;
  }

  let content;
  try {
    content = await fs.readFile(filePath);
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'EISDIR') {
      response.writeHead(404).end('Not found');
      return;
    }
    console.error(`Failed to read desktop asset ${filePath}:`, error);
    response.writeHead(500).end('Internal server error');
    return;
  }

  response.writeHead(200, {
    'Cache-Control': 'no-store',
    'Content-Length': content.length,
    'Content-Type': mimeTypes[path.extname(filePath).toLowerCase()] ?? 'application/octet-stream',
    'X-Content-Type-Options': 'nosniff',
  });
  response.end(request.method === 'HEAD' ? undefined : content);
}

let server;
let appUrl;

function createWindow() {
  const window = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 900,
    minHeight: 620,
    backgroundColor: '#0d1014',
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.loadURL(appUrl).catch((error) => {
    console.error('Failed to open the autonomous studio:', error);
  });
}

app.whenReady().then(async () => {
  server = http.createServer((request, response) => {
    serve(request, response).catch((error) => {
      console.error('Desktop asset server failed:', error);
      if (!response.headersSent) response.writeHead(500);
      response.end('Internal server error');
    });
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });

  const address = server.address();
  appUrl = `http://127.0.0.1:${address.port}${appRoute}`;
  createWindow();
}).catch((error) => {
  console.error('Failed to start the autonomous studio:', error);
  app.quit();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0 && appUrl) createWindow();
});

app.on('before-quit', () => {
  server?.close();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
