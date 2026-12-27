import fs from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {join} from 'node:path'
const B=import.meta.dirname
assert.equal(B,'WORKSPACE/dsh-plugin-hub\\research\\notifier\\round-15\\windows\\r15-nonmulti-49-20261225-1926')
const read=(n,h)=>{const bytes=fs.readFileSync(join(B,'..','r15-hist03-48g-20261225-1826',n));assert.equal(createHash('sha256').update(bytes).digest('hex'),h);return bytes.toString().replaceAll('\r\n','\n').split('\n')}
const c=read('case.mjs','2d14ddbc61d13f9c8d033ecaf2171147c2ae4e51694ddb9a0e121936bbf484a0')
const p=read('page.mjs','dbca0e696e027a20994fee399539b46805fd5d14b1f32052e05629949d083c04')
const part=(a,l,r)=>a.slice(l-1,r).join('\n')+'\n'
const frag=n=>fs.readFileSync(join(B,n+'.part'),'utf8')+'\n'
const put=(name,s)=>fs.writeFileSync(join(B,name),s,{flag:'wx'})
let driver=part(c,1,66)+frag('redact')+part(c,78,269)+part(c,300,463)+part(c,472,517)+frag('driver')
driver=driver.replaceAll('hist03-48','nonmulti-49').replaceAll('HIST-03','NONMULTI-49').replaceAll('dsh-home48','dsh-home49').replaceAll('runtime48','runtime49').replaceAll("'runtime-load.json'",'observerFiles(sequence).audit').replace("'official-observer'",'observerFiles(sequence).control').replace("R15_OBSERVER_SEQUENCE: '1'",'R15_OBSERVER_SEQUENCE: observerFiles(sequence).seq').replace('report.package = result;',`result.ok &&= result.tgzSha256===expectedTgzSha && result.tgzSri512===expectedTgzSri;
  report.package = result;`).replace('report.host = {',`report.host = { sequence, ...observerFiles(sequence),`).replace('report.runtimeLoad = safeValue(loaded);',`if(loaded.hostPid!==hostProc.pid)throw Error('loaded-pid');
  report.runtimeLoad = loaded;`).replace('user-data-dir=${edgeData}', 'user-data-dir=${edgeData}-${sequence}').replace('entry.ok = parsed.ok === true;',`entry.at=Date.now();entry.proof=parsed;entry.ok = parsed.ok === true;`).replace('fs.writeFileSync(hostControl,','fs.writeFileSync(hostControl+".tmp",').replace('const completion = report._hostCompletion;',`fs.renameSync(hostControl+'.tmp',hostControl);
  const completion = report._hostCompletion;`).replace('report.stop = { observerCompletion: safeValue(JSON.parse(fs.readFileSync(completion, \'utf8\'))), requested: true };',`const {nonce,...observerCompletion}=JSON.parse(fs.readFileSync(completion,'utf8'));
    report.stop = {observerCompletion,nonceMatch:nonce===hostNonce,requested:true};`)
put('case.mjs',driver)
let page=part(p,1,74)+frag('locator')+part(p,75,120)+`export async function observe({port,url,hook,report,shotDir,client,check,sequence,rx,journal}) {
  let intercept, active, fatal=false
`+part(p,122,210)+part(p,212,216)+frag('safety')+part(p,224,248)+frag('run')
page=page.replace('log.changes.length < 40','log.changes.length < 180').replace('text.slice(0,1000)','text.slice(0,560)').replace('const matches = {','const matches = {\n    ...extra,').replace("visible:view(d) && view(d.querySelector('.dn-ch-deliveryReason'))",`visible:view(d) && view(d.querySelector('.dn-ch-deliveryStatus')),reasonVisible:view(d.querySelector('.dn-ch-deliveryReason'))`).replace('const safe = await evaluate','requireTrue(png.test(name+".png"));const safe = await evaluate').replace('data.length>100','data.subarray(0,8).toString("hex")==="89504e470d0a1a0a" && data.length>100').replace('if(row) Object.assign(row,{http:', 'if(row) Object.assign(row,{http:').replace('const item={...stamp(),','const item={id,...stamp(),').replace('row.failed=true','Object.assign(row,{failed:true,failTime:stamp()})').replace('if(method!==\'Network.loadingFinished\') return',`if(method!=='Network.loadingFinished') return
    if(row) row.finishedCdp=m.timestamp`).replace("if(['http:','https:'].includes(u.protocol) && u.origin!==origin) {p.blocked++;return}","if(['http:','https:'].includes(u.protocol) && u.origin!==origin) {p.blocked++;fatal=true;return}").replace('const id=m.requestId',`const id=m.requestId
    if(method==='Network.webSocketCreated' && new URL(m.url).origin!==origin.replace('http:','ws:')){p.blocked++;fatal=true}`)
.replace('requireTrue(!p.blocked)','guard(!p.blocked && !fatal)').replace('p.actions.push({key,label','p.actions.push({phase,key,label').replace('if (move)', 'if (move)').replace('^http:\\/\\/127\\.0\\.0\\.1:\\d+\\/fail\\/500$', '^http:\\/\\/127\\.0\\.0\\.1:\\d+$').replace("else if(msg.method.startsWith('Network.'))",`else if(msg.method==='Fetch.requestPaused')intercept(msg.params).catch(()=>{fatal=true;p.errors.push({method:msg.method,...stamp()})})
      else if(msg.method.startsWith('Network.'))`).replace('p.errors.push({method:msg.method,...stamp()}))','p.errors.push({method:msg.method,...stamp()}))')
assert(!page.includes('fail\\/500'))
put('page.mjs',page)
