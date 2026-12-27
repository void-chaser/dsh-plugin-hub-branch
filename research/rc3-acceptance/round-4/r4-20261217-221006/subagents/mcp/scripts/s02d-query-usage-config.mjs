import { readState, listPages, Page } from '../../../scripts/lib/ui.mjs';
const b = readState('browser'); const hs = readState('host-mcp');
const pages = await listPages(b.port); const target = pages.find(p => p.type === 'page' && (p.url || '').startsWith(hs.origin));
const page = await Page.attach(target);
const out = await page.eval(async () => { const r = await fetch('/api/dsh-provider-usage/ui-config'); return { status: r.status, text: await r.text() }; });
console.log(out.status, out.text.slice(0,1000));
await page.close();
