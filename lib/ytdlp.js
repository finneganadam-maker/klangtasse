const FORMATS = {
  wav: ['-f', 'ba/b', '-x', '--audio-format', 'wav'],
  mp3: ['-f', 'ba/b', '-x', '--audio-format', 'mp3', '--audio-quality', '320K'],
  // Prefer an AAC source so the audio is copied instead of re-encoded.
  m4a: ['-f', 'ba[ext=m4a]/ba/b', '-x', '--audio-format', 'm4a'],
  // H.264 + AAC plays everywhere, including Ableton's video track.
  mp4: ['-S', 'vcodec:h264,lang,quality,res,fps,hdr:12,acodec:aac', '--merge-output-format', 'mp4', '--remux-video', 'mp4'],
};

function parseUrl(text) {
  let url;
  try {
    url = new URL(String(text).trim());
  } catch {
    return null;
  }
  return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
}

function buildArgs({ url, format, folder, ffmpegDir, denoPath }) {
  return [
    '--ignore-config',
    '--no-playlist',
    // A pure playlist or channel link would otherwise download everything.
    '--playlist-items', '1',
    '--encoding', 'utf-8',
    '--windows-filenames',
    '--ffmpeg-location', ffmpegDir,
    '--js-runtimes', `deno:${denoPath}`,
    '-P', folder,
    '-o', '%(title).150B [%(id)s].%(ext)s',
    '--newline',
    '--progress',
    '--progress-template', 'download:@progress %(progress._percent_str)s',
    '--print', 'before_dl:@title %(title)s',
    '--print', 'post_process:@convert',
    '--print', 'after_move:@file %(filepath)s',
    ...FORMATS[format],
    '--', url,
  ];
}

function parseLine(line) {
  const progress = line.match(/@progress\s+([\d.]+)%/);
  if (progress) return { type: 'progress', percent: Number(progress[1]) };
  if (line.startsWith('@title ')) return { type: 'title', title: line.slice(7) };
  if (line.startsWith('@convert')) return { type: 'convert' };
  if (line.startsWith('@file ')) return { type: 'file', file: line.slice(6) };
  if (line.startsWith('ERROR: ')) return { type: 'error', message: line.slice(7) };
  return null;
}

module.exports = { FORMATS, parseUrl, buildArgs, parseLine };
