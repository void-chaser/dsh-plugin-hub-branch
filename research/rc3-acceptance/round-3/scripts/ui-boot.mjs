import fs from 'node:fs';
import path from 'node:path';
import { R3, delay } from './env.mjs';
import { ensureBrowser, startHost, hostUrl, attachFirstPage, SNAPSHOT_FN } from './lib/ui.mjs';

const browser = await ensureBrowser();
const host = await startHost('a');
console.log('host', host.pid, host.origin, 'browser', browser.port);
const page = await attachFirstPage(browser.port);
await page.goto(hostUrl('a'), 3500);
let snap = await page.eval(SNAPSHOT_FN);
let shot = await page.screenshot('a-01-boot');
fs.writeFileSync(path.join(R3, 'logs', 'a-boot-snapshot.json'), JSON.stringify({ snap, events: page.takeEvents() }, null, 2).replace(/token=[^\s"&]+/g, 'token=***'));
console.log(JSON.stringify({ title: snap.title, url: snap.url, dialogs: snap.dialogs.map(d => d.text.slice(0, 100)), buttons: snap.buttons.map(b => b.text || b.aria).slice(0, 60), body: snap.body.slice(0, 2500), shot }, null, 1));
await page.close();