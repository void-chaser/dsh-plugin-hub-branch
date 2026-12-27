// Round-4 Notifier #3 (adapted from round-3 script, same UI flow, new slot/host): dual-tab optimistic concurrency (409 conflict) via real UI + real host API.
import fs from 'node:fs'; import path from 'node:path';
import { NLOGS, delay } from './env.mjs';
import { ensureBrowser, attachFirstPage, clickSelector, clickText, waitUntil, hostUrl, newPage, Page, listPages } from './lib/ui.mjs';
import { openNotifier, dialogText, waitText, apiGet } from './lib/flows.mjs';

const result = { startedAt: new Date().toISOString(), steps: [] };
const log = (step, data) => { result.steps.push({ step, at: new Date().toISOString(), ...data }); console.log('[' + step + ']', JSON.stringify(data).slice(0, 1200)); };
const browser = await ensureBrowser();
let page1, page2;
let createdId = null;
async function cfg(page) { const g = await apiGet(page, '/api/dsh-notifier/config'); return { status: g.status, rev: g.body?.revision, turnEnd: g.body?.effective?.notifyTurnEnd, taskError: g.body?.effective?.notifyTaskError, subagent: g.body?.effective?.notifySubagentDone }; }
async function checks(page) { return await page.eval(() => Object.fromEntries(['轮次完成','任务出错','子任务完成'].map(k => [k, document.querySelector('input[aria-label="事件开关：' + k + '"]')?.checked ?? null]))); }
try {
  page1 = await attachFirstPage(browser.port);
  await page1.send('Page.reload', {}); await delay(2500); await delay(800);
  await openNotifier(page1);
  log('p1-open', { cfg: await cfg(page1), checks: await checks(page1) });

  const target = await newPage(browser.port, 'about:blank');
  createdId = target.id;
  await delay(500);
  page2 = await Page.attach(target);
  await page2.setViewport(1280, 900); await delay(300);
  await page2.goto(hostUrl('notifier'), 2500);
  await openNotifier(page2);
  log('p2-open', { cfg: await cfg(page2), checks: await checks(page2) });

  // 1) page1 turns on 轮次完成 and saves (revision advances)
  const r0 = (await cfg(page1)).rev;
  await clickSelector(page1, 'input[aria-label="事件开关：轮次完成"]'); await delay(200);
  await clickText(page1, '保存', { selector: 'button' });
  const ok1 = await waitText(page1, '已保存', 8000);
  await delay(500);
  const c1 = await cfg(page1);
  log('p1-saved', { sawSaved: ok1, beforeRev: r0, after: c1, checks: await checks(page1) });
  await page1.screenshot('n-05-p1-saved-turnend');

  // 2) page2 has stale draft; it turns on 任务出错? no - toggle 轮次完成 too (same field) then save -> 409
  await clickSelector(page2, 'input[aria-label="事件开关：轮次完成"]'); await delay(200);
  const draftBefore = await checks(page2);
  await clickText(page2, '保存', { selector: 'button' });
  const sawConflict = await waitText(page2, '配置已在其他窗口被修改', 8000);
  await delay(400);
  const text2 = await dialogText(page2);
  const conflictText = text2.slice(-700);
  const draftAfter = await checks(page2);
  const c2 = await cfg(page2);
  log('p2-conflict', { sawConflict, draftBefore, draftAfter, cfgAfterConflict: c2, textTail: conflictText });
  await page2.screenshot('n-06-conflict-banner');
  const conflictBodyHasBanner = conflictText.includes('加载最新') && conflictText.includes('保留我的修改并覆盖');

  // 3) choose "加载最新（放弃我的修改）"
  await clickText(page2, '加载最新', { selector: 'button', exact: false });
  await delay(1200);
  const afterLoadLatest = { checks: await checks(page2), cfg: await cfg(page2), bodyHasLoaded: (await page2.eval(() => document.body.innerText)).includes('已加载最新配置') };
  log('p2-loadLatest', afterLoadLatest);
  await page2.screenshot('n-07-load-latest');

  // 4) build a second conflict: page1 reloads latest config, turns 轮次完成 off and saves
  const revAfterLoad = afterLoadLatest.cfg.rev;
  await page1.send('Page.reload', {}); await delay(2500);
  await openNotifier(page1);
  await page1.screenshot('n-07b-p1-reloaded');
  await clickSelector(page1, 'input[aria-label="事件开关：轮次完成"]'); await delay(200);
  await clickText(page1, '保存', { selector: 'button' });
  await waitText(page1, '已保存', 8000);
  await delay(500);
  const c3 = await cfg(page1);
  log('p1-second-save', { expectedBefore: revAfterLoad, after: c3, checks: await checks(page1) });

  // 5) page2 turns off 任务出错 and saves -> conflict -> choose overwrite
  await clickSelector(page2, 'input[aria-label="事件开关：任务出错"]'); await delay(200);
  const draft2 = await checks(page2);
  await clickText(page2, '保存', { selector: 'button' });
  const sawConflict2 = await waitText(page2, '配置已在其他窗口被修改', 8000);
  log('p2-second-conflict', { sawConflict2, draft: draft2 });
  await page2.screenshot('n-08-second-conflict');
  await clickText(page2, '保留我的修改并覆盖', { selector: 'button', exact: false });
  await delay(1500);
  await page2.screenshot('n-09-after-overwrite');
  const afterOverwrite = { checks: await checks(page2), cfg: await cfg(page2), textTail: (await dialogText(page2)).slice(-400), bodyHasSaved: (await page2.eval(() => document.body.innerText)).includes('已保存') };
  log('p2-after-overwrite', afterOverwrite);

  result.ok = !!(sawConflict && conflictBodyHasBanner && conflictText.includes('我的修改') && afterLoadLatest.cfg.turnEnd === true && afterLoadLatest.cfg.rev === c1.rev && sawConflict2 && afterOverwrite.cfg.turnEnd === false && afterOverwrite.cfg.taskError === false);
  result.summary = { revAfterP1Save: c1.rev, conflictShown: sawConflict, bannerActions: conflictBodyHasBanner, draftRetainedOnConflict: JSON.stringify(draftBefore) === JSON.stringify(draftAfter), loadLatestChecks: afterLoadLatest.checks, overwriteCfg: afterOverwrite.cfg };
} catch (e) { result.error = String(e && e.stack || e).slice(0, 2000); try { await page2?.screenshot('n-conflict-error'); } catch {} }
try { await page2?.close(); } catch {}
try { await page1?.close(); } catch {}
if (createdId) { try { await fetch('http://127.0.0.1:' + browser.port + '/json/close/' + createdId); } catch {} }
fs.writeFileSync(path.join(NLOGS, 'notifier-03-conflict.json'), JSON.stringify(result, null, 2));
console.log('RESULT', JSON.stringify({ ok: result.ok, summary: result.summary, error: result.error }));
process.exitCode = result.ok ? 0 : 1;