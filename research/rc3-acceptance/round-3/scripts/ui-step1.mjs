import fs from 'node:fs';
import path from 'node:path';
import { R3, delay } from './env.mjs';
import { ensureBrowser, attachFirstPage, SNAPSHOT_FN } from './lib/ui.mjs';
const browser = await ensureBrowser();
const page = await attachFirstPage(browser.port);
const info = await page.eval(() => {
  const b = [...document.querySelectorAll('button,[role=button]')].find(x => (x.innerText || '').trim() === '继续');
  if (!b) return { found: false };
  const r = b.getBoundingClientRect();
  return { found: true, x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, h: r.height, disabled: b.disabled, outer: b.outerHTML.slice(0, 800), dialogRole: b.closest('[role=dialog]')?.getAttribute('role') ?? null };
});
console.log('button', JSON.stringify(info));
if (info.found) {
  const x = Math.round(info.x), y = Math.round(info.y);
  await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await delay(60);
  await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  await delay(1800);
} else {
  // try JS click as fallback
  await page.eval(() => { const b = [...document.querySelectorAll('button,[role=button]')].find(x => (x.innerText || '').trim() === '继续'); b?.click(); });
  await delay(1800);
}
const snap = await page.eval(SNAPSHOT_FN);
const shot = await page.screenshot('a-02-after-continue');
const events = page.takeEvents();
fs.writeFileSync(path.join(R3, 'logs', 'a-after-continue.json'), JSON.stringify({ snap, events }, null, 2).replace(/token=[^\s"&]+/g, 'token=***'));
console.log(JSON.stringify({ title: snap.title, dialogs: snap.dialogs.map(d => d.text.slice(0, 200)), buttons: snap.buttons.map(b => b.text || b.aria).slice(0, 80), bodyHead: snap.body.slice(0, 3000), events, shot }, null, 1));
await page.close();
