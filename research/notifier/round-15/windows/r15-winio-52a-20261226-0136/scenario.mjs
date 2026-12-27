import http from 'node:http'
import {createHash} from 'node:crypto'
import {setTimeout as wait} from 'node:timers/promises'
import {isDeepStrictEqual as same} from 'node:util'
export const png=/^[a-z0-9][a-z0-9_-]{0,47}\.png$/
export const paths=['/slow/2000','/timeout/3000','/hook','/fail/500']
export const target='webhook:webhook-1'
export const stamp=()=>({at:Date.now(),mono:Number(process.hrtime.bigint()/1000000n)})
export function endpoint(path,queue){
 if(path===paths[3])return [500,0]
 if(path===paths[0])return [200,2000]
 if(path===paths[1])return [200,3000]
 if(path===paths[2])return queue.shift()
}
export async function listen(events){
 const queue=[]
 const server=http.createServer(async(req,res)=>{
  const at=stamp(), plan=endpoint(req.url,queue)
  const valid=!!plan && req.method==='POST' && req.socket.remoteAddress==='127.0.0.1' && !req.headers.authorization && !req.headers.cookie
  const [code,delay]=valid?plan:[404,0]
  const row={...at,method:req.method,path:paths.includes(req.url)?req.url:'other',valid,planned:code,delay,sentStatus:null,finished:null}
  events.push(row)
  res.once('close',()=>{row.close=stamp();row.aborted=!res.writableFinished})
  res.once('finish',()=>{row.finished=stamp();row.sentStatus=res.statusCode})
  const hash=createHash('sha256');row.bytes=0
  for await(const buf of req){hash.update(buf);row.bytes+=buf.length}
  row.bodySha256=hash.digest('hex');row.received=stamp()
  if(delay)await wait(delay)
  row.start=stamp();row.disconnected=res.destroyed
  res.writeHead(code,{'content-type':'application/json'});res.end(JSON.stringify({ok:code===200}));row.endCalled=stamp()
 })
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)})
 return {server,queue,events,hook:'http://127.0.0.1:'+server.address().port}
}
export function scoped(r,origin){return r.method==='GET' && r.url===origin+'/api/dsh-notifier/history' && !Object.entries(r.headers).some(([k,v])=>k.toLowerCase()==='x-hist-observe'&&v==='read')}
export function http500(record){const w=record?.channels?.find(x=>x.channelId===target);return w?.status==='failed'&&w.reason?.code==='reasonWebhookHttp'&&w.reason.params?.status===500}
export function injector(origin,n,base,send,probe,log){
 let i=0
 return async({requestId,request,networkId})=>{
  if(!scoped(request,origin))return send('Fetch.continueRequest',{requestId})
  const row={...stamp(),networkId,index:++i,action:i<=n?'fail':'continue'};log.push(row)
  if(i<=n){await send('Fetch.failRequest',{requestId,errorReason:'Failed'});row.done=stamp();return}
  if(i===n+1){
   let active=true
   const confirm=async()=>{
    while(active){const {records}=await probe();if(active && records.length===base.length+1 && same(base,records.slice(0,-1)) && http500(records.at(-1)))return true
     await wait(15)
    }
    return false
   }
   let timer
   try{row.confirmed=await Promise.race([confirm(),new Promise(resolve=>{timer=setTimeout(()=>resolve(false),2500)})])}catch{row.confirmed=false}finally{active=false;clearTimeout(timer)}
   row.holdMs=stamp().mono-row.mono
  }
  row.released=stamp();await send('Fetch.continueRequest',{requestId});row.done=stamp()
 }
}
export function observerFiles(i){return {control:'official-observer-'+i,audit:'runtime-load-'+i+'.json',seq:String(i)}}
export const normal=(r,i)=>r.browserStop?.method==='Browser.close' && r.browserStop.exitCode===0 && r.browserStop.exited && r.stop?.hostExitCode===0 && r.stop.nonceMatch && r.stop.observerCompletion?.pid===r.host.pid && r.stop.observerCompletion.launchSequence===i && r.stop.observerCompletion.outcome==='resolved' && r.stop.observerCompletion.shutdownCode===0 && r.stop.observerCompletion.forcedExit===false
