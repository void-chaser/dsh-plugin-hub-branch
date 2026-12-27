const assert = require('node:assert/strict');
const fs = require('node:fs');
const { join } = require('node:path');
const { createRequire } = require('node:module');
const { createHash } = require('node:crypto');
const { EventEmitter } = require('node:events');
const { setTimeout: wait } = require('node:timers/promises');
const { runInNewContext } = require('node:vm');
const [id, wt] = process.argv.slice(2);
const server = join(wt, 'packages/dsh-notifier/lib/index.js');
const client = join(wt, 'packages/dsh-notifier/lib/client.js');
for (const cap of ['net','child','worker','addons']) assert.equal(process.permission.has(cap),false);
assert.equal(process.permission.has('fs.write',server),false);
assert.equal(process.env.DSH_HOME,process.cwd());
const sha = f => createHash('sha256').update(fs.readFileSync(f)).digest('hex');
assert.equal(sha(server),'39ebc3b8a37924f895c83a55dd318db5a3d56a04aa539d91be48284c0b1ff0e4');
assert.equal(sha(client),'c7f0e845b4ddc13e62775554625a5017aac6d78e6710f429e0e4c279348c7e0f');
const deps = createRequire(client);
const {Window} = deps('happy-dom');
const win = new Window({url:'http://127.0.0.1:3080/',settings:{disableJavaScriptEvaluation:true,disableJavaScriptFileLoading:true,disableCSSFileLoading:true,disableIframePageLoading:true}});
global.window=win; global.document=win.document;
const React=deps('react');
const {render,fireEvent,cleanup}=deps('@testing-library/react');
const start=performance.now(), ms=()=>Math.round(performance.now()-start);
function log(event,fields={}) { console.log(JSON.stringify({ms:ms(),id,event,...fields})); }
const scenarios={
  'HIST-03':[[0,500]], 'HIST-01':[], 'HIST-02':[[2000,200]], 'HIST-04':[[3000,200]],
  'B3-01':[[9000,200],[9000,500]], 'B3-02':[[16000,200],[2000,500]],
  'B3-03a':[[0,500]], 'B3-03b':[[100,500]]
};
const plan=scenarios[id], browserOnly=id==='HIST-01', timeout=id==='HIST-04', two=plan.length===2;
const expected=two?2:1, fail=!(browserOnly || id==='HIST-02'), fault=id.startsWith('B3-03');
const hook='http://127.0.0.1:1/r15', target=browserOnly?'browser':'webhook:wh-15';
const savedUrl=()=>!warm && id==='HIST-03'?hook+'-saved':hook;
const limit=timeout?1:id==='B3-02'?20:10;
const channels=[{id:'browser',type:'browser',enabled:true,popup:true,sound:false,whenVisible:true},{id:'system',type:'system',enabled:false,popup:false,sound:false}];
if(!browserOnly) channels.push({id:'wh-15',type:'webhook',enabled:true,name:'R15Hook',url:hook,preset:'custom',auth:'none',timeoutSec:limit});
const store=join(process.cwd(),'@wingsky-1/dsh-notifier');
fs.mkdirSync(store,{recursive:true});
fs.writeFileSync(join(store,'config.json'),JSON.stringify({channels,historyMaxAgeDays:0}),{flag:'wx'});
const routes=new Map(), disposers=[], calls=[], frames=[], notifications=[], deliveries=[], problems=[];
let warm=true, stop, view, ready=false, phase='setup', cuts=0;
const path='/api/dsh-notifier/';
const ctx={settings:{describe:()=>[]},logger:{warn:x=>log('server-warning',{x})},webServer:{register(r){routes.set(r.path,r.handler);return ()=>routes.delete(r.path)}},provide:()=>()=>{},on:()=>()=>{},effect(fn){stop=fn()}};
const request=(url,method,body)=>({url,method,headers:{host:'127.0.0.1:3080'},socket:{remoteAddress:'127.0.0.1'},async *[Symbol.asyncIterator](){if(body) yield Buffer.from(body)}});
async function api(name,method='GET',body){
  const url=path+name;
  return new Promise((done,reject)=>{
    let code;
    routes.get(url)(request(url,method,body),{writeHead(n){code=n},end(text){const data=JSON.parse(text); if(code!==200 || !data.ok) reject(Error(`${name}:${code} ${JSON.stringify(data.error)}`));else done(data)}});
  });
}
async function until(test,label,limitMs=3000){const deadline=ms()+limitMs; do {if(await test())return;await wait(15)} while(ms()<deadline);throw Error(`timeout: ${label}`)}
class EventSource {
  constructor(url){
    const res=this.res=new EventEmitter();
    res.writeHead=n=>assert.equal(n,200);
    res.write=text=>{
      if(text.startsWith('data: ')){
        const data=text.slice(6).trim(), f=JSON.parse(data);
        if(f.type==='notify'){frames.push(f); log('sse',{seq:f.seq,kind:f.kind,sound:f.sound})}
        queueMicrotask(()=>this.onmessage?.({data}));
      }
      return true;
    };
    res.destroy=()=>this.close();
    routes.get(path+'events')(request(url,'GET'),res);
  }
  close(){this.res.destroyed=true; this.res.emit('close')}
}
class Notification {static permission='granted'; constructor(title,opts){notifications.push(opts.silent);log('notification-call',{title,silent:opts.silent})} close(){} }
Object.defineProperties(win,{Notification:{value:Notification},isSecureContext:{value:true}});
global.fetch=async(url,init)=>{
  assert.equal(String(url),savedUrl());assert.equal(init.method,'POST');
  const idx=deliveries.length;
  const [delay,status]=warm?[0,200]:plan[idx];
  const d={start:ms(),idx};if(!warm)deliveries.push(d);
  log('hook-request',{warm,idx});
  try { if(delay)await wait(delay,null,{signal:init.signal}); }
  catch(e){d.end=ms();d.aborted=init.signal.aborted;log('hook-abort',d);throw init.signal.reason}
  d.end=ms();d.status=status;log('hook-response',{warm,...d});
  return new Response('test-only',{status});
};
const history=async()=> (await api('history')).records;
const rows=()=>Array.from(view.container.querySelectorAll('.dn-set-historyItem'),x=>x.textContent);
const card=()=>Array.from(view.container.querySelectorAll('.dn-ch-card')).find(x=>browserOnly?x.textContent.includes('浏览器'):x.querySelector('.dn-ch-name')?.textContent==='R15Hook');
const click=text=>{const b=[...view.container.querySelectorAll('button')].filter(x=>x.textContent.trim()===text&&!x.disabled);assert.equal(b.length,1,text);fireEvent.click(b[0]);log('click',{text})};
async function wire(url,init={}){
  assert.ok(url.startsWith(path));const name=url.slice(path.length), method=init.method||'GET';
  const row={phase,name,method,at:ms()}; calls.push(row);
  if(name==='history' && phase==='auto' && fault){
    if(cuts===0 || (id==='B3-03b' && cuts===1)) {cuts++;log('interrupted',row);throw Error('injected GET interruption')}
    if(!ready){await until(async()=> (await history()).length===2,'actual product archive',2250);ready=true;log('released-read')}
  }
  const data=name==='diagnostics'||name==='health'?{ok:true,platform:'win32',capabilities:{host:null}}:await api(name,method,init.body).catch(e=>{problems.push(e.message);throw e});
  if(name==='history')row.count=data.records.length;
  if(name==='status')row.target=data.channels[target];
  row.done=ms();log('page',row);
  return new Response(JSON.stringify(data),{status:200,headers:{'content-type':'application/json'}});
}
async function main(){
  log('start',{node:process.version,realClock:true,network:false,target});
  const {apply}=require(server);await apply(ctx);
  const config=async()=> (await api('config')).effective.channels;
  const check=async()=>{const c=await config();assert.equal(c.find(x=>x.id==='system').enabled,false);assert.equal(c.find(x=>x.id==='browser').sound,false);assert.deepEqual(c.filter(x=>x.enabled).map(x=>x.id).sort(),channels.filter(x=>x.enabled).map(x=>x.id).sort()); if(!browserOnly){const w=c.find(x=>x.id==='wh-15');assert.equal(w.url,savedUrl());assert.equal(w.timeoutSec,limit)}};
  await check();
  await api('test','POST','{}');await until(async()=> (await history()).length===1,'old successful delivery');
  assert.equal((await api('status')).channels[target].lastStatus,'ok');warm=false;
  let plugin,renderer,dict;
  win.__ModuleLoader__={load(mod){plugin=mod.factory(n=>{assert.equal(n,'react');return React})}};
  runInNewContext(fs.readFileSync(client,'utf8'),{window:win,document:win.document,localStorage:win.localStorage,EventSource,Notification,AbortController,fetch:wire,setTimeout,clearTimeout,console},{timeout:2500});
  const slots={inject:(_,fn)=>fn(),register:(_,fn)=>{renderer=fn;return ()=>{}}};
  const locale={register:(_,d)=>dict=d.zh,bind:()=>(k,p)=>(dict[k]??k).replace(/\{(\w+)\}/g,(raw,key)=>p?.[key]??raw)};
  plugin.apply({get:n=>({slots,locale})[n],effect:fn=>disposers.push(fn())});
  view=render(renderer());
  await until(()=>calls.some(r=>r.name==='history'&&r.count===1)&&calls.some(r=>r.name==='status'&&r.target?.lastStatus==='ok'),'mount');
  if(!card())click('通知频道');
  await until(()=>card()?.querySelector('.dn-ch-statusTxt')?.textContent.includes('最近投递成功'),'initial status');
  if(id==='HIST-03'){
    const input=[...card().querySelectorAll('input')].find(x=>x.value===hook);assert.ok(input);
    fireEvent.change(input,{target:{value:hook+'-saved'}});click('保存');
    await until(async()=> (await config()).find(x=>x.id==='wh-15').url===hook+'-saved','changed endpoint persisted');
    assert.equal(calls.filter(x=>x.method==='PUT'&&x.done).length,1);log('ui-save-verified');
  }
  click('通知记录');await until(()=>rows().length===1,'seed row');
  assert.ok(rows()[0].includes('已投递'));
  const clickTimes=[];
  phase='auto';
  for(let i=0;i<expected;i++){
    if(i){await wait(Math.max(0,clickTimes[0]+(id==='B3-01'?8000:15000)-ms()));assert.equal(deliveries[0].end,undefined);if(id==='B3-02')assert.ok(ms()-calls.filter(x=>x.name==='history').at(-1).at>500)}
    await check();clickTimes.push(ms());click('发送测试通知');
    await until(()=>calls.filter(r=>r.name==='test'&&r.done).length===i+1,'accepted');
  }
  const accepted=calls.filter(r=>r.name==='test').at(-1).done;
  const reason=timeout?'超时':fail?'HTTP 500':'已投递';
  await until(()=>rows().length===expected+1 && rows()[0].includes(reason),'automatic history display',18000);
  const visible=ms(),auto=rows();log('auto',{visible,auto});
  await wait(Math.max(0,accepted+18000-ms()));const count=calls.length;await wait(5050);
  assert.equal(calls.length,count);assert.deepEqual(rows(),auto);
  const automatic=calls.filter(x=>x.phase==='auto');
  assert.equal(automatic.filter(x=>x.name==='test'&&x.method==='POST').length,expected);
  assert.equal(deliveries.length,plan.length);assert.equal(frames.length,expected);assert.deepEqual(notifications,Array(expected).fill(true));
  assert.ok(frames.every(f=>f.kind==='test'&&f.sound.mode==='silent'));
  assert.equal(cuts,fault?(id==='B3-03a'?1:2):0);
  const reads=automatic.filter(x=>x.name==='history'&&x.done);
  assert.ok(reads.at(-1).done-accepted<=14500);if(fault)assert.equal(reads[0].count,2);
  if(two){assert.ok(auto[1].includes('已投递'));assert.ok(deliveries[0].end>accepted && deliveries[1].end>deliveries[0].end);assert.equal(deliveries[0].status,200)}
  if(timeout){assert.ok(deliveries[0].aborted);assert.ok(deliveries[0].end-deliveries[0].start>=950)}else if(!browserOnly)assert.equal(deliveries.at(-1).status,fail?500:200);
  const records=await history();assert.equal(records.length,expected+1);
  for(const [i,r] of records.entries()){
    assert.equal(r.kind,'test');assert.equal(r.channels.filter(c=>c.channelId==='browser'&&c.status==='ok').length,1);
    const d=r.channels.filter(c=>c.channelId===target);assert.equal(d.length,1);assert.equal(d[0].status,i===expected&&fail?'failed':'ok');
    if(i===expected&&fail){assert.equal(d[0].reason.code,timeout?'reasonWebhookRequestFailed':'reasonWebhookHttp');if(!timeout)assert.equal(d[0].reason.params.status,500)}
  }
  const status=(await api('status')).channels[target];assert.equal(status.lastStatus,fail?'failed':'ok');
  assert.deepEqual(automatic.filter(x=>x.name==='status').at(-1)?.target,status);
  phase='channel';click('通知频道');const c=card();assert.ok(c);
  const tone=c.querySelector('.dsu-status')?.getAttribute('data-dsu-tone'),badge=!!c.querySelector('.dn-ch-failBadge'),text=c.querySelector('.dn-ch-statusTxt').textContent;
  log('channel',{tone,badge,text,status});assert.equal(tone,fail?'err':'ok');assert.equal(badge,fail);assert.ok(text.includes(fail?'最近投递失败':'最近投递成功'));if(fail)assert.ok(text.includes(reason));
  assert.equal(calls.length,count);click('通知记录');phase='manual';click('刷新');
  await until(()=>calls.some(x=>x.phase==='manual'&&x.name==='history'&&x.done),'manual GET');await wait(75);assert.deepEqual(rows(),auto);assert.deepEqual(problems,[]);
  log('passed',{clickTimes,accepted,visible,lastRead:reads.at(-1).done,quietThrough:ms(),cuts,deliveries,frames:frames.length,notifications,records,manual:rows(),requests:calls.length});
}
main().catch(e=>{log('failed',{message:e.message,problems,rows:view?rows():[],frames:frames.length,notifications,deliveries});console.error(e);process.exitCode=1}).finally(async()=>{cleanup();for(const d of disposers.reverse())d();stop?.();await win.close()});
