const {context,sha}=require('./windows.cjs'),fs=require('node:fs'),path=require('node:path'),net=require('node:net'),assert=require('node:assert/strict'),{spawnSync}=require('node:child_process');
function closed(port){return new Promise(resolve=>{const s=net.connect(port,'127.0.0.1');s.on('connect',()=>{s.destroy();resolve(false)});s.on('error',e=>resolve(e.code==='ECONNREFUSED'))})}
async function run(c,fail){
 c.checkFiles();const tag=fail?'controlled':'verify',tmp=fs.mkdtempSync(path.join(c.base,tag+'-')),sentinel=path.join(c.base,tag+'.sentinel');fs.writeFileSync(sentinel,'outside');const before=sha(sentinel);
 const script=path.join(c.mods,'dsh-verify-isolated/skills/dsh-verify-isolated/scripts/verify-isolated.mjs');
 const env={...c.env,TEMP:tmp,TMP:tmp,TMPDIR:tmp};delete env.DSH_PROFILE_DIR;delete env.DSH_HOME;
 const args=[script,'--json','--port','0','--no-build',...(fail?[path.join(c.base,'does-not-exist-plugin')]:['--probe-provider-usage',path.join(c.mods,'dsh-provider-usage')])];
 const r=spawnSync(c.node,args,{cwd:c.base,env,encoding:'utf8',timeout:120000,windowsHide:true});
 const clean=str=>str.replace(/([?&]token=)[^\s"&]+/gi,'$1[redacted]');c.save(tag+'.log',clean(r.stderr||''));
 const v=JSON.parse(clean(r.stdout||'{}'));const data={exit:r.status,scriptSha256:sha(script),args,verdict:v,tempLeft:fs.readdirSync(tmp),sentinel:sha(sentinel)===before,tokenInJson:/[?&]token=/.test(r.stdout)};
 if(v.port?.actual)data.portClosed=await closed(v.port.actual);if(v.dshHome)data.homeRemoved=!fs.existsSync(v.dshHome);
 if(v.pid){try{process.kill(v.pid,0);data.pidGone=false}catch(e){data.pidGone=e.code==='ESRCH'}}
 c.save(tag+'.json',data);console.log(c.runtime,tag,r.status,v.ready,v.cleanup,data.tempLeft,data.portClosed,data.pidGone);
 assert.equal(r.status,fail?1:0);assert(data.sentinel&&!data.tokenInJson);assert.deepEqual(data.tempLeft,[]);
 assert(r.stderr.includes(c.runtime));if(fail){assert(/plugin add 失败/.test(r.stdout+r.stderr));return}
 assert(v.ok&&v.ready&&v.cleanup==='done'&&v.dsh.version===c.runtime&&data.homeRemoved&&data.portClosed&&data.pidGone);assert(r.stderr.includes('未验证（无凭据）'));
}
(async()=>{for(const rc of ['3','4'])for(const fail of [false,true])try{await run(context(rc),fail)}catch(e){console.error(rc,e.message);process.exitCode=1}})();
