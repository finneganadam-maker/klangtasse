const { app, BrowserWindow, clipboard, dialog, ipcMain, nativeTheme, screen, shell } = require('electron');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { startDownload, stop } = require('./lib/download');
const { folderLabel } = require('./lib/folder');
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
    return path.join(app.getPath('music'), 'Papa Fini');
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

const folderInfo = () => ({ path: folder, label: folderLabel(folder, app.getPath('music')) });

ipcMain.handle('get-folder', folderInfo);

ipcMain.handle('choose-folder', async () => {
  const result = await dialog.showOpenDialog(window, { defaultPath: folder, properties: ['openDirectory', 'createDirectory'] });
  if (!result.canceled) {
    folder = result.filePaths[0];
    fs.writeFileSync(settingsFile, JSON.stringify({ folder }));
  }
  return folderInfo();
});

ipcMain.handle('start', (_event, { id, text, format }) => {
  const url = parseUrl(text);
  if (!url || !Object.hasOwn(FORMATS, format)) return false;
  download(id, url, format);
  return true;
});

ipcMain.handle('cancel', (_event, id) => running.get(id)?.cancel());

ipcMain.handle('show-file', (_event, file) => shell.showItemInFolder(file));

ipcMain.handle('paste', () => clipboard.readText());

// Lets a finished song be dragged out of the window, for example into Ableton.
ipcMain.on('drag-file', (event, file) => {
  event.sender.startDrag({ file, icon: path.join(__dirname, 'ui', 'images', 'drag.png') });
});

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
  // The design is light only, so the title bar must not turn dark.
  nativeTheme.themeSource = 'light';
  window = new BrowserWindow({
    width: 960,
    // Small Windows laptops have less than 720 pixels left above the taskbar.
    height: Math.min(720, screen.getPrimaryDisplay().workAreaSize.height - 40),
    useContentSize: true,
    minWidth: 640,
    minHeight: 480,
    backgroundColor: '#F8F3EA',
    autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js') },
  });
  window.loadFile(path.join(__dirname, 'ui', 'index.html'));
});

app.on('window-all-closed', () => app.quit());
app.on('will-quit', () => {
  for (const job of running.values()) job.cancel();
});
