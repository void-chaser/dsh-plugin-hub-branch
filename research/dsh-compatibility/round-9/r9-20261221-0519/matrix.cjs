const fs=require('node:fs'),path=require('node:path'),{createRequire}=require('node:module'),{pathToFileURL}=require('node:url'),assert=require('node:assert/strict');
const req=createRequire(path.join(process.env.W3C_DSH_INSTALL,'package.json'));
(async()=>{
 const boot=req.resolve('@deepseek-ai/dsh-app-boot');
 const {evaluatePluginCompatibility:check,getDshRuntimeVersion:version}=await import(pathToFileURL(boot).href);
 const runtime=version();assert.equal(runtime,process.env.W3C_EXPECTED_VERSION);
 const web=req('@deepseek-ai/dsh-web-app/package.json').version;assert.equal(web,runtime);
 const {dshVersionError}=await import(pathToFileURL(path.resolve(__dirname,'../../../../worktrees/r9-min/packages/dsh-verify-isolated/skills/dsh-verify-isolated/scripts/lib/dsh-entry.mjs')).href);
 const pkgs=Object.values(require('./packages.json')).map(p=>p.manifest);
 const data={boot,runtime,web,actual:{},rules:[]};
 for(const m of pkgs){assert.equal(check(m,{}),undefined);data.actual[m.name]='allowed'}
 const denied=['0.2.2-rc.2','0.3.0-rc.2','','invalid','0.3.0-rc.03','0.3.0-rc','0.3.0-beta.9','0.3.0-1','1.0.0+broken..meta','01.0.0'];
 for(const v of [...denied,'0.3.0-rc.3','0.3.0-rc.3+build.01','0.3.0-rc.3.0','0.3.0-rc.4','0.3.0-rc.5','0.3.0-rc.10','0.3.0','0.3.1-rc.1','0.4.0-alpha.1','1.0.0']){
  const allowed=!denied.includes(v),verify=dshVersionError(v);assert.equal(verify===null,allowed,v);
  const official={};for(const m of pkgs.filter(m=>m.engines?.dsh)){
   let result;try{result=check(m,{},v)}catch(e){if(!e.message.startsWith('Invalid dsh runtime version:'))throw e;result='invalid'}
   assert.equal(result===undefined,allowed,v);if(result && result!=='invalid')assert.deepEqual(result.requirements,{'engines.dsh':'>=0.3.0-rc.3'});
   official[m.name]=result===undefined?'allow':result==='invalid'?'invalid':'below';
  }assert.equal(Object.keys(official).length,4);data.rules.push({v,allowed,verify,official});
 }
 console.log(JSON.stringify(data,null,2));
})().catch(e=>{console.error(e);process.exitCode=1});
