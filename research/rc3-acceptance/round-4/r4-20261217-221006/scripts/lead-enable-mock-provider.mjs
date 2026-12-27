import fs from 'node:fs'; import path from 'node:path'; import { spawnSync } from 'node:child_process';
import { R4, WT, NODE, DSH_BIN, delay, slot, cleanText } from './env.mjs';
import { readState, stopHost, startHost, alive } from './lib/ui.mjs';
const mock = readState('mock-llm-a'); if (!mock?.port) throw new Error('mock not started');
const x = slot('a');
const prev = readState('host-a'); if (prev?.pid) { stopHost('a', { graceful: true }); for (let i=0;i<12 && alive(prev.pid); i++) await delay(250); if (alive(prev.pid)) stopHost('a', {}); await delay(1000); if (alive(prev.pid)) throw new Error('host alive'); }
const pf = path.join(x.profileDir, 'cordis.patch.yml');
let y = fs.readFileSync(pf, 'utf8');
// remove any previous R4 mock block between markers, then append fresh block
y = y.replace(/\n# --- R4 mock provider begin ---[\s\S]*?# --- R4 mock provider end ---\n?/g, '\n');
const block = ['# --- R4 mock provider begin ---', '- id: agent-default-model', '  config:', '    provider: r4mock', '    model: r4-mock', '- insert:', '    - id: llm-pi-ai-r4mock', "      name: '@deepseek-ai/dsh-llm-pi-ai/provider'", '      config:', '        provider: r4mock', '        displayName: R4 Mock (local)', '        api: openai-completions', '        baseURL: http://127.0.0.1:' + mock.port + '/v1', '        apiKeyEnv: R4_MOCK_KEY', '        models:', '          - id: r4-mock', '            name: R4 Mock', '            contextWindow: 128000', '# --- R4 mock provider end ---', ''].join('\n');
y = y.trimEnd() + '\n' + block; fs.writeFileSync(pf, y);
console.log('patched', pf);
const dumped = spawnSync(NODE, [DSH_BIN, '--profile', x.profile, '--dump-config'], { cwd: x.cwd, env: { ...process.env, ...x.env }, encoding: 'utf8', timeout: 120000 });
fs.writeFileSync(path.join(R4,'logs','lead-dump-a-mock.txt'), cleanText(dumped.stdout + '\n' + dumped.stderr));
console.log('dump exit', dumped.status, 'has r4mock', dumped.stdout.includes('r4mock'), 'has baseURL', dumped.stdout.includes('127.0.0.1:' + mock.port));
if (dumped.status !== 0 || !dumped.stdout.includes('r4mock')) { console.log(dumped.stderr.slice(0,1000)); throw new Error('dump failed'); }
const st = await startHost('a'); console.log('host', JSON.stringify(st));
console.log('env has key', !!x.env.R4_MOCK_KEY);
