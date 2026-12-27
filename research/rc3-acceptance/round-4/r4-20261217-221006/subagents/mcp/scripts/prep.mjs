import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const R4 = path.resolve(HERE, '../../..');
const OUT = path.join(R4, 'logs', 'subagents', 'mcp');
const stateDir = path.join(R4, 'temp', 'state-mcp');
const cwdRoot = path.join(R4, 'temp', 'cwd-mcp');
fs.mkdirSync(OUT, { recursive: true }); fs.mkdirSync(stateDir, { recursive: true });
const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const lines = [];
lines.push('R4 MCP Manager acceptance — artifact hashes (computed by prep.mjs, ' + new Date().toISOString() + ')');
for (const n of ['wingsky-1-dsh-mcp-manager-0.2.13.tgz','wingsky-1-dsh-notifier-0.2.13.tgz','wingsky-1-dsh-provider-usage-0.2.13.tgz','wingsky-1-dsh-verify-isolated-0.2.13.tgz','wingsky-1-dsh-plugins-all-0.2.13.tgz']) {
  lines.push(sha(path.join(R4, 'artifacts', n)) + '  artifacts/' + n);
}
lines.push('--- installed copies in verify_rc4_mcp ---');
const nm = path.join(R4, 'temp', 'home-mcp', 'profiles', 'verify_rc4_mcp', 'node_modules', '@wingsky-1');
for (const p of fs.readdirSync(nm).sort()) {
  const pj = path.join(nm, p, 'package.json');
  if (fs.existsSync(pj)) { const v = JSON.parse(fs.readFileSync(pj, 'utf8')).version; lines.push(v + ' ' + p); }
  for (const rel of ['lib/index.js','dist/index.js']) { const f = path.join(nm, p, rel); if (fs.existsSync(f)) lines.push(sha(f) + '  node_modules/@wingsky-1/' + p + '/' + rel); }
  if (fs.existsSync(path.join(nm,p,'package.json'))) lines.push(sha(pj).slice(0,0) || '');
}
lines.push('--- dsh ---');
lines.push('node ' + process.version);
const dpkg = path.join(R4, '..', '..', '..', 'rc3', 'node_modules', '@deepseek-ai', 'dsh', 'package.json');
try { lines.push('dsh ' + JSON.parse(fs.readFileSync(dpkg,'utf8')).version); } catch (e) { lines.push('dsh pkg read fail ' + e.message); }
fs.writeFileSync(path.join(OUT, 'artifact-hashes.txt'), lines.join('\n') + '\n');
console.log(lines.join('\n').split('\n').filter(l => l.includes('mcp-manager') || /(mcp|notifier)/i.test(l)).join('\n'));

// Seed directories for isolation testing.
const dirs = {
  P: path.join(cwdRoot, 'proj-p'),
  W: path.join(cwdRoot, 'proj-w'),
  svcPlain: path.join(cwdRoot, 'svc-plain'),
  svcEmpty: path.join(cwdRoot, 'svc-empty'),
  svcCn: path.join(cwdRoot, 'svc 中文 空格'),
  svcRel: path.join(cwdRoot, 'svc-relative'),
  svcAlt: path.join(cwdRoot, 'svc-alt'),
};
for (const [k, d] of Object.entries(dirs)) { fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'marker.txt'), 'R4 synthetic marker ' + k + ' ' + d + '\n'); }
// Workspace root discovery markers: .dsh dir for P and W.
for (const d of [dirs.P, dirs.W]) fs.mkdirSync(path.join(d, '.dsh'), { recursive: true });
// relative probe: a directory reachable via relative reference from P (sibling) - handled at API level.
fs.writeFileSync(path.join(cwdRoot, 'README-r4-synthetic.txt'), 'Synthetic data for round-4 isolated MCP acceptance only.\n');

// workspace.json for home-mcp: two workspaces P and W.
const wfile = path.join(R4, 'temp', 'home-mcp', 'storages', 'workspace.json');
fs.mkdirSync(path.dirname(wfile), { recursive: true });
const now = new Date().toISOString();
const idP = crypto.randomUUID(), idW = crypto.randomUUID();
const doc = {
  unit: { name: 'workspace', version: 2 },
  global: { initialized: true, workspaceIds: [idP, idW], archivedSessionIds: [], pinnedSessionIds: [], defaultWorkspaceId: idP },
  tables: { workspaces: {
    [idP]: { path: dirs.P, title: 'R4 MCP workspace P', sessionIds: [], createdAt: now, updatedAt: now },
    [idW]: { path: dirs.W, title: 'R4 MCP workspace W', sessionIds: [], createdAt: now, updatedAt: now },
  } }
};
fs.writeFileSync(wfile, JSON.stringify(doc, null, 2));
const st = { dirs, workspaceIds: { P: idP, W: idW }, createdAt: now };
fs.writeFileSync(path.join(stateDir, 'prep.json'), JSON.stringify(st, null, 2));
console.log('dirs', JSON.stringify(dirs)); console.log('workspace.json', wfile);
