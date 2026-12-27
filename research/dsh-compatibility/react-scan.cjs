const fs = require('node:fs');
const path = require('node:path');
const root = process.argv[2];
const out = [];
for (const name of fs.readdirSync(root)) {
  const p = path.join(root, name, 'package.json');
  if (!fs.existsSync(p)) continue;
  const pkg = JSON.parse(fs.readFileSync(p, 'utf8'));
  const rd = pkg.peerDependencies && pkg.peerDependencies.react;
  const dd = pkg.dependencies && pkg.dependencies.react;
  const dev = pkg.devDependencies && pkg.devDependencies.react;
  if (rd || dd || dev) out.push([name, rd || '', dd || '', dev || ''].join(' | '));
}
console.log(out.join('\n') || 'none');
