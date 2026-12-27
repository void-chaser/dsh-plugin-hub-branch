// Synthetic prior-period trend fixture for acceptance of report windows. Does not modify real user data (temp DSH_HOME only).
import fs from 'node:fs'; import path from 'node:path';
import { R4, delay } from '../../../scripts/env.mjs';
import { stopHost, startHost, waitPortFree, hostUrl, SNAPSHOT_FN } from '../../../scripts/lib/ui.mjs';
import { connect, saveJson, api } from './lib-usage.mjs';
const HOME=path.join(R4,'temp','home-usage'); const DET=path.join(HOME,'dsh-provider-usage','trend','details'); const BK=path.join(R4,'temp','usage-tmp','trend-details-backup-usage');
const pad=n=>String(n).padStart(2,'0'); const key=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const now=new Date(); const out={at:now.toISOString(),timezoneOffsetMin:now.getTimezoneOffset(),seeded:[],existingBackedUp:[]};
const y=new Date(now.getFullYear(),now.getMonth(),now.getDate()-1); out.dailyKey=key(y);
const dow=(now.getDay()+6)%7; const curMon=new Date(now.getFullYear(),now.getMonth(),now.getDate()-dow); out.weeklyKey=key(new Date(curMon.getFullYear(),curMon.getMonth(),curMon.getDate()-7)); out.weeklyEnd=key(new Date(curMon.getFullYear(),curMon.getMonth(),curMon.getDate()-1));
const pm=new Date(now.getFullYear(),now.getMonth()-1,1); const pmDays=new Date(now.getFullYear(),now.getMonth(),0).getDate(); out.monthlyKey=pm.getFullYear()+'-'+pad(pm.getMonth()+1); out.monthlyStart=key(pm); out.monthlyEnd=key(new Date(now.getFullYear(),now.getMonth(),0));
fs.mkdirSync(DET,{recursive:true}); fs.mkdirSync(BK,{recursive:true});
function addDay(day,model,input,output,cacheRead,sessionLabel){
 const [Y,M,D]=day.split('-').map(Number); const tm=new Date(Y,M-1,D,12,0,0).getTime(); const session='synthetic-r4-usage-'+sessionLabel+'-'+day;
 const detail={v:1,kind:'detail',time:tm,day,session,turn:1,step:1,retry:1,provider:'r4mock',model,dir:'default-workspace',input,output,cacheRead,cacheWrite:null,calls:1};
 const counter={v:1,kind:'counter',time:tm+38,day,session,provider:'r4mock',model,dir:'default-workspace',turns:1,toolCalls:0};
 const fp=path.join(DET,day+'.jsonl'); if(fs.existsSync(fp)){ fs.copyFileSync(fp,path.join(BK,day+'.jsonl.orig')); out.existingBackedUp.push(day); }
 const pre=fs.existsSync(fp)?fs.readFileSync(fp,'utf8'):''; fs.writeFileSync(fp,pre+JSON.stringify(detail)+'\n'+JSON.stringify(counter)+'\n');
 out.seeded.push({day,model,total:input+output+(cacheRead||0),session});
}
addDay(out.dailyKey,'r4-mock',104,24,16,'daily');
for(let i=0;i<7;i++){const d=new Date(curMon.getFullYear(),curMon.getMonth(),curMon.getDate()-7+i); if(key(d)===out.dailyKey) throw new Error('overlap'); addDay(key(d),'r4-mock-b',100,50,100,'weekly');}
for(let d=1;d<=pmDays;d++){const dd=key(new Date(pm.getFullYear(),pm.getMonth(),d)); addDay(dd,'r4-mock-c',60,10,null,'monthly');}
out.seededSummary={daily:{days:1,total:144,calls:1},weekly:{days:7,total:1750,calls:7},monthly:{days:pmDays,total:70*pmDays,calls:pmDays}};
out.detailsFileCount=fs.readdirSync(DET).length; console.log('seeded',JSON.stringify(out.seededSummary),'files',out.detailsFileCount);
let page;
try{
 const st=JSON.parse(fs.readFileSync(path.join(R4,'temp','state-usage','host-usage.json'),'utf8')); out.hostBeforePid=st.pid; if(st.pid!==34808) console.log('note: host pid is '+st.pid+' expected 34808 (will stop recorded pid)');
 out.stopped=stopHost('usage',{}); console.log('stopped',JSON.stringify(out.stopped).slice(0,500)); await delay(900); out.free=await waitPortFree(9252,20000); if(!out.free) throw new Error('port busy');
 out.newHost=await startHost('usage',{port:9252,timeoutMs:90000}); console.log('newHost',JSON.stringify(out.newHost).slice(0,800));
 page=await connect(); await page.goto(hostUrl('usage'),3500);
 const rc=await api(page,'/api/dsh-provider-usage/report-config'); out.reportConfigAfterRestart={provider:rc.json.config.provider,model:rc.json.config.model,push:rc.json.config.push,daily:rc.json.config.daily,weekly:rc.json.config.weekly,monthly:rc.json.config.monthly,prompts:rc.json.config.prompts};
 const rel=await api(page,'/api/dsh-provider-usage/reports'); out.reportsBefore=rel.json; const lr=JSON.parse(fs.readFileSync(path.join(HOME,'dsh-provider-usage','reports','last-run.json'),'utf8')); out.lastRunAfterRestart=lr;
 out.lastRunFile=fs.existsSync(path.join(HOME,'dsh-provider-usage','reports','last-run.json'))?JSON.parse(fs.readFileSync(path.join(HOME,'dsh-provider-usage','reports','last-run.json'),'utf8')):null;
 const tr=await api(page,'/api/dsh-provider-usage/trend?provider=r4mock&hours=8760&byModel=1'); out.trendSummary=tr.json && tr.json.summary; out.trendKeys=tr.json && (tr.json.series||[]).filter(s=>s.total>0).map(s=>({key:s.key,total:s.total}));
 await page.screenshot('u-29-after-report-fixture-restart'); saveJson('report-seed-restart.json',out); console.log('summary',JSON.stringify({newHost:out.newHost && out.newHost.pid,reports:out.reportsBefore,trendKeys:out.trendKeys}).slice(0,900));
}catch(e){out.error=String(e&&e.stack||e); saveJson('report-seed-restart.json',out); console.log('ERR',out.error); process.exitCode=1;} finally{ if(page) await page.close(); }