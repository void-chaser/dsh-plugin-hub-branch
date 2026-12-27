import { connect } from './lib-usage.mjs';
const page=await connect();
const info=await page.eval(() => [...document.querySelectorAll('input.dou-switch')].map(i=>{ let cur=i.parentElement; let chain=[]; for(let k=0;k<5&&cur;k++){chain.push({tag:cur.tagName,cls:(cur.className||'').toString().slice(0,60),text:(cur.innerText||'').replace(/\n/g,' | ').slice(0,150)});cur=cur.parentElement;} return {checked:i.checked, title:i.closest('label')?.title, chain}; }));
console.log(JSON.stringify(info,null,1).slice(0,4000));
await page.close();