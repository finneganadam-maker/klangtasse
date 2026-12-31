// Clicks through the packaged app like a user and downloads from real YouTube
// (a Creative Commons film). Needs `npm run build:mac` first and a network.
// Folder dialog, Finder, clipboard and the system's drag are replaced by stubs.
// SCREENSHOTS=<folder> also saves a picture of every page.
// CODE=<access code> also types in the real code; without it the test skips that step.
const assert = require('node:assert/strict');
const { spawn, execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const appRoot = path.join(__dirname, '..', 'dist', 'mac-arm64', 'Klangtasse.app', 'Contents');
const FILM = 'https://www.youtube.com/watch?v=SkVqJ1SGeL0';
const FILM_SECONDS = 150;
const CODECS = { wav: 'pcm_s16le', mp3: 'mp3', m4a: 'aac', mp4: 'aac,h264' };

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'klangtasse-e2e-'));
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
  const send = (method, params) => new Promise((resolve) => {
    pending.set(++id, resolve);
    socket.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async (expression) => {
    const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, includeCommandLineAPI: true });
    if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
    return result.result.value;
  };
  return Object.assign(evaluate, { send });
}

async function launch() {
  app = spawn(path.join(appRoot, 'MacOS', 'Klangtasse'), ['--remote-debugging-port=9333', '--inspect=9334', `--user-data-dir=${profile}`], { stdio: 'ignore' });
  app.closed = new Promise((resolve) => app.on('exit', resolve));
  const ui = await connect(9333, 'page');
  await until('window ready', () => ui(`Boolean(document.querySelector('.forms form:not([hidden])'))`), 10);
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
  // Fills in the form that is visible on the page "Wer bist du?".
  const fillIn = (...values) => ui(`{
    const form = document.querySelector('.forms form:not([hidden])');
    ${JSON.stringify(values)}.forEach((value, i) => { form.querySelectorAll('input')[i].value = value; });
    form.querySelector('button').click();
  }`);
  const error = () => ui(`document.querySelector('#profile-error').checkVisibility() && document.querySelector('#profile-error').textContent`);
  const visible = (selector) => ui(`Boolean(document.querySelector(${JSON.stringify(selector)})?.checkVisibility())`);

  await fillIn('wrong code');
  await until('wrong code', async () => (await error()) === 'Der Code stimmt nicht.', 5);
  assert.equal(await visible('nav'), false);
  assert.equal(await ui(`klangtasse.start({ id: 'x', text: '${FILM}', format: 'mp3' })`), false);
  pass('without the access code the app stays locked');

  // Without the code the test notes the unlocked state the way the app does.
  const locked = await connect(9334, 'node');
  const { hash } = JSON.parse(await locked(`{ const { app } = process.mainModule.require('electron'); process.mainModule.require('fs').readFileSync(app.getAppPath() + '/access.json', 'utf8') }`));
  if (process.env.CODE) {
    await fillIn(process.env.CODE);
    await until('code accepted', () => visible('#profile-form'), 5);
    assert.equal(JSON.parse(fs.readFileSync(path.join(profile, 'settings.json'), 'utf8')).access, hash);
    pass('the right code opens the app');
  } else {
    await quit();
    fs.writeFileSync(path.join(profile, 'settings.json'), JSON.stringify({ access: hash }));
    ui = await launch();
  }
  await fillIn('Papa', 'abc');
  await until('short password', async () => /mindestens 4/.test(await error()), 5);
  await fillIn('Papa', 'kaffee');
  await until('profile open', () => visible('#laden'), 5);
  assert.equal(await ui(`document.querySelector('#name').textContent`), 'Papa');
  pass('a profile needs a name and a password');
  const jobs = () => ui(`[...document.querySelectorAll('#jobs li')].map((li) => ({ title: li.querySelector('.title').textContent, status: li.querySelector('.status').textContent, button: li.querySelector('button')?.textContent }))`);
  const folder = () => ui(`document.querySelector('#folder').title`);
  const click = (selector) => ui(`document.querySelector(${JSON.stringify(selector)}).click()`);
  const box = (selector) => ui(`{ const b = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); [b.x, b.y, b.width, b.height].map(Math.round) }`);
  const rows = () => ui(`[...document.querySelectorAll('#recent li')].map((li) => li.querySelector('.size').textContent)`);
  const openProfile = async (number, password) => {
    await click('[data-page=profil]');
    await click(`#profiles li:nth-child(${number}) button`);
    await fillIn(password);
    await until('profile open', () => visible('#laden'), 5);
  };
  const submit = (link, format) => ui(`document.querySelector('#url').value = ${JSON.stringify(link)}; document.querySelector('input[value=${format}]').click(); document.querySelector('.primary').click()`);

  assert.equal(await folder(), path.join(os.homedir(), 'Music', 'Klangtasse', 'Papa'));
  assert.equal(await ui(`document.querySelector('#folder').textContent`), 'Musik / Klangtasse / Papa');
  pass('first start suggests the music folder');

  const native = await connect(9334, 'node');
  await native(`{
    const { dialog, shell, clipboard, BrowserWindow } = process.mainModule.require('electron');
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [${JSON.stringify(target)}] });
    shell.showItemInFolder = (file) => { globalThis.shownFile = file; };
    clipboard.readText = async () => ' ${FILM}\\n';
    BrowserWindow.getAllWindows()[0].webContents.startDrag = (item) => { globalThis.dragged = item; };
  }`);
  const shot = async (name) => {
    if (!process.env.SCREENSHOTS) return;
    // Draws a fresh picture even if other windows cover the app.
    const { data } = await ui.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(process.env.SCREENSHOTS, `${name}.png`), Buffer.from(data, 'base64'));
  };

  // Sizes from the design in Paper.
  assert.equal(await ui(`document.fonts.ready.then(() => [...document.fonts].filter((font) => font.status === 'loaded').length >= 2)`), true);
  assert.deepEqual(await box('aside').then((b) => b[2]), 112);
  assert.deepEqual(await box('.logo'), [16, 24, 80, 66]);
  assert.deepEqual(await box('nav [data-page=laden]'), [16, 122, 80, 72]);
  assert.deepEqual(await box('nav [data-page=zuletzt]'), [16, 202, 80, 72]);
  assert.deepEqual((await box('.field')).slice(2), [720, 56]);
  assert.deepEqual((await box('.primary')).slice(2), [288, 56]);
  await shot('1-start');
  pass('fonts are loaded and sizes match the design');

  await click('[data-page=zuletzt]');
  assert.equal(await ui(`document.querySelector('.empty').checkVisibility() && !document.querySelector('.below').checkVisibility() && !document.querySelector('#laden').checkVisibility()`), true);
  await shot('2-zuletzt-leer');
  await click('[data-page=hilfe]');
  assert.equal(await ui(`document.querySelector('nav [aria-current]').dataset.page`), 'hilfe');
  await shot('3-hilfe');
  await click('[data-page=laden]');
  pass('pages switch, "Zuletzt" starts empty');

  await click('#paste');
  await until('link pasted', async () => (await ui(`document.querySelector('#url').value`)) === FILM, 5);
  pass('"Einfügen" fills in the copied link');
  await ui(`document.querySelector('#choose').click()`);
  await until('new folder shown', async () => (await folder()) === target, 5);
  pass('folder can be changed');

  for (const link of ['', 'kein link', 'file:///etc/passwd']) {
    await submit(link, 'wav');
    await until('link error', async () => (await ui(`!document.querySelector('#url-error').hidden`)) && (await jobs()).length === 0, 5);
  }
  await shot('4-ungueltig');
  pass('empty and invalid links are rejected');

  // Newest job is listed first.
  await submit(FILM, 'mp4');
  await until('progress', async () => /\d % geladen/.test((await jobs())[0].status));
  await shot('5-laedt');
  await click('[data-page=zuletzt]');
  assert.match((await rows()).join(), /^\d+ %$/);
  assert.equal(await ui(`document.querySelector('.empty').checkVisibility() || document.querySelector('.below').checkVisibility() || document.querySelector('#recent li').draggable`), false);
  await shot('5-zuletzt-laedt');
  pass('"Zuletzt" shows a running download');

  await ui(`document.querySelector('#url').value = 'https://example.com/papa'`);
  await click('[data-page=profil]');
  await click('#profiles li:last-child button');
  await fillIn('Mia', 'gitarre');
  await until('second profile', async () => (await ui(`document.querySelector('#name').textContent`)) === 'Mia', 5);
  assert.deepEqual([await jobs(), await rows()], [[], []]);
  assert.equal(await ui(`document.querySelector('#url').value`), '');
  assert.match(await folder(), /Klangtasse\/Mia$/);
  await click('[data-page=profil]');
  await click('#profiles button');
  await fillIn('gitarre');
  await until('wrong password', async () => (await error()) === 'Das Passwort stimmt nicht.', 5);
  assert.equal(await ui(`document.querySelector('#name').textContent`), 'Mia');
  await fillIn('kaffee');
  await until('first profile again', async () => (await jobs()).length === 1, 5);
  assert.match((await rows()).join(), /^\d+ %$/);
  assert.equal(await folder(), target);
  pass('profiles are separate, need their password and keep running downloads');
  await click('[data-page=laden]');
  await click('#jobs button');
  await until('cancelled', async () => (await jobs())[0].status === 'Abgebrochen', 5);
  assert.deepEqual(await rows(), []);
  await until('temp folder empty', () => fs.readdirSync(path.join(profile, 'temp')).length === 0, 10);
  assert.deepEqual(fs.readdirSync(target), []);
  pass('cancel stops the download and leaves nothing behind');

  for (const format of Object.keys(CODECS)) await submit(FILM, format);
  await submit('https://www.youtube.com/watch?v=aaaaaaaaaaa', 'mp3');
  // Stays on this page: songs have to appear and finish here live.
  await click('[data-page=zuletzt]');
  await until('all jobs ended', async () => (await jobs()).every((job) => /^(Fertig|Abgebrochen|Dieses Video)/.test(job.status)), 90);
  const list = await jobs();
  assert.equal(list[0].status, 'Dieses Video gibt es nicht mehr oder es ist privat.');
  assert.equal(list[0].button, 'Nochmal versuchen');
  await shot('7-zuletzt');
  await click('[data-page=laden]');
  await shot('6-fertig');
  pass('unavailable video shows an error in German');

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

  await click('[data-page=zuletzt]');
  const recent = await ui(`[...document.querySelectorAll('#recent li')].map((li) => [...li.children].slice(1).map((cell) => cell.textContent))`);
  assert.equal(await ui(`[...document.querySelectorAll('#recent h2')].map((day) => day.textContent).join()`), 'Heute');
  assert.match(await ui(`document.querySelector('#recent time').textContent`), /^\d\d:\d\d$/);
  assert.deepEqual(recent.map((row) => row[1]).sort(), ['M4A', 'MP3', 'MP4', 'WAV']);
  for (const [title, , size] of recent) assert.ok(/Caminandes/.test(title) && /^[1-9]\d* MB$/.test(size), `${title}: ${size}`);
  await ui(`document.querySelector('#recent li').dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true }))`);
  const dragged = await until('drag started', () => native('globalThis.dragged'), 5);
  assert.ok(fs.existsSync(dragged.file));
  assert.equal(await native(`process.mainModule.require('electron').nativeImage.createFromPath(globalThis.dragged.icon).isEmpty()`), false);
  pass('"Zuletzt" lists all songs and hands the file to the drag');

  await click('[data-page=laden]');
  const before = (await jobs()).length;
  await ui(`[...document.querySelectorAll('#jobs li')].find((li) => li.querySelector('.status').textContent === 'Abgebrochen').querySelector('button').click()`);
  await until('focus on the new download', () => ui(`document.activeElement === document.querySelector('#jobs button') && document.activeElement.textContent === 'Abbrechen'`), 5);
  await openProfile(2, 'gitarre');
  await until('retry finished', () => fs.readdirSync(target).length === 5 && fs.readdirSync(path.join(profile, 'temp')).length === 0, 90);
  assert.deepEqual([await jobs(), await rows()], [[], []]);
  await openProfile(1, 'kaffee');
  await until('song in the right history', async () => (await jobs())[0].status === 'Fertig als MP4' && (await rows()).length === 5, 5);
  assert.equal((await jobs()).length, before);
  assert.equal(fs.readdirSync(target).length, 5);
  pass('"Nochmal versuchen" loads a cancelled song and keeps the focus');
  pass('a song that ends after a switch belongs to the profile that started it');

  await quit();
  fs.writeFileSync(path.join(profile, 'bin', 'yt-dlp'), 'damaged');
  ui = await launch();
  assert.equal(await visible('nav'), false);
  await fillIn('kaffee');
  await until('history is back', async () => (await rows()).length === 5, 5);
  assert.equal(await folder(), target);
  assert.deepEqual(await jobs(), []);
  pass('after a restart the password is needed, folder and history are back');

  const mp3 = fs.readdirSync(target).find((name) => name.endsWith('.mp3'));
  fs.rmSync(path.join(target, mp3));
  await ui(`window.dispatchEvent(new Event('focus'))`);
  await click('[data-page=zuletzt]');
  await until('missing song', () => ui(`document.querySelectorAll('#recent .missing').length === 1`), 5);
  await shot('8-verlauf');
  await click('#recent .missing button');

  await until('download after repair', async () => /^(Fertig|Das hat|Dieses)/.test((await jobs())[0]?.status));
  assert.equal((await jobs())[0].status, 'Fertig als MP3');
  pass('a damaged yt-dlp repairs itself');
  await until('history updated', () => ui(`document.querySelectorAll('#recent li').length === 5 && !document.querySelector('#recent .missing')`), 5);
  assert.ok(fs.existsSync(path.join(target, mp3)));
  pass('a deleted song can be loaded again from the history');

  await click('[data-page=zuletzt]');
  await click('#clear');
  await click('#clear');
  await sleep(800);
  assert.equal((await rows()).length, 5);
  await click('#clear');
  await until('history empty', async () => (await rows()).length === 0, 5);
  assert.equal(fs.readdirSync(target).length, 5);
  pass('clearing the history asks first and keeps the songs');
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
