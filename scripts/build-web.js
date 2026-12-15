const fs = require('fs');
const path = require('path');
const { build } = require('esbuild');

const root = path.resolve(__dirname, '..');
const source = path.join(root, 'player');
const target = path.join(root, 'www');

async function buildWeb() {
  fs.rmSync(target, { recursive: true, force: true });
  fs.mkdirSync(target, { recursive: true });

  for (const item of fs.readdirSync(source)) {
    if (item === 'assets' || item.endsWith('.html') || item.endsWith('.webmanifest')) {
      fs.cpSync(path.join(source, item), path.join(target, item), { recursive: true });
    }
  }

  await build({
    entryPoints: [path.join(source, 'assets/android-library.js')],
    outfile: path.join(target, 'assets/android-library.js'),
    bundle: true,
    platform: 'browser',
    format: 'iife',
    target: ['es2020']
  });

  console.log('NOVA web player and native bridge prepared.');
}

buildWeb().catch(error => {
  console.error(error);
  process.exit(1);
});
