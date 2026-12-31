const test = require('node:test');
const assert = require('node:assert/strict');
const { posix, win32 } = require('node:path');
const { folderLabel } = require('../lib/folder');

test('folderLabel shortens the path on Mac and Windows', () => {
  assert.equal(folderLabel('/Users/a/Music/Klangtasse', '/Users/a/Music', posix), 'Musik / Klangtasse');
  assert.equal(folderLabel('/Users/a/Music', '/Users/a/Music', posix), 'Musik');
  assert.equal(folderLabel('/Volumes/Stick/Songs/Neu', '/Users/a/Music', posix), 'Songs / Neu');
  assert.equal(folderLabel('/', '/Users/a/Music', posix), '/');
  assert.equal(folderLabel('C:\\Users\\a\\Music\\Klangtasse', 'C:\\Users\\a\\Music', win32), 'Musik / Klangtasse');
  assert.equal(folderLabel('E:\\', 'C:\\Users\\a\\Music', win32), 'E:');
});
