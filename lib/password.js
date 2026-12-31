const { randomBytes, scryptSync, timingSafeEqual } = require('node:crypto');

const derive = (password, salt) => scryptSync(password.normalize('NFC'), salt, 32);

// Only this is stored, never the password itself.
function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  return { salt, hash: derive(password, salt).toString('hex') };
}

function matches(password, { salt, hash }) {
  return timingSafeEqual(derive(password, salt), Buffer.from(hash, 'hex'));
}

module.exports = { hashPassword, matches };
