import { createServer } from 'node:net';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const round = 'WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-2';
const edge = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const profileDir = path.join(round, 'temp/cdp-browser-a-profile');
const log = fs.readFileSync(path.join(round, 'logs/dsh-host-a.log'), 'utf8');
const webUrl = log.match(/dsh web: (https?:\/\/[^\s]+)/)?.[1];
if (!webUrl) throw new Error('Isolated DSH access URL not found');
fs.mkdirSync(profileDir, { recursive: true });

const portServer = createServer();
await new Promise((resolve, reject) => { portServer.once('error', reject); portServer.listen(0, '127.0.0.1', resolve); });
const port = portServer.address().port;
await new Promise(resolve => portServer.close(resolve));
const child = spawn(edge, [
  '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
  '--disable-dev-shm-usage', '--remote-debugging-address=127.0.0.1',
  `--remote-debugging-port=${port}`, `--user-data-dir=${profileDir}`, '--remote-allow-origins=*', 'about:blank',
], { stdio: 'ignore' });
let socket;
const pending = new Map();
const events = [];
let seq = 0;

async function waitJson(url, timeout = 15000) {
  const until = Date.now() + timeout;
  while (Date.now() < until) {
    if (child.exitCode !== null) throw new Error(`Edge exited early with code ${child.exitCode}`);
    try { const r = await fetch(url); if (r.ok) return await r.json(); } catch {}
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  throw new Error(`CDP endpoint timed out on 127.0.0.1:${port}`);
}
function command(method, params = {}) {
  const id = ++seq;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params }));
  });
}
async function evaluate(expression) {
  const r = await command('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.text ?? 'Runtime evaluation failed');
  return r.result?.result?.value;
}

try {
  console.log(`CDP waiting on loopback port ${port}`);
  await waitJson(`http://127.0.0.1:${port}/json/version`);
  console.log('CDP endpoint ready');
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  let target = targets.find(t => t.type === 'page');
  if (!target) {
    target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
  }
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  console.log('CDP websocket open');
  socket.addEventListener('message', event => {
    const data = JSON.parse(event.data);
    if (data.id && pending.has(data.id)) {
      const p = pending.get(data.id); pending.delete(data.id);
      if (data.error) p.reject(new Error(data.error.message)); else p.resolve(data.result ?? {});
    } else if (data.method === 'Runtime.exceptionThrown') {
      events.push({ type: 'exception', text: data.params.exceptionDetails?.text ?? 'exception' });
    } else if (data.method === 'Runtime.consoleAPICalled' && ['error', 'warn'].includes(data.params.type)) {
      events.push({ type: data.params.type, text: (data.params.args ?? []).map(a => a.value ?? a.description ?? '').join(' ').slice(0, 400) });
    }
  });
  await command('Page.enable');
  console.log('Page domain enabled');
  await command('Runtime.enable');
  console.log('Runtime domain enabled');
  await command('Page.navigate', { url: webUrl });
  console.log('Page navigation issued');
  await new Promise(resolve => setTimeout(resolve, 3500));
  const first = await evaluate(`(() => ({title:document.title, body:(document.body?.innerText||'').slice(0,5000), buttons:[...document.querySelectorAll('button')].map(b=>b.innerText.trim()).filter(Boolean).slice(0,80), links:[...document.querySelectorAll('a')].map(a=>({text:a.innerText.trim(),href:a.getAttribute('href')})).filter(a=>a.text).slice(0,80), rootInert:document.getElementById('root')?.inert ?? null, width:innerWidth,height:innerHeight}))()`);
  const dismissed = await evaluate(`(() => { const allow=new Set(['Configure later','Continue','稍后配置','继续']); const b=[...document.querySelectorAll('button')].find(x=>allow.has(x.innerText.trim())); if(!b)return null; const text=b.innerText.trim(); b.click(); return text; })()`);
  if (dismissed) await new Promise(resolve => setTimeout(resolve, 1200));
  const final = await evaluate(`(() => ({title:document.title, body:(document.body?.innerText||'').slice(0,8000), buttons:[...document.querySelectorAll('button')].map(b=>b.innerText.trim()).filter(Boolean).slice(0,100), links:[...document.querySelectorAll('a')].map(a=>({text:a.innerText.trim(),href:a.getAttribute('href')})).filter(a=>a.text).slice(0,100), rootInert:document.getElementById('root')?.inert ?? null, width:innerWidth,height:innerHeight}))()`);
  const shot = await command('Page.captureScreenshot', { format: 'png', fromSurface: true });
  const screenshot = path.join(round, 'screenshots/dsh-web-a.png');
  fs.writeFileSync(screenshot, Buffer.from(shot.data, 'base64'));
  console.log(JSON.stringify({
    browser: { executable: edge, headless: true, debugPort: port },
    url: new URL(webUrl).origin + new URL(webUrl).pathname,
    initial: first,
    onboardingDismissed: dismissed,
    final,
    consoleErrors: events,
    screenshot,
  }, null, 2));
} finally {
  try { socket?.close(); } catch {}
  try { child.kill(); } catch {}
}
