from pathlib import Path as P
import hashlib, json
B=P(__file__).resolve().parent
assert B==P('WORKSPACE/dsh-plugin-hub/research/notifier/round-15/windows/r15-multi-50-20261225-2241')
prior=B.parent/'r15-nonmulti-49-20261225-1926'
kit=B.parent/'r15-tools44-resume-20261224-0926/tools/notifier/kit'
def sha(data):return hashlib.sha256(data).hexdigest()
def take(path,h):
 for x in [path,*path.parents]:assert not x.lstat().st_file_attributes&1024
 data=path.read_bytes();assert sha(data)==h,path
 return data.decode().replace('\r\n','\n')
def put(n,data):
 p=B/n;p.parent.mkdir(exist_ok=True)
 with p.open('x',encoding='utf8',newline='\n') as f:f.write(data)
def section(s,a,b):return ''.join(s.splitlines(True)[a-1:b])
h=take(prior/'host.py','6cb076ab58257ce2c76c927b7b7900f8365f13a46995e8d8fa7f00e740c633ed')
c=take(prior/'case.mjs','1c178eb87d2f25e1e13f8ccb6eebd29305b31329b45024a907b9959c5a45af9a')
p=take(prior/'page.mjs','e8a85372daa3afe8a6b3b3a8b77fdf16322e4347430f39c1a4af00e1cef0227a')
s=take(prior/'scenario.mjs','737c6dba116e6b06c3a136ea744dfaa110b9323b77943809461c123414a57b80')
take(prior/'boot.ps1','7f6f07e88b2ae47d8d90baf9f8b8fcda756923c9c1ebe53698d0a221e8ddbc1c')
take(prior/'isolation.ps1','c40b773212c5ee01ca5b62566159d656ad538f3209ac3b20a4db7b84e66c31d4')
inputs={'fixtures/mock-llm.mjs':'982e9e1d80556b6546ce3cc2900dba696bcfe9caad8d2ba8acffc58d65f4feea','fixtures/approval-fixture.mjs':'1960fcd9b8b10701482196b5b4e6d4e6b2291fc4c566210f57aeb36ec852de04','lib/question-answer.cjs':'fefadbf8a31a4f4f37315ed88fd81dfd553b55739921849bd51b6193122b2245'}
for n,d in inputs.items():
 t=take(kit/n,d)
 if 'approval-' in n:t=t.replace('displayReason: reason',"displayReason: { en: 'r15_noop_guarded: ' + reason, zh: 'r15_noop_guarded: ' + reason }")
 if 'mock-' in n:
  t=t.replace('const toolCallId = callIdTag',"if(!['r15_noop_guarded','ask_user_question'].includes(spec.name) || !tools.includes(spec.name)){log({kind:'tool-not-declared',name:spec.name});finish('stop');return}\n    const toolCallId = callIdTag")
  t=t.replace("const isTitle = tools.length", "const isTitle = tools.length")
  t+="\nif (process.send) process.once('message', msg=>{if(msg==='close'){server.close(()=>{log({kind:'closed'});process.disconnect()});server.closeIdleConnections()}})\n"
 put(n,t)
put('sources.json',json.dumps(inputs,indent=2))
h=h.replace(prior.name,B.name).replace('H49-','H50-').replace('6e2fa12cfc2145dcb80aaf543ed98656','b738f67e512d495f998e18bd0899bc8c').replace('2026-12-25T20:30:00','2026-12-25T23:45:00')
h=h.replace("'scenario.mjs'", "'scenario.mjs','profile.mjs','ui.mjs',"+','.join(map(repr,inputs)))
h=h.replace("assert call('connect','connect','--id',instance)['exit']==0", """cmd=[str(wsb),'connect','--id',instance,'--raw'];start=now()
  q=sp.run(cmd,stdout=sp.DEVNULL,stderr=sp.DEVNULL,stdin=sp.DEVNULL,timeout=120)
  dump(B/'connect.json',dict(runId=rid,start=start,end=now(),command=cmd[1:],exit=q.returncode));print('connect',q.returncode);assert q.returncode==0""")
put('host.py',h)
put('scenario.mjs',s[s.index('export const png'):s.index('export const paths')]+s[s.index('export function observerFiles'):])
put('page.mjs',section(p,1,62).replace('.dn-set-historyTools button','button,[role=treeitem]').replace('btn.innerText.trim()',"(btn.getAttribute('aria-label')||btn.innerText).trim().slice(0,100)")+"}\n"+section(p,135,218).replace('port,url,hook,report,shotDir,client,check,sequence,rx,journal','port,url,report,shotDir,client,check,logs,marks,forbidden').replace('let intercept, active, fatal=false','let fatal=false').replace('const id=m.requestId','const id=m.requestId; monitor(method,m)').replace('evaluate((base,token)=>','evaluate((base,token,synthetic)=>').replace('!body.includes(token)','!body.includes(token) && !body.includes(synthetic)').replace('},origin,secret)','},origin,secret,forbidden)')+section(p,301,316).replace(' && /^http:\\/\\/127\\.0\\.0\\.1:\\d+$/.test(hook) && new URL(hook).origin!==origin','')+section(p,318,324)+section(p,326,328))
c=c.replace('nonmulti-49','multi-50').replace('runtime49','runtime50').replace('dsh-home49','dsh-home50').replace('paths.includes(value)||','').replace('R15_MODE: \'host\',',"R15_MODE: 'host', R15_MOCK_KEY: synthetic, R15_FIXTURE_LOG: fixtureFile,")
c=section(c,1,192)+"  setup(profileDir,mockPort,runtimeDir,electronExe,minimalEnv,root,report,dshHome)\n"+section(c,236,480)+section(c,481,492).replace('listen,paths,png','png').replace('let sequence=1,rx','const sequence=1')+section(c,494,512).replace('hook:rx.hook,rx,','logs,marks,forbidden:synthetic,')
put('case.mjs',c)
put('tail.part',section(take(prior/'case.mjs','1c178eb87d2f25e1e13f8ccb6eebd29305b31329b45024a907b9959c5a45af9a'),529,543))
