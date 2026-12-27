// Node 24.22+, Windows, PR #27: check the built artifact offline with a disposable DSH_HOME.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import { registerHooks, syncBuiltinESMExports, stripTypeScriptTypes } from 'node:module';
import { runInNewContext } from 'node:vm';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';

const lib = new URL('../../../../../worktrees/r16-mcp-closure/packages/dsh-mcp-manager/lib/index.js', import.meta.url);
const source = await fs.readFile(lib);
const sha = createHash('sha256').update(source).digest('hex');
assert.equal(sha, '143a1e093fd26583cf2e3219f997a4d20f8179dfb1a8d402cc396dbbf154217a');
assert.equal(process.platform, 'win32');
const root = await fs.mkdtemp(join(tmpdir(), 'r16-pr27-probe-'));
process.env.DSH_HOME = join(root, 'profile');
const summary = { sha };
try {
  const hooks = registerHooks({load(url, context, next) {
    if (url !== lib.href) return next(url, context);
    return {format:'module', shortCircuit:true, source:source.toString()+'\nexport {McpManager, McpStore, configFile, projectConfigFile, readTextFile, writeFileAtomic};'};
  }});
  const m = await import(lib.href);
  hooks.deregister();
  const cwd = join(root, 'project');
  await fs.mkdir(join(cwd, '.git'), {recursive:true});
  const files = {global:m.configFile(), project:m.projectConfigFile(cwd)};
  assert.ok(Object.values(files).every(p => p.startsWith(root + '\\')));
  async function reload(path) {
    const store = new m.McpStore(path);
    await store.load();
    return store;
  }
  const manager = new m.McpManager({logger:{warn:console.warn,info(){},debug(){}}}, await reload(files.global));
  const calls = [];
  for (const key of ['start','ensureMiddlewareServer','acceptConnection']) manager[key] = () => {calls.push(key)};
  function record(target, key) {
    const original = target[key];
    target[key] = function(...args) {calls.push(key); return original.apply(this,args)};
  }
  const routes = m.makeRoutes(manager,cwd);
  async function post(path, body, expected) {
    const wire = Buffer.from(JSON.stringify(body));
    const req = {method:'POST', url:path, socket:{remoteAddress:'127.0.0.1'},headers:{host:'localhost',origin:'http://localhost','sec-fetch-site':'same-origin','content-type':'application/json','content-length':String(wire.length)},async *[Symbol.asyncIterator]() {yield wire},on(){}};
    const res = {text:'',writeHead(code){this.code=code},write(data){this.text+=data},end(data){this.text+=data??'';this.writableEnded=true},on(){},setHeader(){}};
    await routes.find(r => r.path === path).handler(req,res);
    assert.equal(res.code, expected, res.text);
    return JSON.parse(res.text);
  }
  const remote = {url:'https://example.test/mcp',env:{TRACE_REF:'unpersisted'}};
  for (const entry of [{remote},{mcpServers:{remote}}]) {
    const [parsed] = m.parseClaudeJson(JSON.stringify(entry));
    assert.deepEqual(parsed.sourceEnv,['TRACE_REF']);
    assert.equal(Object.hasOwn(parsed,'env'),false);
    const normalized = m.normalizeServer(parsed);
    assert.equal(Object.hasOwn(normalized,'sourceEnv'),false);
    assert.equal(Object.hasOwn(normalized,'env'),false);
  }
  summary.httpOwnPropertyAbsent = true;
  await manager.setSession(cwd);
  assert.equal(manager.projectStore.path,files.project);
  for (const key of ['add','update','summary']) record(manager,key);
  for (const store of [manager.store,manager.projectStore]) for(const key of ['find','save']) record(store,key);
  summary.scopes = {};
  for (const scope of ['global','project']) {
    const file = files[scope];
    const run = (entries,overwrite,code=200) => post(m.ROUTES.importJson,{cwd,scope,json:JSON.stringify({mcpServers:entries}),overwrite},code);
    assert.deepEqual((await run({local:{command:'offline-'+scope},remote})).imported,['local','remote']);
    let stored = await reload(file);
    assert.equal(stored.find('local').command,'offline-'+scope);
    assert.equal(Object.hasOwn(stored.find('remote'),'sourceEnv'),false);
    assert.equal((await fs.readFile(file,'utf8')).includes('unpersisted'),false);
    assert.deepEqual((await run({local:{command:'no-change'}},'true')).skipped,['local']);
    assert.equal((await reload(file)).find('local').command,'offline-'+scope);
    assert.deepEqual((await run({local:{command:'changed-'+scope}},true)).imported,['local']);
    assert.equal((await reload(file)).find('local').command,'changed-'+scope);
    for (const entries of [{off:{command:'x',enabled:false},later:{command:'y'}},{local:{command:'dont-change'},off:{command:'x',enabled:false}}]) {
      const before = await fs.readFile(file);
      calls.length=0;
      const bad = await run(entries,true,400);
      assert.match(bad.error,/off.*enabled: false/);
      assert.deepEqual(calls,[]);
      assert.deepEqual(await fs.readFile(file),before);
      assert.equal((await reload(file)).find('local').command,'changed-'+scope);
    }
    await run({kept:{command:'first'},bad:{url:'ftp://example.test'}},false,400);
    assert.equal((await reload(file)).find('kept').command,'first');
    for (const [name,serverCwd] of [['explicit','relative'],['empty',null]]) {
      await post(m.ROUTES.servers,{scope,cwd,serverCwd,name,transport:'stdio',command:'offline'},201);
      assert.equal((await reload(file)).find(name).cwd,serverCwd??undefined);
    }
    summary.scopes[scope] = 'reload, strict overwrite, disabled first/last: no calls or writes, partial success, serverCwd: pass';
  }
  assert.equal((await reload(files.global)).find('local').command,'changed-global');
  const ids = new Map([['my','short'],['my__sv','long']]);
  const disabledTools = new Map();
  let guard;
  const dispose = m.registerMiddlewareTools({tools:{register:()=>()=>{}},on:(_,fn)=>{guard=fn;return ()=>{}}},{ownsServerId:id=>ids.has(id),forwarding:new Set()},async()=>'/proj',{disabledTools,resolveServerId:id=>({root:'/proj',server:ids.get(id)})});
  summary.guard = [];
  for (const [server,tool] of [['short','sv__t'],['long','t']]) {
    disabledTools.set('/proj',new Map([[server,new Set([tool])]]));
    for(const exec of [{name:'mcp__my__sv__t'},{name:'ws_mcp_call',arguments:{server:'@/proj/'+server,tool}}]) {
      const result = await guard(exec,async()=>({kind:'allow'}));
      assert.equal(result.kind,'deny');
      summary.guard.push({server,tool,entry:exec.name,decision:result.kind,reason:result.reason.includes('浮窗禁用')?'disabled':'ambiguous'});
    }
  }
  dispose();
  const read=fs.readFile, rename=fs.rename;
  const first=Object.assign(new Error('first'),{code:'EPERM'});
  const next=Object.assign(new Error('later'),{code:'EBUSY'});
  let reads=0, writes=0;
  const before=await read(files.global);
  fs.readFile=async()=>{if (++reads>9) return 'unexpected'; throw next};
  fs.rename=async()=>{if (++writes>9) throw new Error('unexpected'); throw writes===1?first:next};
  syncBuiltinESMExports();
  try {
    await Promise.all([m.readTextFile(files.global).then(val=>assert.equal(val,null)),assert.rejects(m.writeFileAtomic(files.global,'unused'),err=>err===first)]);
    assert.equal(reads,9);
    assert.equal(writes,9);
  } finally {
    fs.readFile=read; fs.rename=rename; syncBuiltinESMExports();
  }
  assert.deepEqual(await read(files.global),before);
  assert.deepEqual((await fs.readdir(dirname(files.global))).filter(p=>p.endsWith('.tmp')),[]);
  summary.lockInjection={reads,writes,firstErrorRetained:true,residue:0};
  const client = await fs.readFile(new URL('client.js',lib),'utf8');
  summary.clientSha = createHash('sha256').update(client).digest('hex');
  assert.equal(summary.clientSha,'0c49f2f025f8b1cfff6a37dd36c8819800d0ea36f9c8afc5d60bc6b6b9ab1c9f');
  const beforeSource = readFileSync(0,'utf8').replaceAll('\r\n','\n');
  assert.equal(createHash('sha256').update(beforeSource).digest('hex'),'267b94d980b1cb278c8f84df7624be0723fb96c94e13278f2dd2613cd1169d72');
  const oldCode = stripTypeScriptTypes(beforeSource).replace(/^import .*$/gm,'').replace(/^export /gm,'');
  const a=join(root,'a'), b=join(root,'b');
  for (const p of [a,b]) await fs.mkdir(join(p,'.git'),{recursive:true});
  summary.migrations=[];
  for (const rev of ['parent-client','candidate-client']) {
    const name=rev==='parent-client'?'control':'example';
    const wireCalls=[];
    for (const [p,cmd] of [[a,'offline-a'],[b,'offline-b']]) {
      await manager.setSession(p);
      await manager.add({name,command:cmd,enabled:false,transport:'stdio',cwd:p},'project');
    }
    await manager.setSession(a);
    const fields=Object.fromEntries(['Name','Scope','Transport','Args','Cwd','Command','Url','Headers','Env','Enabled'].map(k=>['form'+k,{value:'',dispatchEvent(){}}]));
    const state={...fields, API:m.ROUTES,currentCwd:a,projectRoot:a,sessionResolved:true,sessionGeneration:1,unknownSessionFrames:0,activeTab:'quick'};
    const actions={refresh(){},switchTab(){}};
    const context={window:{alert(msg){throw new Error(msg)},__ModuleLoader__:{load(pkg){context.apiExports=pkg.factory(()=>({}))}}},console:{warn(){}},document:{getElementById(){return null},querySelector(){return null}},AbortController,Event,setTimeout,clearTimeout,
      async fetch(path,options){
        const u=new URL(path,'http://localhost');
        assert.equal(u.pathname,m.ROUTES.servers);
        const body=options.body ? JSON.parse(options.body):{};
        const wire=Buffer.from(options.body??'');
        const req={method:options.method,url:path,socket:{remoteAddress:'127.0.0.1'},headers:{host:'localhost',origin:'http://localhost','sec-fetch-site':'same-origin','content-type':'application/json','content-length':String(wire.length)},async *[Symbol.asyncIterator](){yield wire},on(){}};
        const res={text:'',writeHead(code){this.code=code},write(data){this.text+=data},end(data){this.text+=data??'';this.writableEnded=true},on(){},setHeader(){}};
        await routes.find(r=>r.path===u.pathname).handler(req,res);
        wireCalls.push({method:req.method,scope:body.scope??u.searchParams.get('scope'),cwdA:body.cwd===a||u.searchParams.get('cwd')===a,serverCwdA:body.serverCwd===a,code:res.code});
        return {ok:res.code>=200&&res.code<300,status:res.code,json:()=>JSON.parse(res.text)};
      }};
    runInNewContext(client.replace('return module.exports\n','return {saveForm, beginEdit, bindSession, api, assertActionSession, cwdQueryOf, t}\n'),context);
    const ui=context.apiExports;
    const save=rev==='parent-client'?runInNewContext(oldCode+'\nsaveForm',{...context,...ui}):ui.saveForm;
    ui.beginEdit(state,actions,{...manager.projectStore.find(name),scope:'project',hasSecrets:false});
    state.formScope.value='global';
    await manager.setSession(b);
    ui.bindSession({sessions:{list:{getSnapshot:()=>({})}}},state,actions);
    assert.equal(state.sessionResolved,false);
    assert.equal(state.sessionGeneration,2);
    assert.equal(state.editingGeneration,1);
    assert.equal(state.formCwd.value,a);
    await save(state,actions);
    const result={rev,wireCalls};
    for (const [k,p] of [['A',m.projectConfigFile(a)],['B',m.projectConfigFile(b)],['global',files.global]]) result[k]=(await reload(p)).find(name)?.command??null;
    summary.migrations.push(result);
  }
  console.log(JSON.stringify(summary,null,2));
  assert.equal(summary.migrations[0].B,'offline-b');
  assert.equal(summary.migrations[1].B,'offline-b','project B should retain its own same-name server');
} finally {
  await fs.rm(root,{recursive:true,force:true});
}
