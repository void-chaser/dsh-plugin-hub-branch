
const fs = require('node:fs');
const path = require('node:path');
const root = process.argv[2];
const pattern = process.argv[3];
function walk(dir, out) {
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) { if (e.name === 'node_modules' && dir !== root) continue; walk(full, out); }
    else if (/\.(js|mjs|cjs|json|md)$/.test(e.name)) out.push(full);
  }
}
const files = [];
walk(root, files);
const re = new RegExp(pattern);
let count = 0;
for (const f of files) {
  let text;
  try { text = fs.readFileSync(f, 'utf8'); } catch { continue; }
  if (!re.test(text)) continue;
  const lines = text.split(/\r?\n/);
  lines.forEach((line, i) => {
    if (re.test(line) && count < 60) {
      console.log(f.replace(root, '') + ':' + (i + 1) + ': ' + line.trim().slice(0, 240));
      count++;
    }
  });
}
console.log('SCANNED', files.length, 'MATCHES_SHOWN', count);

