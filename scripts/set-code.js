// Asks for the access code of the app and stores its hash in access.json.
// That file stays out of git. Without it no code opens the app.
const fs = require('node:fs');
const path = require('node:path');
const { createInterface } = require('node:readline/promises');
const { hashPassword } = require('../lib/password');

async function main() {
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  const code = (await terminal.question('Zugangscode für Klangtasse (mindestens 8 Zeichen): ')).trim();
  terminal.close();
  if (code.length < 8) {
    console.error('Zu kurz, nichts gespeichert.');
    process.exitCode = 1;
    return;
  }
  fs.writeFileSync(path.join(__dirname, '..', 'access.json'), JSON.stringify(hashPassword(code)));
  console.log('Gespeichert. Die App muss jetzt neu gebaut werden.');
}

main();
