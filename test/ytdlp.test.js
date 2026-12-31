const test = require('node:test');
const assert = require('node:assert/strict');
const { parseUrl, buildArgs, parseLine, explain } = require('../lib/ytdlp');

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

test('explain turns yt-dlp errors into plain German', () => {
  const cases = {
    '[youtube] aaaaaaaaaaa: Video unavailable': /nicht mehr/,
    "[youtube] x: Private video. Sign in if you've been granted access to this video. Use --cookies-from-browser": /privat/,
    '[youtube] x: Sign in to confirm you’re not a bot. Use --cookies-from-browser': /Anmeldung/,
    'Unsupported URL: https://example.com/': /findet die App keinen Song/,
    '[youtube] x: Unable to download API page: Failed to resolve \'www.youtube.com\'': /Internet/,
    'ENOSPC: no space left on device, copyfile': /kein Platz/,
    '[youtube] x: Requested format is not available. Use --list-formats for a list of available formats': /^Das hat nicht geklappt/,
    '[DRM] The requested site is known to use DRM protection. It will NOT be supported.': /kopiergeschützt/,
    "[youtube] x: Video unavailable. This content isn't available, try again later.": /später/,
    '[youtube] x: The uploader has not made this video available in your country': /in deinem Land/,
    "[youtube] x: Join this channel to get access to members-only content": /Anmeldung/,
    'something new': /^Das hat nicht geklappt/,
  };
  for (const [message, expected] of Object.entries(cases)) assert.match(explain({ message }), expected, message);
  assert.match(explain({ code: 'ENOENT', message: "ENOENT: no such file, rename 'Private Dancer.mp3'" }), /nicht im Ordner speichern/);
});
