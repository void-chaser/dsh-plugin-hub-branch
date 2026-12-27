import { delay } from '../../../scripts/env.mjs';
import { connect, saveJson, api } from './lib-usage.mjs';
import { openAdaptersPanel, setAdapterInput, clickButtonText, installFetchTap, readFetchTap, dialogTailText, waitFor } from './ui-adapter-helpers.mjs';
import { SNAPSHOT_FN } from '../../../scripts/lib/ui.mjs';
const file = process.argv[2]; const tag = process.argv[3] || 'b';
const page = await connect();
await installFetchTap(page);
await readFetchTap(page);
const ready = await openAdaptersPanel(page);
if (!ready) { console.log('NOT READY'); await page.close(); process.exit(2); }
console.log('set', JSON.stringify(await setAdapterInput(page, file))); await delay(250);
console.log('detect', JSON.stringify(await clickButtonText(page, '检测文件'))); await delay(1400);
let d = await dialogTailText(page); console.log('INSPECT TAIL\n' + d.slice(-700));
await page.screenshot('u-11-inspect-'+tag);
const before = await page.eval(() => { const b=[...document.querySelectorAll('button')].find(x=>(x.innerText||'').trim()==='确认添加'); return b ? !b.disabled : null; });
console.log('confirm enabled before:', before);
if (before) { console.log('confirm', JSON.stringify(await clickButtonText(page, '确认添加'))); await delay(1600); }
d = await dialogTailText(page); console.log('AFTER ADD TAIL\n' + d.slice(-1700));
await page.screenshot('u-12-after-add-'+tag);
const tap = await readFetchTap(page); saveJson('ui-add-'+tag+'-fetch-tap.json', tap);
console.log('TAP STATS', tap.filter(x=>/adapters\/(add|inspect)/.test(x.url)).map(x=>x.status+' '+x.url+' '+x.body.slice(0,400)).join('\n'));
const ad = await api(page, '/api/dsh-provider-usage/adapters.json'); saveJson('ui-add-'+tag+'-adapters.json', ad);
console.log('ENABLED', JSON.stringify(ad.json.enabled), 'errors', JSON.stringify(ad.json.errors).slice(0,500));
const st = await api(page, '/api/dsh-provider-usage/stats?provider=r4mock'); saveJson('ui-add-'+tag+'-stats.json', st); console.log('STATS', JSON.stringify(st.json).slice(0,800));
const s = await page.eval(SNAPSHOT_FN); saveJson('ui-add-'+tag+'-dom.json', {tail: s.dialogs[0]?.text?.slice(-1600), inputs: s.inputs});
await page.close();