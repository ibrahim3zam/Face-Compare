const { app, BrowserWindow, dialog, ipcMain } = require('electron');
const { readFile, realpath, stat } = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');

const host = '127.0.0.1';
const contentTypes = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.bin', 'application/octet-stream'],
]);
const imageTypes = new Map([
  ['jpg', 'image/jpeg'],
  ['jpeg', 'image/jpeg'],
  ['png', 'image/png'],
  ['webp', 'image/webp'],
  ['bmp', 'image/bmp'],
]);

function isInside(root, file) {
  const relative = path.relative(root, file);
  return relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative);
}

async function serveFile(root, request, response) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405, { Allow: 'GET, HEAD' }).end();
    return;
  }

  let pathname;
  try {
    pathname = decodeURIComponent(request.url.split('?')[0]);
  } catch {
    response.writeHead(400).end();
    return;
  }

  if (!pathname.startsWith('/') || /[\\:\x00]/.test(pathname)) {
    response.writeHead(400).end();
    return;
  }

  const requestedFile = path.resolve(root, '.' + pathname);
  if (!isInside(root, requestedFile)) {
    response.writeHead(403).end();
    return;
  }

  try {
    const file = await realpath(requestedFile);
    if (!isInside(root, file)) {
      response.writeHead(403).end();
      return;
    }
    const info = await stat(file);
    if (!info.isFile()) {
      response.writeHead(404).end();
      return;
    }

    const contentType = contentTypes.get(path.extname(file).toLowerCase());
    const body = request.method === 'GET' ? await readFile(file) : undefined;
    response.writeHead(200, {
      'Content-Type': contentType ?? 'application/octet-stream',
      'Content-Length': body?.length ?? info.size,
      'X-Content-Type-Options': 'nosniff',
    }).end(body);
  } catch (error) {
    response.writeHead(['ENOENT', 'ENOTDIR'].includes(error.code) ? 404 : 500).end();
  }
}

let server;
let mainWindow;

app.whenReady().then(async () => {
  ipcMain.handle('pick-image', async (event) => {
    const owner = BrowserWindow.fromWebContents(event.sender);
    const { canceled, filePaths } = await dialog.showOpenDialog(owner, {
      properties: ['openFile'],
      filters: [{ name: 'Images', extensions: [...imageTypes.keys()] }],
    });
    if (canceled || filePaths.length === 0) return null;

    const file = filePaths[0];
    const extension = path.extname(file).slice(1).toLowerCase();
    const mime = imageTypes.get(extension);
    if (!mime) throw new Error('Choose a JPG, JPEG, PNG, WebP or BMP image.');

    const bytes = await readFile(file);
    return {
      name: path.basename(file),
      dataUrl: `data:${mime};base64,${bytes.toString('base64')}`,
    };
  });

  const root = await realpath(path.join(__dirname, 'app'));
  server = http.createServer((request, response) => serveFile(root, request, response));
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, host, resolve);
  });

  mainWindow = new BrowserWindow({
    width: 1000,
    height: 720,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.js'),
    },
  });
  await mainWindow.loadURL(`http://${host}:${server.address().port}/index.html`);
}).catch((error) => {
  console.error(error);
  app.exit(1);
});

app.on('window-all-closed', () => app.quit());
app.on('will-quit', () => server?.close());
