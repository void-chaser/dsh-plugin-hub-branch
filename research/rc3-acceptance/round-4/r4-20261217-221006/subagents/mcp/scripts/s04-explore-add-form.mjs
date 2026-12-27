import { attach, api, saveJson, snap, mouseClick, buttonRect } from './mcp-lib.mjs';
const page = await attach();
const health = await api(page, '/api/dsh-mcp/health'); saveJson('s04-health-initial.json', health);
const servers = await api(page, '/api/dsh-mcp/servers'); saveJson('s04-servers-initial.json', servers);
console.log('health', health.status, health.text.slice(0,500));
console.log('servers', servers.status, servers.text.slice(0,800));
// reload to clean float popovers, then open MCP panel via JS (pointer blocked by overlap finding)
await page.goto(await (async()=>{ const {hostUrl}=await import('../../../scripts/lib/ui.mjs'); return hostUrl('mcp'); })(), 2000);
await page.eval(() => { const b = document.querySelector('button[aria-label="MCP 管理器"]'); if (b) b.click(); });
await new Promise(r=>setTimeout(r,500));
let s = await snap(page); console.log('after open:', s.texts.join('|').slice(0,600));
const add = await buttonRect(page, '去添加'); console.log('addRect', JSON.stringify(add));
if (add) { await mouseClick(page, add.cx, add.cy); await new Promise(r=>setTimeout(r,600)); }
s = await snap(page); saveJson('s04-after-qu-add-click.json', s);
console.log('after 去添加:', JSON.stringify({texts:s.texts, inputs:s.inputs, buttons:s.buttons.filter(b=>b.text || b.aria)}).slice(0,4000));
await page.screenshot('05-add-form');
await page.close();