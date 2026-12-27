import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto';
import { HP } from './env.mjs';
const root = path.join(HP, 'temp', 'projects');
const dirs = { P: path.join(root, 'proj-p'), W: path.join(root, 'proj-w'), svc: path.join(root, 'svc-plain') };
for (const [k, d] of Object.entries(dirs)) { fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'marker.txt'), 'host-probe r5 synthetic marker ' + k + '\n'); }
for (const d of [dirs.P, dirs.W]) fs.mkdirSync(path.join(d, '.dsh'), { recursive: true });
const wfile = path.join(HP, 'temp', 'home', 'storages', 'workspace.json');
fs.mkdirSync(path.dirname(wfile), { recursive: true });
const now = new Date().toISOString(); const idP = crypto.randomUUID(), idW = crypto.randomUUID();
const doc = { unit: { name: 'workspace', version: 2 }, global: { initialized: true, workspaceIds: [idP, idW], archivedSessionIds: [], pinnedSessionIds: [], defaultWorkspaceId: idP }, tables: { workspaces: { [idP]: { path: dirs.P, title: 'HP R5 workspace P', sessionIds: [], createdAt: now, updatedAt: now }, [idW]: { path: dirs.W, title: 'HP R5 workspace W', sessionIds: [], createdAt: now, updatedAt: now } } } };
fs.writeFileSync(wfile, JSON.stringify(doc, null, 2));
fs.writeFileSync(path.join(HP, 'state', 'prep.json'), JSON.stringify({ dirs, workspaceIds: { P: idP, W: idW }, createdAt: now }, null, 2));
console.log('prep done', JSON.stringify(dirs));
