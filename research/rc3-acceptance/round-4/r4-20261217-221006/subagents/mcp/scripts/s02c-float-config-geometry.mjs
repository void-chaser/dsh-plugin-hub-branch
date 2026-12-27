import fs from 'node:fs'; import path from 'node:path';
import { R4, delay } from '../../../scripts/env.mjs';
import { readState, listPages, Page } from '../../../scripts/lib/ui.mjs';
const OUT = path.join(R4, 'logs', 'subagents', 'mcp');
const b = readState('browser'); const hs = readState('host-mcp');
const pages = await listPages(b.port); const target = pages.find(p => p.type === 'page' && (p.url || '').startsWith(hs.origin));
const page = await Page.attach(target); await page.setViewport(1440, 1000); await delay(300);
const cfg = await page.eval(async () => { const r = await fetch('/api/dsh-mcp/config'); return { status: r.status, text: await r.text() }; });
console.log('config', cfg.status, cfg.text.slice(0,1500));
const geom = await page.eval(() => {
  const els = [...document.querySelectorAll('button')].filter(b => /MCP 管理器|用量统计|用量/.test((b.getAttribute('aria-label')||'') + ' ' + (b.innerText||'')));
  return els.map(el => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return { aria: el.getAttribute('aria-label'), text: (el.innerText||'').slice(0,30), x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), z: s.zIndex, pos: s.position, cls: el.className.slice(0,60), inline: el.getAttribute('style')?.slice(0,200) }; });
});
console.log('geom', JSON.stringify(geom, null, 1).slice(0,3000));
// Try wider viewport to see whether overlap is a small-window artifact
await page.setViewport(1920, 1080); await delay(500);
const geom2 = await page.eval(() => {
  const els = [...document.querySelectorAll('button')].filter(b => /MCP 管理器|用量统计|用量/.test((b.getAttribute('aria-label')||'') + ' ' + (b.innerText||'')));
  return els.map(el => { const r = el.getBoundingClientRect(); return { aria: el.getAttribute('aria-label'), text: (el.innerText||'').slice(0,30), x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; });
});
console.log('geom@1920', JSON.stringify(geom2).slice(0,2000));
await page.screenshot('04-ui-at-1920x1080');
await page.setViewport(1440, 1000); await delay(300);
await page.close();
