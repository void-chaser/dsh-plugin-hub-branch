// Round-4 host + Edge CDP control library. Namespaced by R4_NS (default lead).
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import { R4, DSH_BIN, NODE, EDGE, slot, delay, cleanLine, cleanText } from '../env.mjs';
const NS = process.env.R4_NS || 'lead';
const IS_LEAD = NS === 'lead';

const stateDir = path.join(R4, 'temp', 'state-' + NS);
const rawDir = path.join(R4, 'temp', 'raw-logs-' + NS);
const shotDir = IS_LEAD ? path.join(R4, 'screenshots') : path.join(R4, 'screenshots', NS);
const pubLogDir = IS_LEAD ? path.join(R4, 'logs') : path.join(R4, 'logs', 'subagents', NS);
fs.mkdirSync(stateDir, { recursive: true });
fs.mkdirSync(rawDir, { recursive: true });
fs.mkdirSync(shotDir, { recursive: true });
fs.mkdirSync(pubLogDir, { recursive: true });

export function alive(pid) { try { process.kill(pid, 0); return true; } catch { return false; } }

export async function freePort() {
  const lo = Number(process.env.R4_PORT_MIN || 0), hi = Number(process.env.R4_PORT_MAX || 0);
  if (lo > 0 && hi >= lo) {
    for (let p = lo; p <= hi; p++) {
      const ok = await new Promise(resolve => {
        const s = net.createServer();
        s.once('error', () => resolve(false));
        s.listen(p, '127.0.0.1', () => s.close(() => resolve(true)));
      });
      if (ok) return p;
    }
    throw new Error('no free port in assigned range ' + lo + '-' + hi);
  }
  return await new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
}

async function getJson(url, timeout = 2000) {
  const r = await fetch(url, { signal: AbortSignal.timeout(timeout) });
  if (!r.ok) throw new Error('http ' + r.status);
  return await r.json();
}

function stateFile(name) { return path.join(stateDir, name + '.json'); }
export function readState(name) { try { return JSON.parse(fs.readFileSync(stateFile(name), 'utf8')); } catch { return null; } }
export function writeState(name, value) { fs.writeFileSync(stateFile(name), JSON.stringify(value, null, 2)); }

export function hostUrl(s) {
  const p = path.join(stateDir, 'host-' + s + '.secret.json');
  return JSON.parse(fs.readFileSync(p, 'utf8')).url;
}

function readLog(file) { try { return fs.readFileSync(file, 'utf8'); } catch { return ''; } }

export async function startHost(s, opts = {}) {
  const x = slot(s);
  for (const d of [x.home, x.agents, x.cwd, x.tmp]) fs.mkdirSync(d, { recursive: true });
  const name = 'host-' + s + (opts.tag ? '-' + opts.tag : '');
  const prev = readState(name);
  if (prev && alive(prev.pid)) return prev;
  const outFile = path.join(rawDir, name + '.out.log');
  const errFile = path.join(rawDir, name + '.err.log');
  const fdOut = fs.openSync(outFile, 'w');
  const fdErr = fs.openSync(errFile, 'w');
  const args = [DSH_BIN, '--profile', x.profile, '--host', '127.0.0.1', '--port', String(opts.port ?? 0), '--no-open'];
  const env = { ...process.env, ...x.env, ...(opts.env ?? {}) };
  delete env.DSH_SESSION; delete env.DSH_WEB_URL;
  const child = spawn(NODE, args, { cwd: x.cwd, env, stdio: ['ignore', fdOut, fdErr], detached: true, windowsHide: true });
  child.unref();
  fs.closeSync(fdOut); fs.closeSync(fdErr);
  let url = null;
  const deadline = Date.now() + (opts.timeoutMs ?? 90000);
  while (Date.now() < deadline) {
    const text = readLog(outFile) + '\n' + readLog(errFile);
    const m = text.match(/dsh web: (https?:\/\/[^\s]+)/);
    if (m) { url = m[1]; break; }
    if (!alive(child.pid)) break;
    await delay(200);
  }
  if (!url) {
    const text = cleanText(readLog(outFile) + '\n' + readLog(errFile));
    throw new Error('host did not print access URL. pid=' + child.pid + ' alive=' + alive(child.pid) + '\n' + text.slice(-3000));
  }
  let parsed; try { parsed = new URL(url); } catch { parsed = null; }
  const st = { pid: child.pid, slot: s, tag: opts.tag ?? null, profileDir: x.profileDir, startedAt: new Date().toISOString(), origin: parsed ? parsed.origin : null };
  writeState(name, st);
  fs.writeFileSync(path.join(stateDir, name + '.secret.json'), JSON.stringify({ url }));
  fs.writeFileSync(path.join(pubLogDir, name + '.log'), cleanText(readLog(outFile) + '\n' + readLog(errFile)) + '\n');
  return st;
}

export function stopHost(s, opts = {}) {
  const name = 'host-' + s + (opts.tag ? '-' + opts.tag : '');
  const st = readState(name);
  if (!st) return { stopped: false, reason: 'no state' };
  const r = spawnSync('taskkill', ['/PID', String(st.pid), '/T', ...(opts.graceful ? [] : ['/F'])], { encoding: 'utf8' });
  return { pid: st.pid, exit: r.status, out: (r.stdout || '').trim(), err: (r.stderr || '').trim() };
}

export async function waitPortFree(port, ms = 20000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (!(await portOpen(port))) return true; await delay(200); }
  return false;
}
export async function portOpen(port) { try { await new Promise((res, rej) => { const s = net.connect({ host: '127.0.0.1', port }, () => { s.end(); res(); }); s.once('error', rej); }); return true; } catch { return false; } }

// ---------------- Browser (Edge headless) ----------------
export async function ensureBrowser() {
  const name = 'browser';
  const prev = readState(name);
  if (prev && prev.port) { try { await getJson('http://127.0.0.1:' + prev.port + '/json/version', 1500); return prev; } catch {} }
  const port = await freePort();
  const profileDir = path.join(R4, 'temp', 'browser-profile-' + NS);
  fs.mkdirSync(profileDir, { recursive: true });
  const btmp = path.join(R4, 'temp', 'browser-' + NS + '-tmp');
  fs.mkdirSync(btmp, { recursive: true });
  const args = ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--disable-dev-shm-usage',
    '--disable-extensions', '--disable-component-extensions-with-background-pages', '--disable-background-networking', '--disable-sync', '--disable-default-apps',
    '--no-service-autorun', '--force-device-scale-factor=1', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
    '--remote-debugging-address=127.0.0.1', '--remote-debugging-port=' + port, '--user-data-dir=' + profileDir,
    '--remote-allow-origins=*', '--window-size=1280,900', 'about:blank'];
  const child = spawn(EDGE, args, { stdio: 'ignore', detached: true, windowsHide: true, env: { ...process.env, TEMP: btmp, TMP: btmp, TMPDIR: btmp } });
  child.unref();
  const end = Date.now() + 30000;
  while (Date.now() < end) {
    try { await getJson('http://127.0.0.1:' + port + '/json/version', 1000); break; } catch {}
    await delay(250);
  }
  const st = { pid: child.pid, port, profileDir };
  writeState(name, st);
  return st;
}

export function stopBrowser() {
  const st = readState('browser');
  if (!st) return;
  spawnSync('taskkill', ['/PID', String(st.pid), '/T', '/F'], { encoding: 'utf8' });
}

export async function listPages(port) {
  const all = await getJson('http://127.0.0.1:' + port + '/json/list');
  return all.filter(t => t.type === 'page');
}
export async function newPage(port, url = 'about:blank') {
  const r = await fetch('http://127.0.0.1:' + port + '/json/new?' + encodeURIComponent(url), { method: 'PUT' });
  if (!r.ok) throw new Error('new tab failed ' + r.status);
  return await r.json();
}
export async function closeTarget(port, targetId) {
  await fetch('http://127.0.0.1:' + port + '/json/close/' + targetId).catch(() => {});
}

export class Page {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.seq = 0;
    this.pending = new Map();
    this.events = [];
    this.listeners = new Map();
  }
  on(method, fn) {
    const arr = this.listeners.get(method) || []; arr.push(fn); this.listeners.set(method, arr);
  }
  static async attach(targetInfo) {
    const p = new Page(targetInfo.webSocketDebuggerUrl);
    await p.open();
    return p;
  }
  async open() {
    this.ws = new WebSocket(this.wsUrl);
    await new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true });
      this.ws.addEventListener('error', (...a) => reject(new Error('ws error')), { once: true });
    });
    this.ws.addEventListener('message', ev => {
      let data; try { data = JSON.parse(ev.data); } catch { return; }
      if (data.id && this.pending.has(data.id)) {
        const p = this.pending.get(data.id); this.pending.delete(data.id);
        if (data.error) p.reject(new Error('CDP ' + data.error.message)); else p.resolve(data.result ?? {});
      } else if (data.method && this.listeners.has(data.method)) {
        for (const fn of this.listeners.get(data.method)) { try { fn(data.params || {}); } catch {} }
      } else if (data.method === 'Runtime.consoleAPICalled' && ['error', 'warning', 'warn'].includes(data.params.type)) {
        this.events.push({ type: data.params.type, text: (data.params.args ?? []).map(a => a.value ?? a.description ?? '').join(' ').slice(0, 500) });
      } else if (data.method === 'Runtime.exceptionThrown') {
        this.events.push({ type: 'exception', text: (data.params.exceptionDetails?.exception?.description ?? data.params.exceptionDetails?.text ?? 'exception').slice(0, 500) });
      } else if (data.method === 'Log.entryAdded' && ['error'].includes(data.params.entry.level)) {
        this.events.push({ type: 'log-' + data.params.entry.level, text: String(data.params.entry.text).slice(0, 500) });
      }
    });
    await this.send('Page.enable');
    await this.send('Runtime.enable');
    await this.send('Log.enable');
  }
  send(method, params = {}) {
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(fn, ...args) {
    const src = typeof fn === 'function' ? '(' + fn.toString() + ')(' + args.map(a => JSON.stringify(a)).join(',') + ')' : fn;
    const r = await this.send('Runtime.evaluate', { expression: src, returnByValue: true, awaitPromise: true, userGesture: true });
    if (r.exceptionDetails) throw new Error('page eval failed: ' + (r.exceptionDetails.exception?.description ?? r.exceptionDetails.text ?? 'unknown'));
    return r.result?.value;
  }
  async goto(url, waitMs = 2500) {
    await this.send('Page.navigate', { url });
    const end = Date.now() + 30000;
    while (Date.now() < end) {
      try { if ((await this.eval(() => document.readyState)) === 'complete') break; } catch {}
      await delay(200);
    }
    await delay(waitMs);
  }
  async screenshot(name, fullPage = false) {
    const r = await this.send('Page.captureScreenshot', { format: 'png', fromSurface: true, captureBeyondViewport: fullPage });
    const file = path.join(shotDir, name + '.png');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, Buffer.from(r.data, 'base64'));
    return file;
  }
  async setViewport(width, height) {
    await this.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  }
  async close() { try { this.ws.close(); } catch {} }
  takeEvents() { const e = this.events.slice(); this.events = []; return e; }
}
export async function attachFirstPage(port, opts = {}) {
  const pages = await listPages(port);
  if (!pages.length) throw new Error('no page targets');
  const pg = await Page.attach(pages[0]);
  if (opts.viewport !== false) { await pg.setViewport(opts.width ?? 1280, opts.height ?? 900); await delay(350); }
  return pg;
}
export async function attachByUrl(port, includes) {
  const pages = await listPages(port);
  const p = pages.find(x => (x.url || '').includes(includes));
  if (!p) return null;
  return await Page.attach(p);
}

// Convenience: snapshot the visible UI text + interactive elements (safe, no tokens in hrefs).
export const SNAPSHOT_FN = () => {
  const vis = el => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const btns = [...document.querySelectorAll('button,[role=button],[role=tab],[role=menuitem],[role=switch]')].filter(vis).map(b => ({ tag: b.tagName, role: b.getAttribute('role'), text: (b.innerText || '').trim().slice(0, 80), aria: b.getAttribute('aria-label'), title: b.getAttribute('title'), disabled: b.disabled ?? b.getAttribute('aria-disabled') ?? false, pressed: b.getAttribute('aria-pressed') ?? b.getAttribute('aria-checked') ?? null, id: b.id || null, cls: (b.className && typeof b.className === 'string' ? b.className.slice(0, 80) : '') }));
  const inputs = [...document.querySelectorAll('input,textarea,select')].filter(vis).map(i => ({ tag: i.tagName, type: i.type, name: i.name || null, id: i.id || null, placeholder: i.placeholder || null, aria: i.getAttribute('aria-label'), value: i.type === 'password' ? '***' : String(i.value ?? '').slice(0, 120), checked: i.checked ?? null, disabled: i.disabled ?? false }));
  const dialogs = [...document.querySelectorAll('[role=dialog],[role=alertdialog],dialog[open]')].filter(vis).map(d => ({ role: d.getAttribute('role'), text: (d.innerText || '').slice(0, 1500) }));
  return { title: document.title, url: location.origin + location.pathname + location.hash, body: (document.body?.innerText || '').slice(0, 8000), buttons: btns.slice(0, 200), inputs: inputs.slice(0, 100), dialogs, width: innerWidth, height: innerHeight, location: { origin: location.origin, path: location.pathname, hash: location.hash ? location.hash.slice(0, 30) + '…' : '' } };
};
// ---------------- interaction helpers ----------------
export async function waitUntil(page, fn, args = [], timeoutMs = 10000, interval = 250) {
  const end = Date.now() + timeoutMs;
  let last;
  while (Date.now() < end) {
    try { last = await page.eval(fn, ...args); if (last) return last; } catch (e) { last = String(e).slice(0, 200); }
    await delay(interval);
  }
  return null;
}

export async function rectOfText(page, text, opts = {}) {
  const exact = opts.exact ?? true;
  const tags = opts.selector ?? 'button,[role=button],[role=tab],[role=menuitem],[role=option],[role=switch],a,label,[role=checkbox]';
  return await page.eval((text, exact, tags) => {
    const visible = el => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
    let els = [...document.querySelectorAll(tags)].filter(visible);
    let m = els.filter(el => { const t = (el.innerText || el.getAttribute('aria-label') || el.getAttribute('title') || '').trim(); return exact ? t === text : t.includes(text); });
    if (!m.length) {
      const all = [...document.querySelectorAll('body *')].filter(visible).filter(el => { const t = (el.innerText || '').trim(); return exact ? t === text : t.includes(text); });
      all.sort((a, b) => a.innerText.length - b.innerText.length);
      if (all.length) m = [all[0]];
    }
    if (!m.length) return { found: false, count: 0 };
    const b = m[0];
    b.scrollIntoView({ block: 'center', inline: 'center' });
    const r = b.getBoundingClientRect();
    return { found: true, count: m.length, x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, h: r.height, text: (b.innerText || '').trim().slice(0, 120), disabled: b.disabled ?? b.getAttribute('aria-disabled') ?? false, tag: b.tagName };
  }, text, exact, tags);
}

export async function clickAt(page, x, y, opts = {}) {
  await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: opts.button ?? 'left', clickCount: opts.clickCount ?? 1 });
  await delay(opts.holdMs ?? 60);
  await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: opts.button ?? 'left', clickCount: opts.clickCount ?? 1 });
  if (opts.waitMs !== 0) await delay(opts.waitMs ?? 700);
}

export async function clickText(page, text, opts = {}) {
  let r = await rectOfText(page, text, opts);
  for (let i = 0; i < 10 && !r.found && opts.waitMs !== 0; i++) { await delay(300); r = await rectOfText(page, text, opts); }
  if (!r.found) throw new Error('clickText: text not found: ' + text);
  await clickAt(page, Math.round(r.x), Math.round(r.y), opts);
  return r;
}

export async function clickSelector(page, selector, opts = {}) {
  const r = await page.eval((sel) => { const el = document.querySelector(sel); if (!el) return null; el.scrollIntoView({ block: 'center', inline: 'center' }); const b = el.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2, text: (el.innerText || '').slice(0, 80) }; }, selector);
  if (!r) throw new Error('selector not found: ' + selector);
  await clickAt(page, Math.round(r.x), Math.round(r.y), opts);
  return r;
}

export async function setInputValue(page, selector, value) {
  const ok = await page.eval((sel, value) => {
    const el = document.querySelector(sel);
    if (!el) return false;
    el.focus();
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : (el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype);
    const desc = Object.getOwnPropertyDescriptor(proto, 'value');
    desc.set.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }, selector, value);
  if (!ok) throw new Error('setInputValue: selector not found ' + selector);
  await delay(200);
}