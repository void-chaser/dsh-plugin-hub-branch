import hashlib, json,subprocess as sp,zipfile,runpy,sys,ast,re
from pathlib import Path as P
B=P(__file__).resolve().parent
assert B==P.cwd() and B.name=='r15-winio-52b-20261226-0209'
def sha(data):return hashlib.sha256(data).hexdigest()
def load(p):return json.loads(P(p).read_bytes())
def store(p,data):
 with P(p).open('x',encoding='utf8') as f:json.dump(data,f,ensure_ascii=False,indent=2)
if sys.argv[1]=='offline':
 a=load('unit.json');prepared=load('prepared.json');assert a['runId']==prepared['runId'] and prepared['count']==1902
 for n,h in a['hashes'].items():assert sha(P(n).read_bytes())==h
 for n,h in prepared['hashes'].items():assert sha(P(n).read_bytes())==h
 for n in ('boot.ps1','isolation.ps1'):
  cmd=f"if($PSVersionTable.PSVersion.ToString(2) -ne '5.1'){{exit 2}};$t=$null;$e=$null;[void][Management.Automation.Language.Parser]::ParseFile((Resolve-Path '{n}'),[ref]$t,[ref]$e);if($e.Count){{exit 1}}"
  q=sp.run(['powershell.exe','-NoProfile','-NonInteractive','-Command',cmd]);a['syntax'][n]=q.returncode;assert q.returncode==0;a['tests'].append('PS5.1:'+n)
 assert prepared['hashes']['isolation.ps1']=='c40b773212c5ee01ca5b62566159d656ad538f3209ac3b20a4db7b84e66c31d4'
 assert P('config.wsb').read_text().count('>Disable<')==6
 assert load('source.json')['sri']=='sha512-LJUArvf0qsG6VXKj6LjrNGwuRFY9mWmONeiDL5Ct+0V3DClmIHxISjFYpYvSsd65PvYGEXYaXP58It/63AZlbw=='
 inp=P('WORKSPACE/H52b-d42c9b85ba1149c9b0c8e41b619d989f/inbox');assert inp.resolve()==inp
 with zipfile.ZipFile(inp/'data.zip') as z:
  cat=load('catalog.json');assert z.namelist()==[m['path'] for m in cat]
  for m in cat:assert sha(z.read(m['path']))==m['sha']
 base=runpy.run_path('check.py');src=load('source.json');rt=load('runtime.json')
 assert src==base['audit']() and rt==base['runtime']()
 assert src==load(B.parent/'r15-winio-52a-20261226-0136/source.json') and rt==load(B.parent/'r15-winio-52a-20261226-0136/runtime.json')
 files={m['path']:m['sha'] for m in cat};assert len(files)==1902
 assert {n:h for n,h in files.items() if n.startswith('app/')}=={'app/'+n:h for n,h in rt.items()}
 assert [n for n in files if n.endswith('.tgz')]==[base['tgz'].name] and files[base['tgz'].name]==src['package']
 assert files['source.json']==sha(P('source.json').read_bytes()) and all(files[n]==h for n,h in prepared['hashes'].items() if n.endswith(('.mjs','.cjs')))
 a['identity']={k:v for k,v in src.items() if k not in ('members','changed')};a['identity'].update(server=base['index'],client=base['client'],members=len(src['members']),runtime=len(rt))
 a['tests']+=['51-ledger-102','99-blobs-temporary-tree','tgz-172-dual-sha','52a-identical','runtime-1891','only-one-package','isolated-49-identical' ,'six-disable','SRI512','zip-1902']
 def verify(entries,data):return all(sha(data[k])==v for k,v in entries.items())
 data={n:P(n).read_bytes() for n in prepared['hashes']};assert verify(prepared['hashes'],data);data['case.mjs']+=b'!';assert not verify(prepared['hashes'],data)
 a['tests'].append('ledger-positive-negative');a.update(prepared=sha(P('prepared.json').read_bytes()),verified=len(cat),**{'pass':True});store('offline.json',a);print(a['syntax'],len(a['tests']),a['verified'],a['prepared'])
if sys.argv[1]=='review':
 e=B/'evidence';fin=load(e/'finish.json');col=load('collected.json');ready=load(e/'ready.json');files=col['sha256'];assert fin['instance']==load('start.json')['response']['Id']
 for n,h in files.items():
  assert re.fullmatch(r'(?:(?:ready|finish|report)\.json|SHA256SUMS\.txt|[a-z0-9][a-z0-9_-]{0,47}\.png)',n)
  assert sha((e/n).read_bytes())==h
 ledger=(e/'SHA256SUMS.txt').read_text().splitlines();assert fin['ledger']==files['SHA256SUMS.txt'] and sorted(ledger)==sorted(h+' *'+n for n,h in files.items() if n not in ['finish.json','SHA256SUMS.txt'])
 r=load(e/'report.json') if 'report.json' in files else {};s=(r.get('sessions') or [{}])[0];p=s.get('page') or r.get('page') or {}
 for x in p.get('screens',[]):assert files[x['name']]==x['sha256']
 review=dict(files=len(files),ledger=fin['ledger'],stage=fin['stage'],driverExit=fin.get('driverExit'),error=r.get('error'),failure=p.get('failure'),iso=[(x.get('phase'),x.get('ok'),x.get('dns',{}).get('classification'),x.get('proxy',{}).get('winhttpDirect')) for x in [ready['iso'],fin.get('pre',{}),*[v['proof'] for v in r.get('isolation',[]) if 'proof' in v],fin.get('post') or {}]],mock=r.get('mock'),host=s.get('host'),stop=s.get('stop'),edge=s.get('browserStop'),pkg=s.get('package') or r.get('package'),load=s.get('runtimeLoad'),combo=p.get('combo'),rpc=p.get('rpc'),actions=p.get('actions'),gates=p.get('gates'),reads=p.get('reads'),bindings=p.get('bindings'),sse=p.get('sse'),matrix=r.get('matrix'),logs=r.get('logs'),marks=r.get('marks'),images=[v['name'] for v in p.get('screens',[])],blocked=p.get('blocked'),errors=p.get('errors'))
 store('review.json',review)
 for k,v in review.items():print(k,str(v)[:550] if k!='logs' else str(v.get('fixture',[]))[:1800])
 print('last DOM',p.get('dom',{}).get('failure',{}).get('text','')[:1300])
