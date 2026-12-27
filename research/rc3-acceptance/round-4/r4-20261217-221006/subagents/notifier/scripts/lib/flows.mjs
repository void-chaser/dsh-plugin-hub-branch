// Notifier slot UI flows (Chinese UI text, copied pattern from round-3 flows).
import { delay } from '../env.mjs';
import { clickText, clickSelector } from './ui.mjs';
export async function dismissOnboarding(page) {
  for (let i = 0; i < 8; i++) {
    const t = await page.eval(() => document.body.innerText);
    if (t.includes('预览版说明')) { await clickText(page, '继续'); await delay(900); continue; }
    if (t.includes('开始使用') && t.includes('添加 API Key')) {
      const ok = await page.eval(() => { const d=[...document.querySelectorAll('[role=dialog]')].find(d=>d.innerText.includes('添加 API Key')); const b=d && d.querySelector('button[aria-label="关闭"]'); if (b) { b.click(); return true; } return false; });
      if (!ok) await clickText(page, '关闭');
      await delay(900); continue;
    }
    break;
  }
}
export async function openSettings(page) {
  await dismissOnboarding(page);
  const has = await page.eval(() => [...document.querySelectorAll('[role=dialog]')].some(d => d.innerText.includes('通用设置')));
  if (!has) {
    await clickSelector(page, 'button[aria-label="账号菜单"]');
    await delay(500);
    await clickText(page, '设置', { selector: '[role=menuitem]', exact: false });
    await delay(1000);
  }
}
export async function openNotifier(page) {
  await openSettings(page);
  await clickText(page, '通知中心', { selector: 'button,[role=tab]' });
  await delay(1000);
  await clickText(page, '通知事件', { selector: 'button,[role=tab]', exact: false });
  await delay(700);
}
export async function closeSettings(page) {
  await page.eval(() => { const btns=[...document.querySelectorAll('button')].filter(b=>b.innerText.trim()==='关闭' && b.getBoundingClientRect().width>0); btns[0]?.click(); });
  await delay(500);
}
export async function apiGet(page, path) {
  return await page.eval(async (p) => {
    const r = await fetch(p, { headers: { accept: 'application/json' } });
    let body = null; try { body = await r.json(); } catch { body = null; }
    return { status: r.status, body };
  }, path);
}
export async function apiSend(page, path, method, body) {
  return await page.eval(async (p, m, b) => {
    const r = await fetch(p, { method: m, headers: { 'content-type': 'application/json' }, body: b === null ? undefined : JSON.stringify(b) });
    let j = null; try { j = await r.json(); } catch {}
    return { status: r.status, body: j };
  }, path, method, body ?? null);
}
export function dialogText(page) {
  return page.eval(() => [...document.querySelectorAll('[role=dialog]')].map(d => d.innerText).join('\n====\n'));
}
export async function waitText(page, text, timeoutMs = 6000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const t = await dialogText(page);
    if (t.includes(text)) return true;
    await delay(200);
  }
  return false;
}
