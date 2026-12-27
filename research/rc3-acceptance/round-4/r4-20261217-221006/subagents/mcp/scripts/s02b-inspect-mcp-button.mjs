import { R4, delay } from '../../../scripts/env.mjs';
import { readState, listPages, Page } from '../../../scripts/lib/ui.mjs';
const b = readState('browser'); const hs = readState('host-mcp');
const pages = await listPages(b.port); const target = pages.find(p => p.type === 'page' && (p.url || '').startsWith(hs.origin));
const page = await Page.attach(target); await page.setViewport(1440, 1000); await delay(200);
await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
await page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
await delay(300);
const info = await page.eval(() => {
  const el = document.querySelector('button[aria-label="MCP 管理器"]');
  const r = el.getBoundingClientRect();
  const pts = [];
  for (const dx of [5, 15, 25, 35, 45, 55]) { const x = Math.round(r.x + dx), y = Math.round(r.y + r.height/2); const top = document.elementFromPoint(x, y); pts.push({ x, y, top: top ? (top.tagName + ' ' + (top.getAttribute('aria-label')||top.innerText||'').slice(0,30)) : null, isSelf: top === el || el.contains(top) }); }
  return { rect: {x:r.x,y:r.y,w:r.width,h:r.height}, outer: el.outerHTML.slice(0,700), pts, style: el.className, zIndex: getComputedStyle(el).zIndex };
});
console.log(JSON.stringify(info, null, 1).slice(0,3000));
await page.close();
