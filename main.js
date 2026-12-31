const { app, BrowserWindow, dialog, ipcMain, shell } = require('electron');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { startDownload, stop } = require('./lib/download');
const { FORMATS, parseUrl } = require('./lib/ytdlp');

const isWin = process.platform === 'win32';
const exe = (name) => (isWin ? `${name}.exe` : name);
const bundledBin = app.isPackaged
  ? path.join(process.resourcesPath, 'bin')
  : path.join(__dirname, 'vendor', isWin ? 'win' : 'mac');

const userData = app.getPath('userData');
const ytdlp = path.join(userData, 'bin', exe('yt-dlp'));
const tempRoot = path.join(userData, 'temp');
const settingsFile = path.join(userData, 'settings.json');

const running = new Map();
let window;
let folder;
let toolsReady;

function loadFolder() {
  try {
    return JSON.parse(fs.readFileSync(settingsFile, 'utf8')).folder;
  } catch {
    return path.join(app.getPath('music'), 'Songlader');
  }
}

function runYtdlp(args) {
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(ytdlp, ['--ignore-config', ...args], { stdio: 'ignore', windowsHide: true, detached: !isWin });
    } catch {
      // Node throws here if the file is damaged or blocked.
      return resolve(false);
    }
    const timer = setTimeout(() => stop(child), 120000);
    const finish = (ok) => {
      clearTimeout(timer);
      resolve(ok);
    };
    child.on('error', () => finish(false));
    child.on('close', (code) => finish(code === 0));
  });
}

async function installYtdlp() {
  await fs.promises.mkdir(path.dirname(ytdlp), { recursive: true });
  await fs.promises.rm(ytdlp, { force: true });
  await fs.promises.copyFile(path.join(bundledBin, exe('yt-dlp')), ytdlp);
  await fs.promises.chmod(ytdlp, 0o755);
}

// YouTube changes often, so yt-dlp must be able to update itself. That needs a
// writable copy outside the (signed, possibly read-only) app bundle.
async function prepareYtdlp() {
  if (!fs.existsSync(ytdlp)) await installYtdlp();
  if (await runYtdlp(['-U'])) return;
  // Offline is fine, a damaged copy is not.
  if (!(await runYtdlp(['--version']))) await installYtdlp();
}

async function download(id, url, format) {
  const send = (event) => {
    if (!window.isDestroyed()) window.webContents.send('download-event', { id, ...event });
  };
  const job = { cancel: () => running.delete(id) };
  running.set(id, job);
  try {
    await toolsReady.catch((error) => {
      throw new Error(`yt-dlp lässt sich nicht einrichten. Vielleicht blockiert es der Virenscanner. (${error.message})`);
    });
    if (!running.has(id)) return;
    const started = startDownload({ ytdlp, binDir: bundledBin, tempRoot, url, format, folder, onEvent: send });
    job.cancel = started.cancel;
    await started.finished;
  } catch (error) {
    send({ type: 'failed', message: error.message });
  }
  running.delete(id);
}

ipcMain.handle('get-folder', () => folder);

ipcMain.handle('choose-folder', async () => {
  const result = await dialog.showOpenDialog(window, { defaultPath: folder, properties: ['openDirectory', 'createDirectory'] });
  if (!result.canceled) {
    folder = result.filePaths[0];
    fs.writeFileSync(settingsFile, JSON.stringify({ folder }));
  }
  return folder;
});

ipcMain.handle('start', (_event, { id, text, format }) => {
  const url = parseUrl(text);
  if (!url || !Object.hasOwn(FORMATS, format)) return false;
  download(id, url, format);
  return true;
});

ipcMain.handle('cancel', (_event, id) => running.get(id)?.cancel());

ipcMain.handle('show-file', (_event, file) => shell.showItemInFolder(file));

// A second copy would clear the temp folder and update yt-dlp under the first one.
if (!app.requestSingleInstanceLock()) app.exit();
app.on('second-instance', () => {
  if (window?.isMinimized()) window.restore();
  window?.focus();
});

app.whenReady().then(() => {
  folder = loadFolder();
  toolsReady = prepareYtdlp();
  // download() reports the problem; without a download nobody needs to hear it.
  toolsReady.catch(() => {});
  try {
    // Left over if the app was closed during a download.
    fs.rmSync(tempRoot, { recursive: true, force: true });
  } catch {
    // Still in use by a process that is shutting down. The next start removes it.
  }
  window = new BrowserWindow({
    width: 720,
    height: 640,
    minWidth: 480,
    minHeight: 480,
    backgroundColor: '#1f1f1f',
    autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js') },
  });
  window.loadFile(path.join(__dirname, 'ui', 'index.html'));
});

app.on('window-all-closed', () => app.quit());
app.on('will-quit', () => {
  for (const job of running.values()) job.cancel();
});
