const test = require('node:test');
const assert = require('node:assert/strict');
const { parseUrl, buildArgs, parseLine } = require('../lib/ytdlp');

test('parseUrl accepts web links only', () => {
  assert.equal(parseUrl(' https://example.com/a?b=c '), 'https://example.com/a?b=c');
  for (const bad of ['', 'song', '--exec=ls', 'file:///etc/passwd', 'javascript:alert(1)']) assert.equal(parseUrl(bad), null);
});

test('buildArgs keeps the link behind the option terminator', () => {
  const args = buildArgs({ url: 'https://example.com/', format: 'wav', folder: '/music', ffmpegDir: '/bin', denoPath: '/bin/deno' });
  assert.deepEqual(args.slice(-2), ['--', 'https://example.com/']);
  assert.equal(args[args.indexOf('--audio-format') + 1], 'wav');
});

test('parseLine reads the markers yt-dlp prints', () => {
  assert.deepEqual(parseLine('@progress  42.5%'), { type: 'progress', percent: 42.5 });
  assert.deepEqual(parseLine('@title Küche @ Home'), { type: 'title', title: 'Küche @ Home' });
  assert.deepEqual(parseLine('@file C:\\Musik\\a.wav'), { type: 'file', file: 'C:\\Musik\\a.wav' });
  assert.deepEqual(parseLine('ERROR: [youtube] x: Private video'), { type: 'error', message: '[youtube] x: Private video' });
  assert.equal(parseLine('[debug] whatever'), null);
});
