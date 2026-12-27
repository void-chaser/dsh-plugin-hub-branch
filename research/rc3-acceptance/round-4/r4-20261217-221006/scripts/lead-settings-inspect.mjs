import { delay } from './env.mjs'; import { ensureBrowser, attachFirstPage, hostUrl } from './lib/ui.mjs';
const b=await ensureBrowser(); const page=await attachFirstPage(b.port); await page.setViewport(1280,900);
await page.goto(hostUrl('a'),2000); await delay(1200);
const d0=await page.eval(()=>[...document.querySelectorAll('[role=dialog]')].map(d=>d.innerText.slice(0,80))); console.log('dialogs before',d0);
let opened=await page.eval(()=>[...document.querySelectorAll('[role=dialog]')].some(d=>/General settings|通用设置|Settings/.test(d.innerText)));
if(!opened){ const acct=await page.eval(()=>{const bs=[...document.querySelectorAll('button')].filter(b=>/Account menu|账号菜单/.test(b.getAttribute('aria-label')||'')); bs[0]?.click(); return bs.length;}); console.log('account click',acct); await delay(700);
 const texts=await page.eval(()=>[...document.querySelectorAll('[role=menuitem]')].map(e=>e.innerText)); console.log('menuitems',texts);
 const cl=await page.eval(()=>{const i=[...document.querySelectorAll('[role=menuitem]')].find(e=>/^Settings|^设置/.test(e.innerText.trim())); if(i){i.click(); return true;} return false;}); console.log('clicked settings',cl); await delay(1200); }
const out=await page.eval(()=>{ const ds=[...document.querySelectorAll('[role=dialog]')]; const d=ds.find(x=>/General settings|通用设置|Settings|设置/.test(x.innerText))||ds[0]; if(!d) return {none:true,body:document.body.innerText.slice(0,200)};
  const els=[...d.querySelectorAll('button,input,select,textarea,[role=combobox],[role=switch],[role=tab]')].map(e=>({tag:e.tagName,type:e.type||null,role:e.getAttribute('role'),t:(e.innerText||'').trim().slice(0,60),a:e.getAttribute('aria-label'),v:'value' in e?String(e.value).slice(0,60):null,checked:'checked' in e?e.checked:null,ph:e.getAttribute('placeholder')})).filter(x=>x.t||x.a||x.ph||x.v);
  return {text:d.innerText.slice(0,2500),els:els.slice(0,160)}; });
console.log(JSON.stringify(out,null,1).slice(0,20000)); await page.screenshot('r4-10-settings-en'); await page.close();
