import { delay } from '../../../scripts/env.mjs';
import { connect, saveJson } from './lib-usage.mjs';
import { dialogTailText } from './ui-adapter-helpers.mjs';
const page=await connect();
const info = await page.eval(() => [...document.querySelectorAll('input')].map((i,idx)=>({idx,type:i.type,cls:i.className,checked:i.checked,aria:i.getAttribute('aria-label'),title:i.title,parentText:(i.closest('label,div,li')?.innerText||'').replace(/\n/g,' | ').slice(0,200), outer: i.outerHTML.slice(0,400), parentHtml: i.parentElement?.outerHTML.slice(0,500)})));
console.log(JSON.stringify(info,null,1).slice(0,6000));
console.log(await dialogTailText(page));
await page.close();