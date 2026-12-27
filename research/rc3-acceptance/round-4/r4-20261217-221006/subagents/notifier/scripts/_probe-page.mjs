import { ensureBrowser, attachByUrl, hostUrl } from './lib/ui.mjs';
const b = await ensureBrowser(); const p = await attachByUrl(b.port, new URL(hostUrl('notifier')).origin);
const r = await p.eval(() => ({ title: document.title, vis: document.visibilityState, perm: window.Notification ? Notification.permission : 'no-Notification', hasNotifText: document.body.innerText.includes('DSH：测试通知'), tail: document.body.innerText.slice(-500) }));
console.log(JSON.stringify(r)); await p.close();