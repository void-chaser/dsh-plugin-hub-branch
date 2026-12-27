import fs from 'node:fs';
const input = 'WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-2/logs/pnpm-test-scripts-node26.log';
const lines = fs.readFileSync(input, 'utf8').split(/\r?\n/);
const failed = [];
for (let i = 0; i < lines.length; i++) {
  if (!/^test at /.test(lines[i])) continue;
  let end = i + 1;
  while (end < lines.length && !/^test at /.test(lines[end]) && !/^ℹ tests /.test(lines[end])) end++;
  const block = lines.slice(i, end).join('\n');
  const location = lines[i].slice('test at '.length);
  const title = lines.slice(i + 1, Math.min(i + 5, end)).find(line => line.startsWith('✖ '))?.replace(/^✖\s*/, '') ?? '(failure title missing)';
  let category = 'unclassified assertion/fixture';
  if (/spawnSync\s+pnpm\s+ENOENT|spawn.*(?:pnpm|pnpm\.cmd).*ENOENT/.test(block)) category = 'Windows child process executable resolution';
  else if (/spawnSync\s+bash\s+EACCES|spawnSync\s+bash\s+ENOENT|command not found.*(?:bash|sh)/i.test(block)) category = 'Bash/POSIX executable unavailable or blocked';
  else if (/EPERM.*symlink|symlink.*EPERM/i.test(block)) category = 'Windows sandbox symlink permission';
  else if (/0600|0o600|mode & 0o777|permission bits/i.test(block)) category = 'POSIX file permission semantics';
  else if (/actual:.*\\/s.test(block) && /expected:.*\//s.test(block)) category = 'Windows path separator assertion';
  else if (/ENOENT|no such file|not found/.test(block) && /[A-Z]:\\|Temp\\|sandbox\./.test(block)) category = 'Windows temporary/path fixture';
  else if (/tar:|force-local|grep|sed|awk|\bbash\b/i.test(block)) category = 'external/POSIX tool mismatch';
  failed.push({ test: title.slice(0, 240), location, category });
}
const counts = Object.fromEntries([...new Set(failed.map(f => f.category))].map(c => [c, failed.filter(f => f.category === c).length]));
const result = { totalFailedTestBlocks: failed.length, counts, unclassifiedExamples: failed.filter(f => f.category === 'unclassified assertion/fixture').slice(0, 30), samples: failed.filter(f => f.category !== 'unclassified assertion/fixture').slice(0, 40) };
console.log(JSON.stringify(result, null, 2));
