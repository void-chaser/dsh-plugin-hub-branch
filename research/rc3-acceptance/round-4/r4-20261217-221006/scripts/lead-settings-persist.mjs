import fs from 'node:fs'; import path from 'node:path';
import { R4, delay } from './env.mjs';
import { ensureBrowser, attachFirstPage, hostUrl, stopHost, startHost, readState } from './lib/ui.mjs';
const b=await ensureBrowser(); const page=await attachFirstPage(b.port); await page.setViewport(1280,900);
const out={stages:[]}; const rec=(name,data)=>{out.stages.push({name,at:new Date().toISOString(),...data}); console.log('##',name,JSON.stringify(data).slice(0,1400));};
async function goto(){ await page.goto(hostUrl('a'),2000); await delay(1100); }
async function openSettings(){
  let y=await page.eval(()=>[...document.querySelectorAll('[role=dialog]')].some(d=>/^(?:General settings|通用设置|Settings|设置)/.test(d.innerText)));
  if(y) return true;
  await page.eval(()=>{const b=[...document.querySelectorAll('button')].find(b=>/^(Account menu|账号菜单)$/.test(b.getAttribute('aria-label')||'')); b?.click();}); await delay(500);
  await page.eval(()=>{const i=[...document.querySelectorAll('[role=menuitem]')].find(e=>/^(Settings|设置)(\n|$)/.test(e.innerText.trim())); i?.click();}); await delay(1000);
  return await page.eval(()=>[...document.querySelectorAll('[role=dialog]')].some(d=>/^(?:General settings|通用设置|Settings|设置)/.test(d.innerText)));
}
await goto(); rec('start',{url:page.url?.()||null,body: (await page.eval(()=>document.body.innerText)).slice(0,300)});
let ok=await openSettings(); rec('openSettings-en',{ok,dialog:(await page.eval(()=>[...document.querySelectorAll('[role=dialog]')].map(d=>d.innerText.slice(0,500)).join('|')))});
if(!ok) throw new Error('settings did not open');
const beforeLang=await page.eval(()=>{const d=[...document.querySelectorAll('[role=dialog]')].find(d=>/^(?:General settings|通用设置|Settings|设置)/.test(d.innerText)); return d?[...d.querySelectorAll('button')].map(b=>(b.innerText||'').trim()).filter(t=>t&&t.length<30).slice(0,30):null;}); rec('beforeLangButtons',beforeLang);
await page.eval(()=>{const d=[...document.querySelectorAll('[role=dialog]')].find(d=>/^(?:General settings|通用设置|Settings|设置)/.test(d.innerText)); const b=[...d.querySelectorAll('button')].find(b=>/^(English|中文|简体中文)$/.test((b.innerText||'').trim())); b?.click();}); await delay(500);
const options=await page.eval(()=>[...document.querySelectorAll('[role=option],[role=menuitem],[role=menuitemradio],button')].map(e=>({t:(e.innerText||'').trim().slice(0,80),r:e.getAttribute('role')})).filter(x=>x.t && x.t.length<40)); rec('languageOptions',{options:options.slice(0,60)});
const chosen=await page.eval(()=>{ const els=[...document.querySelectorAll('[role=option],[role=menuitem],[role=menuitemradio]')].filter(e=>/^(简体中文|中文|Chinese \(Simplified\)|Chinese)$/.test((e.innerText||'').trim())); for(const e of els){e.click(); return e.innerText.trim();} return null; }); rec('clickedChinese',{chosen}); await delay(1000);
const afterLang=await page.eval(()=>({dialogs:[...document.querySelectorAll('[role=dialog]')].map(d=>d.innerText.slice(0,300)),body:document.body.innerText.slice(0,500)})); rec('afterLanguageClick',afterLang);
const dialogAfter=await page.eval(()=>[...document.querySelectorAll('[role=dialog]')].map(d=>d.innerText.slice(0,1200)).join('|')); rec('dialogAfterLang',{dialogAfter});
await page.screenshot('r4-11-settings-language-zh');
await page.eval(()=>{const d=[...document.querySelectorAll('[role=dialog]')].find(d=>/通用设置|General settings/.test(d.innerText)); const b=d&&[...d.querySelectorAll('button')].find(b=>/^(关闭|Close)$/.test((b.innerText||'').trim())); b?.click();}); await delay(500);
await goto(); const afterReload=await page.eval(()=>document.body.innerText.slice(0,400)); rec('afterRefresh',{body:afterReload,zh:afterReload.includes('新建会话')||afterReload.includes('工作区')||afterReload.includes('插件')});
await page.screenshot('r4-12-after-refresh-zh');
const st0=readState('host-a'); rec('hostBeforeRestart',{pid:st0?.pid,origin:st0?.origin});
stopHost('a',{}); await delay(800); if(st0?.pid) console.log('stopped'); const st=await startHost('a'); rec('hostRestarted',{pid:st.pid,origin:st.origin});
await goto(); const afterRestart=await page.eval(()=>document.body.innerText.slice(0,400)); rec('afterHostRestart',{body:afterRestart,zh:afterRestart.includes('新建会话')||afterRestart.includes('工作区')||afterRestart.includes('插件')});
await page.screenshot('r4-13-after-restart-zh');
const ok2=await openSettings(); const dialogRestart=await page.eval(()=>[...document.querySelectorAll('[role=dialog]')].map(d=>d.innerText.slice(0,500)).join('|')); rec('settingsAfterRestart',{ok:ok2,dialogRestart}); await page.screenshot('r4-14-settings-after-restart-zh');
out.persisted=afterRestart.includes('新建会话')||afterRestart.includes('插件');
fs.writeFileSync(path.join(R4,'logs','lead-settings-persist.json'),JSON.stringify(out,null,2));
process.exit(out.persisted?0:2);
