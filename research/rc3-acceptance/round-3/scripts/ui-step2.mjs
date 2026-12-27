import fs from 'node:fs';
import path from 'node:path';
import { R3, delay } from './env.mjs';
import { ensureBrowser, attachFirstPage, SNAPSHOT_FN } from './lib/ui.mjs';
const browser = await ensureBrowser();
const page = await attachFirstPage(browser.port);
await page.setViewport(1280, 900);
await delay(800);
let snap = await page.eval(SNAPSHOT_FN);
console.log('after viewport', snap.width, snap.height, 'dialog?', snap.dialogs.length);
const info = await page.eval(() => {
  const b = [...document.querySelectorAll('button,[role=button]')].find(x => (x.innerText || '').trim() === '继续');
  if (!b) return { found: false };
  const r = b.getBoundingClientRect();
  const elAt = document.elementFromPoint(r.x + r.width/2, r.y + r.height/2);
  return { found: true, x: r.x + r.width/2, y: r.y + r.height/2, w: r.width, h: r.height, visible: r.y + r.height <= innerHeight, atPoint: elAt?.outerHTML?.slice(0, 200) ?? null };
});
console.log('button', JSON.stringify(info));
if (info.found) {
  const x = Math.round(info.x), y = Math.round(info.y);
  await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await delay(80);
  await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  await delay(2000);
}
snap = await page.eval(SNAPSHOT_FN);
await page.screenshot('a-03-after-viewport-click');
console.log(JSON.stringify({ dialogs: snap.dialogs.map(d => d.text.slice(0, 120)), buttons: snap.buttons.map(b => b.text || b.aria).slice(0, 40), body: snap.body.slice(0, 1500), events: page.takeEvents() }, null, 1));
await page.close();
