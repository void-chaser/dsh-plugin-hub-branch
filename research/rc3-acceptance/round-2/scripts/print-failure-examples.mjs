import fs from 'node:fs';
const lines = fs.readFileSync('WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-2/logs/pnpm-test-scripts-node26.log', 'utf8').split(/\r?\n/);
let n = 0;
for (let i = 0; i < lines.length && n < 14; i++) {
  if (!lines[i].startsWith('test at ')) continue;
  let end = i + 1;
  while (end < lines.length && !lines[end].startsWith('test at ') && !lines[end].startsWith('ℹ tests ')) end++;
  const relevant = lines.slice(i, end).filter(x => /^(test at|✖ |\s+AssertionError|\s+Error:|\s+TypeError:|\s+actual:|\s+expected:|\s+operator:|\s+code:|\s+errno:|\s+path:)/.test(x));
  console.log('---\n' + relevant.join('\n').slice(0, 1400));
  n++;
}
