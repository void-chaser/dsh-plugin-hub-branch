// Restore baseline flags used by conflict script (taskError=true, turnEnd=false, subagent=false) via real host API.
import fs from 'node:fs'; import path from 'node:path';
import { NLOGS, delay } from './env.mjs';
import { ensureBrowser, attachByUrl, hostUrl } from '../../../scripts/lib/ui.mjs';
import { apiGet, apiSend } from './lib/flows.mjs';
const b = await ensureBrowser(); const page = await attachByUrl(b.port, new URL(hostUrl('notifier')).origin);
const g = await apiGet(page, '/api/dsh-notifier/config');
const rev = g.body?.revision;
const r = await apiSend(page, '/api/dsh-notifier/config', 'PUT', { patch: { notifyTaskError: true, notifyTurnEnd: false, notifySubagentDone: false }, expectedRevision: rev });
const g2 = await apiGet(page, '/api/dsh-notifier/config');
console.log(JSON.stringify({ put: r.status, beforeRev: rev, afterRev: g2.body?.revision, eff: { taskError: g2.body?.effective?.notifyTaskError, turnEnd: g2.body?.effective?.notifyTurnEnd, subagent: g2.body?.effective?.notifySubagentDone } }));
fs.writeFileSync(path.join(NLOGS,'n10-restore.json'), JSON.stringify({r, rev, after: g2.body?.effective}, null, 2));
await page.close();
