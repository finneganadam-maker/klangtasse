const test = require('node:test');
const assert = require('node:assert/strict');
const { posix, win32 } = require('node:path');
const { folderLabel } = require('../lib/folder');

test('folderLabel shortens the path on Mac and Windows', () => {
  assert.equal(folderLabel('/Users/a/Music/Papa Fini', '/Users/a/Music', posix), 'Musik / Papa Fini');
  assert.equal(folderLabel('/Users/a/Music', '/Users/a/Music', posix), 'Musik');
  assert.equal(folderLabel('/Volumes/Stick/Songs/Neu', '/Users/a/Music', posix), 'Songs / Neu');
  assert.equal(folderLabel('/', '/Users/a/Music', posix), '/');
  assert.equal(folderLabel('C:\\Users\\a\\Music\\Papa Fini', 'C:\\Users\\a\\Music', win32), 'Musik / Papa Fini');
  assert.equal(folderLabel('E:\\', 'C:\\Users\\a\\Music', win32), 'E:');
});
