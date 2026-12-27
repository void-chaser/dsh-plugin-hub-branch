from pathlib import Path as P
import runpy,json,re,secrets
b=P(__file__).resolve().parent;c=runpy.run_path(str(b/'check.py'));assert b==c['b']
prev=b.parent/'r15-nonmulti-49-20261225-1926'
read=lambda f:c['regular'](f).read_text(encoding='utf8')
meta=json.loads(read(prev/'prepared.json'));src=json.loads(read(b/'source.json'));assert src==c['audit']() and json.loads(read(b/'runtime.json'))==c['runtime']()
rid='acc21a66db994d3fb65ce295bc2fbf56';nonce=secrets.token_hex(24)
files={}
for n in ['host.py','case.mjs','page.mjs','scenario.mjs','boot.ps1','isolation.ps1','offline.mjs','review.mjs']:
 if n in meta['hashes']:assert c['digest'](prev/n)==meta['hashes'][n]
 files[n]=c['regular'](prev/n).read_bytes().decode()
old=re.findall(r"const expected(?:IndexSha|TgzSha|TgzSri) = '([^']+)';",files['case.mjs']);assert len(old)==3
s=files['case.mjs']
for x,y in zip(old,[c['index'],c['package'],c['sri']]):s=s.replace(x,y)
s=s.replace('nonmulti-49','winio-52a').replace('NONMULTI-49','WINIO-52A').replace('home49','home52a').replace('runtime49','runtime52a').replace('matrix).length===10','matrix).length===11').replace('result.ok &&= result.tgzSha256','result.ok &&= result.tgzBytes===414312 && result.tgzSha256')
files['case.mjs']=s
files['scenario.mjs']=files['scenario.mjs'].replace("'/hook']","'/hook','/fail/500']").replace(' if(path===paths[0])',' if(path===paths[3])return [500,0]\n if(path===paths[0])')
files['page.mjs']=files['page.mjs'].replace("['hist-04',paths[1]","['hist-03',paths[3],10,[[500,0]]],['hist-04',paths[1]")
boot=files.pop('boot.ps1').replace(meta['runId'],rid).replace(json.loads(read(prev/'batch.json'))['challenge'],nonce).replace(meta['hashes']['seal.json'],'SEALHASH')
files['boot.template.ps1']=boot
s=files['host.py'].replace(prev.name,b.name).replace(meta['runId'],rid).replace('H49-','H52a-').replace('2026-12-25T20:30:00','2026-12-26T02:20:00').replace('len(names)<64','len(names)<80')
s=s.replace("old=B.parent/'r15-hist03-20261225-000617-9857ce0d'","old=B").replace('8076fe002a1a433f1e6cca7592a74c23f5f56625b55627753a39e41a19436829',c['digest'](b/'check.py'))
s=s[:s.index(' a=base')]+f""" assert base['audit']()==load(B/'source.json') and base['runtime']()==load(B/'runtime.json')
 dump(B/'batch.json',dict(runId='{rid}',challenge='{nonce}',time=now(),source=sha(read(B/'source.json')),runtime=sha(read(B/'runtime.json'))))
"""+s[s.index(' print(now()'):]
s=s[:s.index(' probe=fixed')]+f""" iso=fixed(B/'isolation.ps1','{meta['hashes']['isolation.ps1']}').decode()
 boot=fixed(B/'boot.template.ps1','{c['sha'](boot.encode())}').decode()
"""+s[s.index(' cli=fixed'):]
s=s.replace("for n in ['isolation.ps1','boot.ps1','catalog.json','seal.json']:","for n in ['boot.ps1','catalog.json','seal.json']:").replace("'scenario.mjs','host.py']","'scenario.mjs','host.py','check.py','offline.mjs','source.json','runtime.json']")
s=s.replace("assert call('connect','connect','--id',instance)['exit']==0", """cmd=[str(wsb),'connect','--id',instance,'--raw'];start=now()
  try:code=sp.run(cmd,stdout=sp.DEVNULL,stderr=sp.DEVNULL,stdin=sp.DEVNULL,timeout=120).returncode
  except sp.TimeoutExpired:code=None
  dump(B/'connect.json',dict(runId=rid,start=start,end=now(),command=cmd[1:],exit=code));print('connect',code);assert code==0""")
s=s.replace("  validate(True);assert not (B/'start.json')", "  assert base['audit']()==load(B/'source.json') and base['runtime']()==load(B/'runtime.json')\n  validate(True);assert not (B/'start.json')")
s=s.replace("  target=B/'evidence'", "  target=B/'evidence'")
s=s.replace("  if 'instance' in fin", "  if 'instance' in fin")
s=s.replace(" if 'instance' in fin:"," assert base['ledger'](files['SHA256SUMS.txt'].decode().splitlines(),target,len(names)-2)\n if 'instance' in fin:")
files['host.py']=s
files['review.mjs']=files['review.mjs'].replace(prev.name,b.name)
s=files['offline.mjs'].replace("'assemble.mjs','derive.mjs'","'review.mjs'").replace('len(names)<64','len(names)<80').replace('14*3+5+10+4<64','15*3+5+11+2+4<80').replace('[[200,2000],[200,3000],[200,16000]]','[[200,2000],[200,3000],[200,16000],[500,0]]')
s=s.replace('const report={pass:true,runId', '''const source=json('source.json'),batch=json('batch.json'),catalog=json('catalog.json')
const checks=spawnSync(process.env.PY52,['-I','-B','-X','utf8','ledger.py'],{encoding:'utf8'})
assert.equal(checks.status,0,checks.stderr);const ledger=JSON.parse(checks.stdout)
test('ledger positive, tamper, traversal, collision, missing',ledger.pass&&ledger.count===5)
test('R15WINIO audited source and rc5 runtime',source.candidate==='R15WINIO'&&source.verified===102&&source.bytes===414312&&Object.keys(source.changed).length===99&&source.staged===0&&Object.keys(source.members).length===172&&Object.keys(json('runtime.json')).length===1891&&batch.source===sha('source.json')&&batch.runtime===sha('runtime.json'))
test('package and both resources pinned', [source.package,source.sri,source.members['lib/index.js'],source.members['lib/client.js']].every(x=>driver.includes(x))&&catalog.filter(x=>x.path.endsWith('.tgz')).length===1&&catalog.some(x=>x.sha===source.package&&x.bytes===414312))
test('11 ordered cases',driver.includes('matrix).length===11')&&page.includes("['hist-03',paths[3],10,[[500,0]]]")&&paths[3]==='/fail/500'&&page.indexOf("['hist-03'")>page.indexOf("['hist-02'")&&page.indexOf("['hist-03'")<page.indexOf("['hist-04'"))
const seed=[[200,0],[200,9000],[500,9000]];assert.deepEqual(seed.slice().map(()=>endpoint('/hook',seed)),[[200,0],[200,9000],[500,9000]])
test('B3-01 queue isolated',!seed.length&&!endpoint('/hook',seed)&&page.includes('[[200,9000],[500,9000]],8000'))
const report={pass:true,runId,ledger,identity:{tree:source.tree,manifest:source.manifest,verified:source.verified,package:source.package,sri:source.sri,bytes:source.bytes,members:172,server:source.members['lib/index.js'],client:source.members['lib/client.js'],runtime:1891}''')
files['offline.mjs']=s
for n,text in files.items():
 assert all(x not in text for x in old) and meta['runId'] not in text
 with (b/n).open('xb') as f:f.write(text.encode())
print(list(files))
