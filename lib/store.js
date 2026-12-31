const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { folderLabel } = require('./folder');
const { hashPassword, matches } = require('./password');

// On Windows a virus scanner can hold a file for a moment.
function patiently(action) {
  for (let attempt = 1; ; attempt++) {
    try {
      return action();
    } catch (error) {
      if (attempt === 5 || !['EBUSY', 'EPERM', 'EACCES'].includes(error.code)) throw error;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
    }
  }
}

// Only a missing file counts as empty. Anything else would be overwritten by the next save.
function read(file, fallback) {
  let text;
  try {
    text = patiently(() => fs.readFileSync(file, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return fallback;
    throw error;
  }
  try {
    return JSON.parse(text);
  } catch {
    fs.renameSync(file, `${file}.damaged`);
    return fallback;
  }
}

// Writes next to the file first, so a crash never leaves half a file behind.
function write(file, data) {
  patiently(() => fs.writeFileSync(`${file}.new`, JSON.stringify(data, null, 2)));
  patiently(() => fs.renameSync(`${file}.new`, file));
}

// Characters that Windows does not allow in folder names.
const folderName = (name) => name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '').replace(/[. ]+$/, '') || 'Profil';

// Everything the app remembers: profiles in settings.json and one history per profile.
// `code` is the hashed access code this copy of the app was built with.
function createStore({ dir, music, code }) {
  const settingsFile = path.join(dir, 'settings.json');
  const settings = { profiles: [], ...read(settingsFile, {}) };
  // Changes count only once they are on disk.
  const save = (changes) => {
    write(settingsFile, { ...settings, ...changes });
    Object.assign(settings, changes);
  };
  const find = (id) => settings.profiles.find((profile) => profile.id === id);
  const hasAccess = () => Boolean(code) && settings.access === code.hash;
  // Not saved: every start asks for the password.
  let activeId;
  const active = () => find(activeId);
  const historyFile = (id) => path.join(dir, `history-${id}.json`);

  return {
    active,

    state() {
      const { id, folder } = active() ?? {};
      return {
        access: hasAccess(),
        last: settings.last,
        profiles: settings.profiles.map((profile) => ({ id: profile.id, name: profile.name })),
        active: id,
        folder: folder && { path: folder, label: folderLabel(folder, music) },
      };
    },

    // The following three return an error text or nothing.
    enterCode(text) {
      if (!code || !matches(text.trim(), code)) return 'Der Code stimmt nicht.';
      save({ access: code.hash });
    },

    unlock(id, password) {
      const profile = hasAccess() && find(id);
      if (!profile || !matches(password, profile.password)) return 'Das Passwort stimmt nicht.';
      save({ last: id });
      activeId = id;
    },

    create(text, password) {
      const name = text.trim().slice(0, 20);
      if (!hasAccess() || !name) return 'Gib einen Namen ein.';
      if (settings.profiles.some((other) => other.name.toLowerCase() === name.toLowerCase())) return 'Diesen Namen gibt es schon.';
      if (password.length < 4) return 'Das Passwort braucht mindestens 4 Zeichen.';
      // Before there were profiles, the settings held one folder for everybody.
      const folder = settings.folder ?? path.join(music, 'Klangtasse', folderName(name));
      const profile = { id: randomUUID(), name, folder, password: hashPassword(password) };
      save({ profiles: [...settings.profiles, profile], last: profile.id, folder: undefined });
      activeId = profile.id;
    },

    setFolder(folder) {
      save({ profiles: settings.profiles.map((profile) => (profile.id === activeId ? { ...profile, folder } : profile)) });
    },

    // Only for the profile that is open.
    history(id) {
      if (!activeId || id !== activeId) return [];
      return read(historyFile(id), []).map((entry) => ({ ...entry, exists: fs.existsSync(entry.file) }));
    },

    record(id, entry) {
      const entries = read(historyFile(id), [])
        // Loaded again because the file was gone: replaces the old line.
        .filter((old) => old.file !== entry.file && (old.url !== entry.url || old.format !== entry.format || fs.existsSync(old.file)));
      entries.push(entry);
      write(historyFile(id), entries.sort((a, b) => b.date - a.date));
    },

    clear(id) {
      if (activeId && id === activeId) fs.rmSync(historyFile(id), { force: true });
    },
  };
}

module.exports = { createStore };
