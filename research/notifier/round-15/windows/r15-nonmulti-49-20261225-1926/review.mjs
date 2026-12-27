import fs from 'node:fs'
import {createHash} from 'node:crypto'
import {isDeepStrictEqual as same} from 'node:util'
import assert from 'node:assert/strict'
const B=import.meta.dirname
assert.equal(B,'WORKSPACE/dsh-plugin-hub\\research\\notifier\\round-15\\windows\\r15-nonmulti-49-20261225-1926')
process.chdir(B)
const buf=f=>{const st=fs.lstatSync(f);assert(st.isFile() && !st.isSymbolicLink() && st.nlink===1);return fs.readFileSync(f)}
const get=f=>JSON.parse(buf(f)),sha=f=>createHash('sha256').update(buf(f)).digest('hex')
const write=(f,v)=>fs.writeFileSync(f,JSON.stringify(v,null,2),{flag:'wx'})
const batch=get('batch.json'),col=get('collected.json'),r=get('evidence/report.json'),fin=get('evidence/finish.json'),ready=get('evidence/ready.json')
const ledger=buf('evidence/SHA256SUMS.txt').toString().trim().split(/\r?\n/)
assert.equal(r.runId,batch.runId);assert.equal(r.instance,get('start.json').response.Id)
assert.equal(fin.instance,r.instance);assert.equal(fin.ledger,sha('evidence/SHA256SUMS.txt'))
assert.equal(ledger.length+2,Object.keys(col.sha256).length)
for(const [n,d] of Object.entries(col.sha256)){
 assert(/^(?:(?:ready|report|finish)\.json|[a-z0-9][a-z0-9_-]{0,47}\.png|SHA256SUMS\.txt)$/.test(n));assert.equal(sha('evidence/'+n),d)
 if(n!=='finish.json'&&n!=='SHA256SUMS.txt')assert(ledger.includes(d+' *'+n))
}
const checks=[ready.iso,fin.pre,...r.isolation.map(x=>x.proof),fin.post].map(i=>({phase:i?.phase,ok:i?.ok,loop:i?.net?.map(x=>x.type),direct:i?.proxy?.winhttpDirect,dns:i?.dns?.classification,route:i?.dns?.hasRouteToSiteLocalTrio,echo:[i?.ipv4?.ok,i?.ipv6?.ok]}))
const summary={runId:r.runId,instance:r.instance,driverExit:fin.driverExit,verified:ledger.length+2,ledger:fin.ledger,checks,error:r.error,copyError:r.copyError,webhook:r.webhook,records:r.journal?.records.length,sessions:[],matrix:{}}
console.log(r.instance,'driver',fin.driverExit,'files',summary.verified,fin.ledger,r.error,r.copyError,'records',summary.records,'rx',r.webhook.events.length,r.webhook.listening)
console.log(checks.map(x=>[x.phase,x.ok,x.direct,x.echo.join('/'),x.dns,x.route]))
for(const s of r.sessions){
 const p=s.page
 const m={sequence:s.sequence,host:s.host,edge:s.browser,stop:s.stop,browserStop:s.browserStop,package:s.package,load:s.runtimeLoad,combo:p?.combo,stage:p?.stage,errors:p?.errors,blocked:p?.blocked,images:p?.screens.length,actionCount:p?.actions.length,tests:p?.requests.filter(x=>!x.side&&x.name==='test').length,notify:p?.sse.filter(x=>x.type==='notify').length,saves:p?.configs?.map(x=>[x.id,x.put?.http,x.locator,x.saved?.route,x.saved?.wh?.timeoutSec]),failure:p?.failure?.text}
 summary.sessions.push(m);console.log('session',s.sequence,s.host?.pid,s.stop?.hostExitCode,s.stop?.observerCompletion?.outcome,s.browser?.pid,s.browserStop?.method,s.browserStop?.exitCode,m.stage,m.tests,m.notify,m.errors,m.blocked,m.saves,m.failure?.slice(0,180))
 for(const shot of p?.screens??[])assert.equal(shot.sha256,col.sha256[shot.name])
}
const clock=t=>t?new Date(t+28800000).toISOString().slice(11,23):null
const bad=o=>Object.keys(o??{}).filter(k=>o[k]!==true)
for(const [id,m] of Object.entries(r.matrix)){
 const p=r.sessions[id==='rst-01'?1:0]?.page
 const entry={status:m.status,begin:clock(m.at),end:clock(m.end),error:m.error,failed:bad(m.checks),count:Object.keys(m.checks??{}).length,runs:[]}
 summary.matrix[id]=entry
 for(const t of m.runs){
  const rows=p.requests.filter(x=>x.phase===t.id+'-auto'&&!x.side),hist=rows.filter(x=>x.name==='history'),posts=rows.filter(x=>x.name==='test'),base=t.before?.history.length,records=t.after?.history?.slice(base)??[],rec=t.events??[]
  const q={id:t.id,pass:t.pass,failed:bad(t.checks),count:Object.keys(t.checks??{}).length,before:base,after:t.after?.history?.length,clicks:t.clicks?.map(x=>clock(x.at)),post:posts.map(x=>[clock(x.wallMs),clock(x.response?.at),x.http]),rx:rec.map(x=>[clock(x.at),clock(x.start?.at),clock(x.finished?.at),x.sentStatus,x.start?.mono-x.mono,x.aborted]),notify:t.notify?.map(x=>[clock(x.at),x.silent]),sse:t.sse?.length,first:t.first?.map(x=>[clock(x.ts),clock(x.api?.at),clock(x.dom)]),autoReads:hist.length,firstSuccess:hist.find(x=>x.http===200)?.records?.length,interrupted:hist.filter(x=>x.failed).length,hold:t.interceptions?.find(x=>x.holdMs!==undefined)?.holdMs,disabled:clock(t.disabled?.at),sample:t.sampleTime?.mono-t.accepted?.mono,quiet:t.autoTime?.mono-t.sampleTime?.mono,switchReads:t.switchReads,manual:same(t.auto?.history,t.manual?.history),timing:records.map((x,i)=>({d:x.channels,acceptBeforeResponse:rec[i]?.finished?.at-posts[i]?.response?.at,domMs:t.first?.[i]?.dom-t.clicks?.[i]?.at})),tail:clock(t.firstCycleLast?.done?.at),prefetch:clock(t.prefetch?.done?.at),latest:t.auto?.history?.slice(0,records.length).map(x=>x.text),channel:t.channel?.cards?.filter(x=>x.type==='webhook'||x.name.startsWith('浏览器')),probeCount:p.requests.filter(x=>x.phase===t.id+'-auto'&&x.side).length}
  entry.runs.push(q);entry.count+=q.count;entry.failed.push(...q.failed.map(k=>t.id+':'+k))
  console.log(q.id,q.pass,q.failed,base,q.after,q.clicks,q.rx.map(x=>[x[3],x[4]]),q.first,q.sample,q.quiet,q.switchReads,q.manual,q.interrupted,q.hold)
 }
 console.log(id,entry.status,entry.count,entry.failed,entry.error)
}
summary.restart={config:same(r.preRestart?.config,r.postRestart?.config),history:same(r.preRestart?.history,r.postRestart?.history),status:same(r.preRestart?.status,r.postRestart?.status),before:r.preRestart?.history?.length,after:r.postRestart?.history?.length,hash:r.postRestart?.disk?.sha256}
console.log(summary.restart)
write('review.json',summary)
