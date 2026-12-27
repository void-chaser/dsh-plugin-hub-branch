import { readFileSync } from 'node:fs';
const R5 = process.argv[2];
const R4 = process.argv[3];
function fails(logPath) {
  const lines = readFileSync(logPath, 'utf8').split(/\r?\n/);
  const out = [];
  for (const line of lines) {
    const m = line.match(/\bFAIL\s+\|[^|]+\|\s+(.+)$/);
    if (m) out.push(m[1].trim());
  }
  return [...new Set(out)];
}
const a = fails(R4 + '/logs/gate-test-nobail.log');
const b = fails(R5 + '/logs/gate-test-nobail.log');
console.log('round4 FAIL lines', a.length, 'round5 FAIL lines', b.length);
console.log('\n=== only R5 ===');
for (const x of b.filter(x => !a.includes(x))) console.log(x);
console.log('\n=== only R4 ===');
for (const x of a.filter(x => !b.includes(x))) console.log(x);