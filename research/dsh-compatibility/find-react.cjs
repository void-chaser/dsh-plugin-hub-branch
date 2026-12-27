
const fs = require('node:fs');
const path = require('node:path');
const root = process.argv[2];
const hits = {};
function walk(dir, depth) {
  if (depth > 3) return;
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    if (!e.isDirectory()) continue;
    if (e.name === 'react' || e.name === 'react-dom') {
      const p = path.join(dir, e.name, 'package.json');
      if (fs.existsSync(p)) hits[path.join(path.basename(dir), e.name)] = JSON.parse(fs.readFileSync(p, 'utf8')).version;
    }
    if (e.name === 'node_modules' || e.name === '@deepseek-ai' || depth === 0) walk(path.join(dir, e.name), depth + 1);
  }
}
walk(root, 0);
console.log(JSON.stringify(hits, null, 2));

