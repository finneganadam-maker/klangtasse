// Clicks through the packaged app like a user and downloads from real YouTube
// (a Creative Commons film). Needs `npm run build:mac` first and a network.
// Only the two system windows (folder dialog, Finder) are replaced by stubs.
const assert = require('node:assert/strict');
const { spawn, execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const appRoot = path.join(__dirname, '..', 'dist', 'mac-arm64', 'Songlader.app', 'Contents');
const FILM = 'https://www.youtube.com/watch?v=SkVqJ1SGeL0';
const FILM_SECONDS = 150;
const CODECS = { wav: 'pcm_s16le', mp3: 'mp3', m4a: 'aac', mp4: 'aac,h264' };

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'songlader-e2e-'));
const profile = path.join(root, 'profile');
const target = path.join(root, 'Müsik für Ableton');
const started = Date.now();
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const pass = (text) => console.log(`✔ ${((Date.now() - started) / 1000).toFixed(0)}s ${text}`);
let app;
let sockets = [];

async function until(what, check, seconds = 60) {
  for (const end = Date.now() + seconds * 1000; Date.now() < end; await sleep(200)) {
    const value = await check();
    if (value) return value;
  }
  throw new Error(`Timed out: ${what}`);
}

async function connect(port, type) {
  const target = await until(`debugger ${port}`, async () => {
    const list = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).catch(() => []);
    return list.find((entry) => entry.type === type);
  }, 20);
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve) => { socket.onopen = resolve; });
  sockets.push(socket);
  const pending = new Map();
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    pending.get(message.id)?.(message.result);
  };
  let id = 0;
  return async (expression) => {
    const result = await new Promise((resolve) => {
      pending.set(++id, resolve);
      socket.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true, includeCommandLineAPI: true } }));
    });
    if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
    return result.result.value;
  };
}

async function launch() {
  app = spawn(path.join(appRoot, 'MacOS', 'Songlader'), ['--remote-debugging-port=9333', '--inspect=9334', `--user-data-dir=${profile}`], { stdio: 'ignore' });
  app.closed = new Promise((resolve) => app.on('exit', resolve));
  const ui = await connect(9333, 'page');
  await until('window ready', () => ui(`document.querySelector('#folder')?.textContent`), 10);
  return ui;
}

async function quit() {
  // An attached debugger keeps the app from exiting.
  for (const socket of sockets) socket.close();
  sockets = [];
  app.kill();
  await app.closed;
}

async function main() {
  let ui = await launch();
  const jobs = () => ui(`[...document.querySelectorAll('#jobs li')].map((li) => ({ title: li.querySelector('.title').textContent, status: li.querySelector('.status').textContent, button: li.querySelector('button')?.textContent }))`);
  const submit = (link, format) => ui(`document.querySelector('#url').value = ${JSON.stringify(link)}; document.querySelector('input[value=${format}]').click(); document.querySelector('.primary').click()`);

  assert.equal(await ui(`document.querySelector('#folder').textContent`), path.join(os.homedir(), 'Music', 'Songlader'));
  pass('first start suggests the music folder');

  const native = await connect(9334, 'node');
  await native(`{
    const { dialog, shell } = process.mainModule.require('electron');
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [${JSON.stringify(target)}] });
    shell.showItemInFolder = (file) => { globalThis.shownFile = file; };
  }`);
  await ui(`document.querySelector('#choose').click()`);
  await until('new folder shown', async () => (await ui(`document.querySelector('#folder').textContent`)) === target, 5);
  pass('folder can be changed');

  for (const link of ['', 'kein link', 'file:///etc/passwd']) {
    await submit(link, 'wav');
    await until('link error', async () => (await ui(`!document.querySelector('#url-error').hidden`)) && (await jobs()).length === 0, 5);
  }
  pass('empty and invalid links are rejected');

  // Newest job is listed first.
  await submit(FILM, 'mp4');
  await until('progress', async () => /\d % geladen/.test((await jobs())[0].status));
  await ui(`document.querySelector('#jobs button').click()`);
  await until('cancelled', async () => (await jobs())[0].status === 'Abgebrochen', 5);
  await until('temp folder empty', () => fs.readdirSync(path.join(profile, 'temp')).length === 0, 10);
  assert.deepEqual(fs.readdirSync(target), []);
  pass('cancel stops the download and leaves nothing behind');

  for (const format of Object.keys(CODECS)) await submit(FILM, format);
  await submit('https://www.youtube.com/watch?v=aaaaaaaaaaa', 'mp3');
  await until('all jobs ended', async () => (await jobs()).every((job) => /^(Fertig|Abgebrochen|Download fehl)/.test(job.status)), 90);
  const list = await jobs();
  assert.match(list[0].status, /^Download fehlgeschlagen\. .*unavailable/);
  pass('unavailable video shows an error');

  for (const [i, format] of Object.keys(CODECS).reverse().entries()) {
    assert.equal(list[i + 1].status, `Fertig als ${format.toUpperCase()}`);
    const file = fs.readdirSync(target).find((name) => name.endsWith(`.${format}`));
    const info = JSON.parse(execFileSync(path.join(appRoot, 'Resources', 'bin', 'ffprobe'), ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', path.join(target, file)]));
    assert.equal(info.streams.map((stream) => stream.codec_name).sort().join(), CODECS[format]);
    assert.ok(Math.abs(info.format.duration - FILM_SECONDS) < 2, `${format}: ${info.format.duration}s`);
    pass(`${format.toUpperCase()} downloaded: ${CODECS[format]}, ${Math.round(info.format.duration)}s, ${(info.format.size / 1e6).toFixed(1)} MB`);
  }
  assert.equal(fs.readdirSync(target).length, 4);

  await ui(`[...document.querySelectorAll('#jobs button')].find((button) => button.textContent === 'Im Ordner zeigen').click()`);
  const shown = await until('file shown', () => native('globalThis.shownFile'), 5);
  assert.ok(fs.existsSync(shown));
  pass('"Im Ordner zeigen" points at the finished file');

  await quit();
  fs.writeFileSync(path.join(profile, 'bin', 'yt-dlp'), 'damaged');
  ui = await launch();
  assert.equal(await ui(`document.querySelector('#folder').textContent`), target);
  pass('chosen folder is remembered after a restart');

  await submit(FILM, 'mp3');
  await until('download after repair', async () => /^(Fertig|Download fehl)/.test((await jobs())[0].status));
  assert.equal((await jobs())[0].status, 'Fertig als MP3');
  pass('a damaged yt-dlp repairs itself');
}

main()
  .catch((error) => {
    console.error('✖', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await quit();
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  });
