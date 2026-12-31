const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const readline = require('node:readline');
const { buildArgs, parseLine, explain } = require('./ytdlp');

const isWin = process.platform === 'win32';
const exe = (name) => (isWin ? `${name}.exe` : name);

function stop(child) {
  if (!child.pid || child.exitCode !== null || child.signalCode !== null) return;
  // yt-dlp starts helper processes, so end the whole group and not just the parent.
  if (isWin) spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true });
  else process.kill(-child.pid, 'SIGTERM');
}

// Never replaces an existing file: Windows refuses that while another program has it open.
function freePath(folder, name) {
  const { name: stem, ext } = path.parse(name);
  let target = path.join(folder, name);
  for (let n = 2; fs.existsSync(target); n++) target = path.join(folder, `${stem} (${n})${ext}`);
  return target;
}

async function moveInto(folder, file) {
  const target = freePath(folder, path.basename(file));
  try {
    await fs.promises.rename(file, target);
  } catch (error) {
    if (error.code !== 'EXDEV') throw error;
    // The chosen folder is on another drive.
    await fs.promises.copyFile(file, target);
  }
  return target;
}

// Each download works in its own temp folder. In a shared folder yt-dlp takes an
// earlier download of the same song for its own source file and deletes it.
function startDownload({ ytdlp, binDir, tempRoot, url, format, folder, onEvent }) {
  try {
    // Windows refuses to create a drive root such as E:\ even though it exists.
    if (!fs.existsSync(folder)) fs.mkdirSync(folder, { recursive: true });
  } catch (error) {
    throw new Error(`Der Ordner ${folder} ist nicht erreichbar (${error.code}). Wähle einen anderen Ordner.`);
  }
  fs.mkdirSync(tempRoot, { recursive: true });
  const tempDir = fs.mkdtempSync(path.join(tempRoot, 'job-'));
  const args = buildArgs({ url, format, folder: tempDir, ffmpegDir: binDir, denoPath: path.join(binDir, exe('deno')) });
  const child = spawn(ytdlp, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, detached: !isWin });

  let cancelled = false;
  let file;
  let error;
  const onLine = (line) => {
    const event = parseLine(line);
    if (!event || cancelled) return;
    if (event.type === 'file') file = event.file;
    else if (event.type === 'error') error = event.message;
    else onEvent(event);
  };
  readline.createInterface({ input: child.stdout }).on('line', onLine);
  readline.createInterface({ input: child.stderr }).on('line', onLine);
  child.on('error', (err) => {
    error = err.message;
  });

  const finished = new Promise((resolve) => child.on('close', resolve)).then(async (code) => {
    let result;
    try {
      if (code !== 0 || !file) throw new Error(error || `yt-dlp wurde mit Code ${code} beendet.`);
      if (!cancelled) {
        const target = await moveInto(folder, file);
        result = { type: 'done', file: target, size: (await fs.promises.stat(target)).size };
      }
    } catch (err) {
      result = { type: 'failed', message: explain(err), detail: err.message };
    }
    await fs.promises.rm(tempDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {});
    if (!cancelled) onEvent(result);
  });

  return {
    finished,
    cancel() {
      cancelled = true;
      stop(child);
    },
  };
}

module.exports = { startDownload, stop };
