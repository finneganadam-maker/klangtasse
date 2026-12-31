const path = require('node:path');

// Short name for the window: "Musik / Klangtasse" instead of the whole path.
function folderLabel(folder, music, { relative, isAbsolute } = path) {
  const inside = relative(music, folder);
  const parts = folder.split(/[\\/]/).filter(Boolean);
  if (inside.startsWith('..') || isAbsolute(inside)) return parts.slice(-2).join(' / ') || folder;
  return ['Musik', ...inside.split(/[\\/]/)].filter(Boolean).join(' / ');
}

module.exports = { folderLabel };
