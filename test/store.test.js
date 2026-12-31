const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { hashPassword } = require('../lib/password');
const { createStore } = require('../lib/store');

const code = hashPassword('open sesame');
let dir;
let music;
const start = (options) => createStore({ dir, music, code, ...options });

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'klangtasse-store-'));
  music = path.join(dir, 'Music');
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

function withProfile() {
  const store = start();
  store.enterCode('open sesame');
  store.create('Papa', 'kaffee');
  return store;
}

function song(name, extra) {
  const file = path.join(dir, `${name}.wav`);
  fs.writeFileSync(file, 'x');
  return { id: name, title: name, format: 'wav', url: `https://example.com/${name}`, date: 1, size: 1, file, ...extra };
}

test('nothing works without the access code', () => {
  for (const store of [start(), start({ code: undefined })]) {
    assert.match(store.enterCode('wrong'), /stimmt nicht/);
    assert.ok(store.create('Papa', 'kaffee'));
    assert.equal(store.state().access, false);
    assert.equal(store.active(), undefined);
  }
});

test('the access code is asked once, and again after it was changed', () => {
  withProfile();
  assert.equal(start().state().access, true);
  const changed = start({ code: hashPassword('another code') });
  assert.equal(changed.state().access, false);
  assert.match(changed.unlock(changed.state().last, 'kaffee'), /stimmt nicht/);
});

test('every start asks for the password again', () => {
  const { active } = withProfile().state();
  const store = start();
  assert.equal(store.state().active, undefined);
  assert.equal(store.state().last, active);
  assert.match(store.unlock(active, 'tee'), /stimmt nicht/);
  assert.equal(store.active(), undefined);
  assert.equal(store.unlock(active, 'kaffee'), undefined);
  assert.equal(store.state().active, active);
  assert.ok(!fs.readFileSync(path.join(dir, 'settings.json'), 'utf8').includes('kaffee'));
});

test('names are unique and give a safe folder', () => {
  const store = withProfile();
  assert.equal(store.active().folder, path.join(music, 'Klangtasse', 'Papa'));
  assert.match(store.create(' papa ', 'kaffee'), /gibt es schon/);
  assert.match(store.create('Mia', 'abc'), /mindestens 4/);
  assert.match(store.create('  ', 'kaffee'), /Namen/);
  store.create('../A:B?.', 'kaffee');
  assert.equal(store.active().folder, path.join(music, 'Klangtasse', '..AB'));
  store.create('..', 'kaffee');
  assert.equal(store.active().folder, path.join(music, 'Klangtasse', 'Profil'));
});

test('the first profile keeps the folder chosen before profiles existed', () => {
  fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify({ folder: '/old' }));
  const store = withProfile();
  assert.equal(store.active().folder, '/old');
  store.create('Mia', 'kaffee');
  assert.equal(store.active().folder, path.join(music, 'Klangtasse', 'Mia'));
});

test('each profile sees only its own history, newest first, also after a restart', () => {
  const store = withProfile();
  const papa = store.state().active;
  store.create('Mia', 'kaffee');
  const mia = store.state().active;
  store.record(papa, song('old', { date: 1 }));
  store.record(papa, song('new', { date: 2 }));
  assert.deepEqual(store.history(mia), []);
  assert.deepEqual(store.history(papa), []);
  store.clear(papa);

  const later = start();
  assert.deepEqual(later.history(papa), []);
  later.unlock(papa, 'kaffee');
  assert.deepEqual(later.history(papa).map((entry) => entry.title), ['new', 'old']);
  later.clear(papa);
  assert.deepEqual(later.history(papa), []);
  assert.ok(fs.existsSync(path.join(dir, 'old.wav')));
});

test('a file that cannot be read is never overwritten', (t) => {
  const store = withProfile();
  const { active } = store.state();
  store.record(active, song('one'));
  const { readFileSync } = fs;
  const locked = t.mock.method(fs, 'readFileSync', (file, ...rest) => {
    if (String(file).endsWith('.json')) throw Object.assign(new Error('EBUSY'), { code: 'EBUSY' });
    return readFileSync(file, ...rest);
  });
  assert.throws(() => store.record(active, song('two')), /EBUSY/);
  assert.throws(() => start(), /EBUSY/);
  locked.mock.restore();
  assert.equal(store.history(active).length, 1);
  assert.equal(start().state().profiles.length, 1);
});

test('a short lock is waited out', (t) => {
  const store = withProfile();
  const { renameSync } = fs;
  let failures = 2;
  t.mock.method(fs, 'renameSync', (...args) => {
    if (failures-- > 0) throw Object.assign(new Error('EPERM'), { code: 'EPERM' });
    return renameSync(...args);
  });
  store.record(store.state().active, song('one'));
  assert.equal(store.history(store.state().active).length, 1);
});

test('a profile that could not be saved is not opened', (t) => {
  const store = withProfile();
  const before = store.state();
  t.mock.method(fs, 'renameSync', () => { throw Object.assign(new Error('EPERM'), { code: 'EPERM' }); });
  assert.throws(() => store.create('Mia', 'kaffee'), /EPERM/);
  assert.deepEqual(store.state(), before);
});

test('a damaged file is kept aside', () => {
  fs.writeFileSync(path.join(dir, 'settings.json'), '{ half');
  assert.deepEqual(start().state().profiles, []);
  assert.equal(fs.readFileSync(path.join(dir, 'settings.json.damaged'), 'utf8'), '{ half');
});

test('a deleted song is marked and replaced once it is loaded again', () => {
  const store = withProfile();
  const { active } = store.state();
  const gone = song('gone');
  store.record(active, gone);
  fs.rmSync(gone.file);
  assert.equal(store.history(active)[0].exists, false);
  store.record(active, song('gone', { id: 'again' }));
  assert.deepEqual(store.history(active).map(({ id, exists }) => [id, exists]), [['again', true]]);
});
