import { ensureBrowser, attachByUrl, hostUrl } from './lib/ui.mjs';
const b = await ensureBrowser(); const p = await attachByUrl(b.port, new URL(hostUrl('a')).origin);
await p.setViewport(1280,900);
const r = await p.eval(async () => { const res = await fetch('/api/dsh-notifier/config'); return await res.json(); });
console.log(JSON.stringify({revision:r.revision, user:r.user, channels:r.effective.channels}, null, 1).slice(0,3000));
await p.close();
