import { attach, saveJson, snap, mouseClick, buttonRect, waitFor, sleep } from './mcp-lib.mjs';
const page = await attach();
const tab = await buttonRect(page, '快速接入'); console.log('tab', JSON.stringify(tab));
if (tab) await mouseClick(page, tab.cx, tab.cy);
await sleep(500); const s = await snap(page); saveJson('s05-quick-add-tab.json', s);
console.log(JSON.stringify(s).slice(0,5000));
await page.screenshot('06-quick-add-tab');
await page.close();