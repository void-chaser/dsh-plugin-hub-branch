// Round-4: add local webhook channel through the real settings UI; check secret masking.
import fs from 'node:fs'; import path from 'node:path';
import { NLOGS, delay } from './env.mjs';
import { ensureBrowser, attachByUrl, clickText, clickSelector, setInputValue, hostUrl, readState } from './lib/ui.mjs';
import { openNotifier, dialogText, waitText, apiGet } from './lib/flows.mjs';
const result = { startedAt: new Date().toISOString(), steps: [] };
const log = (step, data) => { result.steps.push({ step, at: new Date().toISOString(), ...data }); console.log('[' + step + ']', JSON.stringify(data).slice(0, 900)); };
const hook = readState('webhook');
const readHooks = () => fs.readFileSync(hook.logFile, 'utf8').split('\n').filter(Boolean).map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean).filter(x => x.event !== 'listening');
const sumChannel = c => ({ id: c.id, type: c.type, enabled: c.enabled, name: c.name, preset: c.preset, url: c.url, auth: c.auth ? { kind: c.auth.kind, hasSecret: !!c.auth.secret || !!c.auth.token || !!c.auth.value } : undefined, keys: Object.keys(c) });
let page;
try {
  const browser = await ensureBrowser();
  page = await attachByUrl(browser.port, new URL(hostUrl('notifier')).origin);
  await page.setViewport(1280, 900); await delay(300);
  await page.send('Page.reload', {}); await delay(2500);
  await openNotifier(page);
  await clickText(page, '通知频道', { selector: 'button,[role=tab]' }); await delay(900);
  const before = await apiGet(page, '/api/dsh-notifier/config');
  log('before', { nChannels: before.body?.effective?.channels?.length });

  await clickText(page, '添加 Webhook', { selector: 'button', exact: false }); await delay(800);
  await setInputValue(page, 'select[aria-label="预设"]', 'custom'); await delay(600);
  const afterPreset = await page.eval(() => ({ preset: document.querySelector('select[aria-label="预设"]')?.value, tpl: document.querySelector('textarea[id^="dn-tpl"]')?.value, auth: document.querySelector('select[aria-label="认证"]')?.value, fields: [...document.querySelectorAll('input,select,textarea')].slice(-16).map(i => ({ a: i.getAttribute('aria-label'), v: i.type === 'password' ? '***' : String(i.value || '').slice(0, 80) })) }));
  log('after-preset', afterPreset);
  await setInputValue(page, 'input[aria-label="显示名称"]', 'R4 本地接收器');
  await setInputValue(page, 'input[aria-label="目标 URL"]', hook.url);
  await setInputValue(page, 'input[aria-label="请求头名（如 X-Gotify-Key）"]', 'X-R4-Auth');
  await setInputValue(page, 'input[aria-label="原样发送的请求头值"]', 'local-test-token-rc4');
  await clickSelector(page, 'input[type=checkbox][aria-label="启用频道：R4 本地接收器"]'); await delay(300);
  const draft = await page.eval(() => ({ enabled: document.querySelector('input[type=checkbox][aria-label="启用频道：R4 本地接收器"]')?.checked, name: document.querySelector('input[aria-label="显示名称"]')?.value, url: document.querySelector('input[aria-label="目标 URL"]')?.value, tplLen: (document.querySelector('textarea[id^="dn-tpl"]')?.value || '').length }));
  log('draft-filled', draft);
  await page.screenshot('n-21-webhook-draft-filled');

  await clickText(page, '保存频道', { selector: 'button' });
  let after = null;
  for (let i = 0; i < 30; i++) { const g = await apiGet(page, '/api/dsh-notifier/config'); after = g; if ((g.body?.effective?.channels || []).length > 2) break; await delay(200); }
  await delay(500);
  const rawCfg = JSON.stringify(after.body);
  log('after-save', { revision: after.body?.revision, channels: (after.body?.effective?.channels || []).map(sumChannel), secretPlaintextLeakedInGetConfig: rawCfg.includes('local-test-token-rc4') });
  await page.screenshot('n-22-webhook-saved');
  const saveText = await dialogText(page);
  log('save-text-tail', { tail: saveText.slice(-200) });

  const hookBefore = readHooks().length;
  // click the webhook card's own 发送测试 (last visible exact '发送测试' button)
  const sendBtn = await page.eval(() => {
    const bs = [...document.querySelectorAll('button')].filter(b => b.innerText.trim() === '发送测试' && b.getBoundingClientRect().width > 0);
    const b = bs[bs.length - 1]; if (!b) return null; b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2, count: bs.length, cardText: (b.closest('[class]')?.innerText || '').slice(0, 200) };
  });
  log('send-button', sendBtn);
  if (!sendBtn) throw new Error('webhook 发送测试 button not found');
  await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: Math.round(sendBtn.x), y: Math.round(sendBtn.y) });
  await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: Math.round(sendBtn.x), y: Math.round(sendBtn.y), button: 'left', clickCount: 1 });
  await delay(60);
  await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: Math.round(sendBtn.x), y: Math.round(sendBtn.y), button: 'left', clickCount: 1 });
  await delay(1500);
  let hooks = readHooks();
  for (let i = 0; i < 20 && hooks.length === hookBefore; i++) { await delay(300); hooks = readHooks(); }
  log('receiver-after-test', { newRequests: hooks.length - hookBefore, requests: hooks.slice(hookBefore).map(h => ({ method: h.method, url: h.url, contentType: h.contentType, headerNames: h.headerNames, body: h.body })) });
  await page.screenshot('n-23-after-send-test');
  const afterTestText = await dialogText(page);
  log('after-test-text-tail', { tail: afterTestText.slice(-400) });

  // history tab
  await clickText(page, '通知记录', { selector: 'button,[role=tab]', exact: false }); await delay(1000);
  const histText = await dialogText(page);
  const hist = await apiGet(page, '/api/dsh-notifier/history');
  log('history', { apiStatus: hist.status, apiKeys: hist.body ? Object.keys(hist.body) : null, nRecords: hist.body?.records?.length, uiTail: histText.slice(-1400) });
  await page.screenshot('n-24-notifier-history');
  result.historySample = hist.body?.records?.slice(0, 5);

  const ch = (after.body?.effective?.channels || []).find(c => c.type === 'webhook' || c.type === 'raw' || c.id !== 'browser' && c.id !== 'system');
  result.ok = !!((after.body?.effective?.channels || []).length > 2 && ch && ch.enabled === true && hooks.length === hookBefore + 1 && (hist.body?.records?.length || 0) >= 1 && !rawCfg.includes('local-test-token-rc4'));
  result.summary = { channelsAfter: (after.body?.effective?.channels || []).map(c => c.type + ':' + c.id + ':' + c.enabled), newWebhookRequests: hooks.length - hookBefore, historyRecords: hist.body?.records?.length || 0, getConfigMasksHeaderSecret: !rawCfg.includes('local-test-token-rc4') };
} catch (e) { result.error = String(e && e.stack || e).slice(0, 2000); try { await page.screenshot('n-webhook-error'); } catch {} }
try { await page?.close(); } catch {}
fs.writeFileSync(path.join(NLOGS, 'notifier-07-webhook-add.json'), JSON.stringify(result, null, 2));
console.log('RESULT', JSON.stringify({ ok: result.ok, summary: result.summary, error: result.error }));
process.exitCode = result.ok ? 0 : 1;