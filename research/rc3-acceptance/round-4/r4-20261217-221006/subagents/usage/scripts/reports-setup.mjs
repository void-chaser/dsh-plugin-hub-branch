process.env.R4_NS='usage'; process.env.R4_PORT_MIN='9250'; process.env.R4_PORT_MAX='9289';
const fs=await import('node:fs'); const path=await import('node:path');
const { connect, saveJson, api }=await import('./lib-usage.mjs');
const { hostUrl }=await import('../../../scripts/lib/ui.mjs');
let page;
const HOST='http://127.0.0.1:9252'; const RECV='http://127.0.0.1:9254/hook';
async function req(p,method='GET',body){ return await api(page,p,method,body); }
const out={at:new Date().toISOString(),steps:[]};
try {
 page=await connect();
 await page.goto(hostUrl('usage'),3500);
 const loc=await page.eval(()=>location.href); out.pageUrl=loc.replace(/token=[^&]+/,'token=***'); out.r4ns=process.env.R4_NS; out.hostOrigin=new URL(loc).origin;
 if(new URL(loc).port!=='9252') throw new Error('refusing: not usage host '+out.pageUrl);
 let nc=await req('/api/dsh-notifier/config'); if(nc.status!==200) throw new Error('notifier config '+nc.status+' '+nc.text);
 out.notifierBefore={revision:nc.json.revision, channels:nc.json.effective.channels, allowKinds:nc.json.effective.allowKinds};
 const template='{"title":"{{title}}","message":"{{message}}","kind":"{{kind}}","severity":"{{severity}}","ts":{{ts}}}';
 const hook={type:'webhook',id:'report-hook',name:'Usage report loopback receiver',url:RECV,enabled:true,auth:'none',preset:'custom',template,timeoutSec:5};
 const channels=[...nc.json.effective.channels.map(c=>({...c})),hook];
 const patch={channels,allowKinds:['provider-usage:report']};
 const put=await req('/api/dsh-notifier/config','PUT',{patch,expectedRevision:nc.json.revision}); out.notifierPut=put; console.log('notifier PUT',put.status,JSON.stringify(put.json).slice(0,700));
 nc=await req('/api/dsh-notifier/config'); out.notifierAfter={revision:nc.json.revision, channels:nc.json.effective.channels.map(c=>({id:c.id,type:c.type,enabled:c.enabled,url:c.url,preset:c.preset,template:c.template==='********'?'MASKED':c.template})), allowKinds:nc.json.effective.allowKinds};
 out.kinds=await req('/api/dsh-notifier/kinds');
 let rc=await req('/api/dsh-provider-usage/report-config'); if(rc.status!==200) throw new Error('report config '+rc.status+' '+rc.text);
 const cfg=JSON.parse(JSON.stringify(rc.json.config)); cfg.provider='r4mock'; cfg.model='r4-mock'; cfg.push={...cfg.push,enabled:true};
 cfg.prompts={daily:'U-REPORT DAILY acceptance fixture. Reply briefly using this synthetic JSON only.\n区间：{range}\n统计数据：{stats}',weekly:'U-REPORT WEEKLY acceptance fixture. Reply briefly using this synthetic JSON only.\n区间：{range}\n统计数据：{stats}',monthly:'U-REPORT MONTHLY acceptance fixture. Reply briefly using this synthetic JSON only.\n区间：{range}\n统计数据：{stats}'};
 out.reportConfigSent={provider:cfg.provider,model:cfg.model,push:cfg.push,prompts:cfg.prompts,daily:cfg.daily,weekly:cfg.weekly,monthly:cfg.monthly,sanitizePaths:cfg.sanitizePaths};
 const post=await req('/api/dsh-provider-usage/report-config','POST',cfg); out.reportConfigPost={status:post.status, json:post.json && {ok:post.json.ok, error:post.json.error, config:post.json.config && {provider:post.json.config.provider,model:post.json.config.model,push:post.json.config.push,daily:post.json.config.daily,weekly:post.json.config.weekly,monthly:post.json.config.monthly,prompts:post.json.config.prompts}}}; console.log('report-config POST',post.status,JSON.stringify(out.reportConfigPost).slice(0,1000));
 rc=await req('/api/dsh-provider-usage/report-config'); out.reportConfigAfter=rc.json && {ok:rc.json.ok,provider:rc.json.config.provider,model:rc.json.config.model,push:rc.json.config.push,prompts:rc.json.config.prompts,daily:rc.json.config.daily,weekly:rc.json.config.weekly,monthly:rc.json.config.monthly};
 out.lastRun1=JSON.parse(fs.readFileSync(new URL('../../../temp/home-usage/dsh-provider-usage/reports/last-run.json',import.meta.url),'utf8'));
 saveJson('report-setup.json',out); console.log('OK setup');
} catch(e){ out.error=String(e&&e.stack||e); saveJson('report-setup.json',out); console.log('ERR',out.error); process.exitCode=1; }
if(page) await page.close();