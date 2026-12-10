const { app, BrowserWindow, dialog, ipcMain } = require('electron');
const { readFile, realpath, stat, writeFile } = require('node:fs/promises');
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

function createScrfdSession(ort) {
  const modelPath = path.join(__dirname, 'models', 'det_500m.onnx');
  return ort.InferenceSession.create(modelPath, { executionProviders: ['cpu'] });
}

async function writePackagedOnnxStatus() {
  let session;
  let message = 'ok';
  try {
    session = await createScrfdSession(require('onnxruntime-node'));
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    message = detail.replace(/[\r\n]+/g, ' ');
  }

  try {
    const statusPath = path.join(path.dirname(process.execPath), 'onnx-session-status.txt');
    await writeFile(statusPath, `${message}\n`, 'utf8');
  } finally {
    await session?.release();
  }
}

async function runOnnxSmokeTest() {
  const ort = require('onnxruntime-node');
  const session = await createScrfdSession(ort);

  try {
    const inputSize = 640;
    const inputShape = [1, 3, inputSize, inputSize];
    const input = new ort.Tensor('float32', new Float32Array(3 * inputSize * inputSize), inputShape);
    const inputName = session.inputNames[0];
    const outputs = await session.run({ [inputName]: input });
    const report = {
      electron: process.versions.electron,
      packaged: app.isPackaged,
      model: 'det_500m.onnx',
      input: { name: inputName, shape: inputShape },
      outputShapes: Object.fromEntries(Object.entries(outputs).map(([name, tensor]) => [name, tensor.dims])),
    };
    await new Promise((resolve, reject) => {
      process.stdout.write(`SCRFD smoke test ${JSON.stringify(report)}\n`, (error) => {
        if (error) reject(error);
        else resolve();
      });
    });
  } finally {
    await session.release();
  }
}

let server;
let mainWindow;
let arcFaceSession;

async function createFaceEmbedding(event, pixels) {
  if (event.sender !== mainWindow?.webContents || event.senderFrame !== event.sender.mainFrame) {
    throw new Error('Face comparison is available only in the app window.');
  }

  const size = 112;
  if (!(pixels instanceof Float32Array) || pixels.length !== 3 * size * size || !pixels.every(Number.isFinite)) {
    throw new Error('Expected a 112 × 112 RGB face tensor.');
  }

  const ort = require('onnxruntime-node');
  arcFaceSession ??= ort.InferenceSession.create(path.join(__dirname, 'models', 'w600k_r50.onnx'), {
    executionProviders: ['cpu'],
  }).catch((error) => {
    arcFaceSession = null;
    throw new Error(`Could not load the face embedding model: ${error.message}`);
  });
  const session = await arcFaceSession;
  const input = new ort.Tensor('float32', pixels, [1, 3, size, size]);
  const outputs = await session.run({ [session.inputNames[0]]: input });
  return Array.from(outputs[session.outputNames[0]].data);
}

app.whenReady().then(async () => {
  if (process.argv.includes('--verify-onnx-runtime')) {
    await runOnnxSmokeTest();
    app.exit(0);
    return;
  }

  if (app.isPackaged) await writePackagedOnnxStatus();

  ipcMain.handle('create-face-embedding', createFaceEmbedding);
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
