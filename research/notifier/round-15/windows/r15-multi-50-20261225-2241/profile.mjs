import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import {spawnSync} from 'node:child_process'
const disabled=['llm-deepseek','llm-deepseek-account','deepseek-account','deepseek-auth','cli-account','mcp-account','web-search-deepseek','web-deepseek-api','web-fetch-http','session-telemetry-otel','desktop-product-telemetry','product-analytics','ui-account-notifications','remote-connection','ui-connector-account','plugin-package-inventory-deepseek']
export function patch(port,original,exe,environment){
 if(!Number.isInteger(port)||port<1||port>65535)throw Error('port')
 const extra=[...disabled.map(id=>({id,disabled:true})),{id:'connection',config:{trustedHosts:[],recovery:{followBrowserNetwork:false}}},{id:'agent-default-model',config:{provider:'r15mock',model:'r15-mock'}},{insert:[{id:'llm-pi-ai-r15mock',name:'@deepseek-ai/dsh-llm-pi-ai/provider',config:{provider:'r15mock',displayName:'R15 Mock',api:'openai-completions',baseURL:`http://127.0.0.1:${port}/v1`,apiKeyEnv:'R15_MOCK_KEY',models:[{id:'r15-mock',name:'R15 Mock',contextWindow:128000}]}},{id:'r15-approval-fixture',name:'r15-approval-fixture'}]}]
 const merge=spawnSync(exe,['-e',`
 const path=require('node:path'),anchor=path.join(path.dirname(process.execPath),'resources/app.asar/dsh/node_modules/@deepseek-ai/dsh-app-boot/package.json')
 const yaml=require('node:module').createRequire(anchor)('yaml')
 const [original,extra]=JSON.parse(process.env.PATCH_INPUT)
 const parse=text=>{const doc=yaml.parseDocument(text);if(doc.errors.length||doc.warnings.length||!yaml.isSeq(doc.contents))throw Error('yaml');return doc}
 const base=parse(original),before=base.toJS()
 if(extra.length!==19||extra.filter(x=>x.disabled===true).length!==16)throw Error('disabled')
 for(const row of extra)base.contents.add(base.createNode(row))
 const out=base.toString(),actual=parse(out).toJS()
 require('node:assert/strict').deepEqual(actual,[...before,...extra]);process.stdout.write(out)
 `],{encoding:'utf8',timeout:15000,windowsHide:true,env:{...environment,ELECTRON_RUN_AS_NODE:'1',PATCH_INPUT:JSON.stringify([original,extra])}})
 if(merge.status!==0||!merge.stdout.trim())throw Error('merge-'+merge.status)
 return merge.stdout
}
export function setup(profileDir,port,runtimeDir,exe,env,root,report,home){
 const f=path.join(profileDir,'cordis.patch.yml')
 const text=patch(port,fs.existsSync(f)?fs.readFileSync(f,'utf8'):'[]',exe,env())
 fs.writeFileSync(f,text);report.patch={sha:crypto.createHash('sha256').update(text).digest('hex'),disabled,followBrowserNetwork:false,trustedHosts:[],provider:'r15mock',mockPort:port,errors:0,warnings:0}
 const dir=path.join(profileDir,'node_modules','r15-approval-fixture');fs.mkdirSync(dir)
 fs.copyFileSync(path.join(root,'fixtures','approval-fixture.mjs'),path.join(dir,'approval-fixture.mjs'),fs.constants.COPYFILE_EXCL)
 fs.writeFileSync(path.join(dir,'package.json'),JSON.stringify({name:'r15-approval-fixture',version:'0.0.0',type:'module',main:'./approval-fixture.mjs'}),{flag:'wx'})
 const stamp=new Date().toISOString(),workspaces={}
 for(const tag of ['A','B']){
  const folder=path.join(runtimeDir,'ws-'+tag.toLowerCase());fs.mkdirSync(folder)
  workspaces[crypto.randomUUID()]={path:folder,title:'R15 Workspace '+tag,sessionIds:[],createdAt:stamp,updatedAt:stamp}
 }
 const ids=Object.keys(workspaces);report.workspaces=ids.map(id=>({id,title:workspaces[id].title}))
 const storage=path.join(home,'storages');fs.mkdirSync(storage,{recursive:true})
 fs.writeFileSync(path.join(storage,'workspace.json'),JSON.stringify({unit:{name:'workspace',version:2},global:{initialized:true,workspaceIds:ids,archivedSessionIds:[],pinnedSessionIds:[],defaultWorkspaceId:ids[0]},tables:{workspaces}}))
}
