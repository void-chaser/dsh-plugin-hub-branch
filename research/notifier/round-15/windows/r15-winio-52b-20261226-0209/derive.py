import hashlib,json,re,runpy
from pathlib import Path as P
b=P(__file__).resolve().parent
assert __debug__ and b==P.cwd()==P('WORKSPACE/dsh-plugin-hub/research/notifier/round-15/windows/r15-winio-52b-20261226-0209')
o=b.parent/'r15-multi-50b-20261225-2327';a=b.parent/'r15-winio-52a-20261226-0136'
rid='d42c9b85ba1149c9b0c8e41b619d989f';cut='2026-12-26T02:45:00+08:00'
sha=lambda d:hashlib.sha256(d).hexdigest()
def get(p,h):
 for q in [p,*p.parents]:assert not q.lstat().st_file_attributes&1024
 assert p.stat().st_nlink==1;d=p.read_bytes();assert sha(d)==h,p;return d

def save(n,d):
 if isinstance(d,str):d=d.encode()
 with (b/n).open('xb') as f:f.write(d)
 return sha(d)
assert not P('WORKSPACE/H52b-'+rid).exists()
proof=json.loads(get(o/'prepared.json','419405edce1d774c846731bf9cd8013ef18159165868f62224272b36e6205c99'))
old={k:get(o/k,h) for k,h in proof['hashes'].items()}
old['offline.mjs']=get(o/'offline.mjs','40588c92a0541032990feb0442abc154fa1d400cc3e75bb5432f2ef8e06b7fb8')
old['check50.py']=get(o/'check50.py','f7e6bac26d288f11cef2e3464604df43a9b7be2f546d84151a84dc90888a8d43')
oldmeta=json.loads(get(o/'batch.json','10d29b25de3f9245fb9d4b878a73341094407220011c0839efd36676fea20166'))
assert oldmeta['runId']==proof['runId'] and oldmeta['challenge']==json.loads(old['seal.json'])['challenge']
identity=get(a/'check.py','536a1747e7327d5d3388e5865f118a6de611af6b4e29eb45b1bd9bb0e9dc0d8e').decode().replace(a.name,b.name)
idh=save('check.py',identity);base=runpy.run_path('check.py')
for home,h,count in [(a,'daded451d70ff66f557e4d9952a07f96551cc0f4b9ba3914fae3a7658b4262e1',98),(o/'evidence','8eafe68a5e22349cf441737a2610ad3266eeef109ef596b7f4905d73ee752de9',11)]:
 base['ledger'](get(home/'SHA256SUMS.txt',h).decode().splitlines(),home,count)
for n in ['lib','fixtures']:(b/n).mkdir()
for n in ['offline.mjs','page.mjs','ui.mjs','profile.mjs','scenario.mjs','fixtures/approval-fixture.mjs','fixtures/mock-llm.mjs','lib/question-answer.cjs']:save(n,old[n])
case=old['case.mjs'].decode();replaced=[]
for key,target in [('IndexSha','index'),('TgzSha','package'),('TgzSri','sri')]:
 pat="const expected"+key+" = '([^']+)';";v,=re.findall(pat,case);assert v!=base[target];replaced.append(v);case=case.replace(v,base[target])
save('case.mjs',case)
def sub(n):return old[n].decode().replace(o.name,b.name).replace(proof['runId'],rid).replace('H50b-','H52b-')
host=sub('host.py').replace('2026-12-26T00:15:00+08:00',cut)
host=host.replace("old=B.parent/'r15-hist03-20261225-000617-9857ce0d'",f"old=B.parent/'{o.name}'")
host=host[:host.index('assert sha(read(old')]+f"assert sha(read(B/'check.py'))=='{idh}'\nbase=runpy.run_path(str(B/'check.py'))\n"+host[host.index('tools=base'):]
host=host.replace(" dump(B/'batch.json'",f" assert a==load(B.parent/'{a.name}'/'source.json') and rt==load(B.parent/'{a.name}'/'runtime.json')\n dump(B/'batch.json'")
host=host[:host.index(' probe=fixed')]+f''' iso=fixed(old/'isolation.ps1','{sha(old['isolation.ps1'])}')
 boot=fixed(old/'boot.ps1','{sha(old['boot.ps1'])}').decode().replace('{proof['runId']}',rid).replace('{oldmeta['challenge']}',challenge).replace('{sha(old['seal.json'])}','SEALHASH')
'''+host[host.index(' cli=fixed'):]
host=host.replace('write_bytes(iso.encode())','write_bytes(iso)');assert cut in host
save('host.py',host)
checker=sub('check50.py').replace(replaced[2],base['sri'])
checker=checker.replace(" a['tests']+=['isolated-49-identical'",''' base=runpy.run_path('check.py');src=load('source.json');rt=load('runtime.json')
 assert src==base['audit']() and rt==base['runtime']()
 assert src==load(B.parent/'r15-winio-52a-20261226-0136/source.json') and rt==load(B.parent/'r15-winio-52a-20261226-0136/runtime.json')
 files={m['path']:m['sha'] for m in cat};assert len(files)==1902
 assert {n:h for n,h in files.items() if n.startswith('app/')}=={'app/'+n:h for n,h in rt.items()}
 assert [n for n in files if n.endswith('.tgz')]==[base['tgz'].name] and files[base['tgz'].name]==src['package']
 assert files['source.json']==sha(P('source.json').read_bytes()) and all(files[n]==h for n,h in prepared['hashes'].items() if n.endswith(('.mjs','.cjs')))
 a['identity']={k:v for k,v in src.items() if k not in ('members','changed')};a['identity'].update(server=base['index'],client=base['client'],members=len(src['members']),runtime=len(rt))
 a['tests']+=['51-ledger-102','99-blobs-temporary-tree','tgz-172-dual-sha','52a-identical','runtime-1891','only-one-package','isolated-49-identical' ''')
save('check52.py',checker)
for p in b.rglob('*'):
 if p.is_file():assert not any(v.encode() in p.read_bytes() for v in replaced)
save('baseline.json',json.dumps(dict(baseline=o.name,verified={n:sha(d) for n,d in old.items()},guest50b=11,ledger52a=98,identityAudit=idh,runId=rid,cutoff=cut,oldFingerprintsAbsent=True),indent=2))
print('50b prepared + 11 guest; 52a 98; old fingerprints absent',rid,cut)
