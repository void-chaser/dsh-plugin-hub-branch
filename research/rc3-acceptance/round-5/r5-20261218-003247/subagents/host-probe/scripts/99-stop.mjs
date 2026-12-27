import fs from 'node:fs'; import path from 'node:path';
import { HP, delay } from './env.mjs';
import { readState, alive, stopHost, stopBrowser, portOpen } from './ui.mjs';
const t0 = new Date().toISOString(); const out = { at: t0, steps: [] }; const add = (o) => { out.steps.push(o); console.log(JSON.stringify(o)); };
const hs = readState('host-mcp'); const st = stopHost('mcp'); await delay(1500); add({ what:'host', pid: hs.pid, stop: st, alive: alive(hs.pid), portOpen: await portOpen(hs.port) });
try { const br = stopBrowser(); add({ what:'browser', ...br }); } catch (e) { add({ what:'browser', error:String(e) }); }
const mk = readState('mock-llm'); try { process.kill(mk.pid); } catch (e) { add({what:'mock kill note', error:String(e)}); } await delay(800); add({ what:'mock', pid: mk.pid, alive: alive(mk.pid), portOpen: await portOpen(mk.port) });
add({ after: { hostPortOpen: await portOpen(hs.port), browserPortOpen: await portOpen(readState('browser').port) } });
fs.writeFileSync(path.join(HP,'logs','99-stop.json'), JSON.stringify(out,null,2));
console.log('WROTE', path.join(HP,'logs','99-stop.json'));
