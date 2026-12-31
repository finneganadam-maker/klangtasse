// Runs the real bundled yt-dlp and ffmpeg against a throwaway local server, so
// the result does not depend on YouTube. Needs `npm run tools` first.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { startDownload } = require('../lib/download');

const run = promisify(execFile);
const isWin = process.platform === 'win32';
const bin = path.join(__dirname, '..', 'vendor', isWin ? 'win' : 'mac');
const tool = (name) => path.join(bin, isWin ? `${name}.exe` : name);
const SECONDS = 5;

let root;
let server;
let base;

before(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'klangtasse-test-'));
  const source = path.join(root, 'source.mp4');
  await run(tool('ffmpeg'), [
    '-v', 'error',
    '-f', 'lavfi', '-i', `testsrc=size=320x240:rate=25:duration=${SECONDS}`,
    '-f', 'lavfi', '-i', `sine=frequency=440:duration=${SECONDS}`,
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', source,
  ]);
  server = http.createServer((req, res) => {
    if (req.url === '/slow.mp4') {
      // Sends a little and then stalls, so a test can cancel halfway.
      res.writeHead(200, { 'Content-Type': 'video/mp4', 'Content-Length': 1e8 });
      return req.method === 'HEAD' ? res.end() : res.write(Buffer.alloc(1e6));
    }
    if (req.url === '/playlist.rss') {
      const items = ['one', 'two', 'three'].map((name) => `<item><title>${name}</title><link>${base}/${name}.mp4</link></item>`);
      res.writeHead(200, { 'Content-Type': 'application/rss+xml' });
      return res.end(`<?xml version="1.0"?><rss version="2.0"><channel><title>list</title>${items.join('')}</channel></rss>`);
    }
    if (!req.url.endsWith('.mp4')) return res.writeHead(404).end();
    res.writeHead(200, { 'Content-Type': 'video/mp4', 'Content-Length': fs.statSync(source).size });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(source).pipe(res);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => {
  server.closeAllConnections();
  server.close();
  fs.rmSync(root, { recursive: true, force: true });
});

function start(url, format, folder) {
  const events = [];
  const job = startDownload({
    ytdlp: tool('yt-dlp'), binDir: bin, tempRoot: path.join(root, 'temp'), url, format, folder, onEvent: (event) => events.push(event),
  });
  return { ...job, events };
}

async function download(url, format, folder) {
  const { finished, events } = start(url, format, folder);
  await finished;
  return { events, last: events.at(-1), file: events.at(-1).file };
}

async function inspect(file) {
  const { stdout } = await run(tool('ffprobe'), ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file]);
  const volume = await run(tool('ffmpeg'), ['-i', file, '-af', 'volumedetect', '-vn', '-f', 'null', '-']);
  const { streams, format } = JSON.parse(stdout);
  return {
    codecs: streams.map((stream) => stream.codec_name).sort(),
    seconds: Number(format.duration),
    loudness: Number(volume.stderr.match(/mean_volume: ([-\d.]+) dB/)[1]),
  };
}

async function assertGood(result, codecs) {
  assert.equal(result.last.type, 'done', result.last.detail);
  assert.equal(result.last.size, fs.statSync(result.file).size);
  const info = await inspect(result.file);
  assert.deepEqual(info.codecs, codecs);
  assert.ok(Math.abs(info.seconds - SECONDS) < 0.3, `duration ${info.seconds}`);
  assert.ok(info.loudness > -40, `silent file: ${info.loudness} dB`);
}

const CODECS = { wav: ['pcm_s16le'], mp3: ['mp3'], m4a: ['aac'], mp4: ['aac', 'h264'] };

test('downloads', { concurrency: true }, async (t) => {
  const cases = Object.entries(CODECS).map(([format, codecs]) =>
    t.test(`${format} is a playable file with sound`, async () => {
      const result = await download(`${base}/song.mp4`, format, path.join(root, format));
      await assertGood(result, codecs);
      assert.equal(path.extname(result.file), `.${format}`);
      assert.ok(result.events.some((event) => event.type === 'progress' && event.percent === 100));
    }));

  cases.push(t.test('folder and title with umlauts and spaces', async () => {
    const folder = path.join(root, 'Müsik für Väter');
    const result = await download(`${base}/${encodeURIComponent('Küche & Bäss')}.mp4`, 'wav', folder);
    await assertGood(result, CODECS.wav);
    assert.equal(path.dirname(result.file), folder);
    assert.match(path.basename(result.file).normalize('NFC'), /Küche & Bäss/);
  }));

  cases.push(t.test('a missing file reports an error', async () => {
    const result = await download(`${base}/missing`, 'mp3', path.join(root, 'missing'));
    assert.equal(result.last.type, 'failed');
    assert.match(result.last.message, /gibt es nicht mehr/);
    assert.match(result.last.detail, /404/);
  }));

  cases.push(t.test('a later download keeps the earlier file of the same song', async () => {
    const folder = path.join(root, 'later');
    const video = await download(`${base}/later.mp4`, 'mp4', folder);
    const audio = await download(`${base}/later.mp4`, 'mp3', folder);
    await assertGood(video, CODECS.mp4);
    await assertGood(audio, CODECS.mp3);
  }));

  cases.push(t.test('cancelling leaves no files behind', async () => {
    const folder = path.join(root, 'cancelled');
    const job = start(`${base}/slow.mp4`, 'wav', folder);
    while (!job.events.some((event) => event.type === 'progress')) await new Promise((resolve) => setTimeout(resolve, 50));
    job.cancel();
    await job.finished;
    assert.deepEqual(fs.readdirSync(folder), []);
    assert.ok(!job.events.some((event) => event.type === 'done' || event.type === 'failed'));
  }));

  cases.push(t.test('a playlist link delivers exactly its first song', async () => {
    const folder = path.join(root, 'playlist');
    const result = await download(`${base}/playlist.rss`, 'mp3', folder);
    await assertGood(result, CODECS.mp3);
    assert.equal(result.events.filter((event) => event.type === 'title').length, 1);
    assert.equal(fs.readdirSync(folder).length, 1);
  }));

  cases.push(t.test('the same download twice keeps both files', async () => {
    const folder = path.join(root, 'twice');
    fs.mkdirSync(folder);
    fs.writeFileSync(path.join(folder, 'twice [twice].mp3'), 'mine');
    const result = await download(`${base}/twice.mp4`, 'mp3', folder);
    await assertGood(result, CODECS.mp3);
    assert.equal(path.basename(result.file), 'twice [twice] (2).mp3');
    assert.equal(fs.readFileSync(path.join(folder, 'twice [twice].mp3'), 'utf8'), 'mine');
  }));

  cases.push(t.test('a drive root works as folder', async (t) => {
    const folder = path.join(root, 'drive');
    fs.mkdirSync(folder);
    const { mkdirSync } = fs;
    // Windows answers EPERM when asked to create an existing drive root.
    t.mock.method(fs, 'mkdirSync', (dir, options) => {
      if (dir === folder) throw Object.assign(new Error('EPERM'), { code: 'EPERM' });
      return mkdirSync(dir, options);
    });
    await assertGood(await download(`${base}/drive.mp4`, 'mp3', folder), CODECS.mp3);
  }));

  cases.push(t.test('an unreachable folder is reported before downloading', () => {
    const blocked = path.join(root, 'source.mp4', 'folder');
    assert.throws(() => start(`${base}/song.mp4`, 'mp3', blocked), /ist nicht erreichbar/);
  }));

  cases.push(t.test('the same song in every format at the same time', async () => {
    const folder = path.join(root, 'same');
    const formats = Object.keys(CODECS);
    const results = await Promise.all(formats.map((format) => download(`${base}/same.mp4`, format, folder)));
    for (const [i, format] of formats.entries()) await assertGood(results[i], CODECS[format]);
    assert.deepEqual(fs.readdirSync(folder).map((name) => path.extname(name)).sort(), ['.m4a', '.mp3', '.mp4', '.wav']);
  }));
  await Promise.all(cases);
  assert.deepEqual(fs.readdirSync(path.join(root, 'temp')), []);
});
