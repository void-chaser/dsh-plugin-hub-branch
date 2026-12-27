import fs from 'node:fs'; import path from 'node:path';
import { attach, api, saveJson, sleep, snap } from './mcp-lib.mjs';
const page = await attach();
const s = await snap(page);
saveJson('s09-before-snapshot.json', s);
console.log(JSON.stringify({body:s.body?.slice(0,400), texts:s.texts, nbtn:s.buttons?.length}));
await page.screenshot('10-before-session');
await page.close();