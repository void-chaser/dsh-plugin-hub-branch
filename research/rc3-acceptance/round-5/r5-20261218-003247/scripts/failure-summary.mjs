import { readFileSync } from 'node:fs';
const path = process.argv[2];
const lines = readFileSync(path, 'utf8').split(/\r?\n/);
const m = new Map();
for (const line of lines) {
  const mm = line.match(/\bFAIL\s+\|[^|]+\|\s+(.+)$/);
  if (!mm) continue;
  const full = mm[1].trim(); const file = full.split(' > ')[0];
  if (!m.has(file)) m.set(file, []);
  const name = full.slice(file.length + 3); if (!m.get(file).includes(name)) m.get(file).push(name);
}
for (const [f, ns] of m) { console.log('\n' + f + '  [' + ns.length + ']'); for (const n of ns) console.log('  - ' + n); }