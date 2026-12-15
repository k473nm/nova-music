const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const source = path.join(root, 'player');
const target = path.join(root, 'www');

fs.rmSync(target, { recursive: true, force: true });
fs.mkdirSync(target, { recursive: true });

for (const item of fs.readdirSync(source)) {
  if (item === 'assets' || item.endsWith('.html') || item.endsWith('.webmanifest')) {
    fs.cpSync(path.join(source, item), path.join(target, item), { recursive: true });
  }
}
console.log('NOVA web player copied into Android web assets.');
