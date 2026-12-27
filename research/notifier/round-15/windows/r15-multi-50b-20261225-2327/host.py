from pathlib import Path as P
import hashlib,json,os,sys,runpy,secrets,subprocess as sp,time,datetime,re,zipfile,xml.etree.ElementTree as ET
B=P(__file__).resolve().parent
old=B.parent/'r15-hist03-20261225-000617-9857ce0d'
def sha(d):return hashlib.sha256(d).hexdigest()
def assertpath(p):
 for q in [p,*p.parents]:assert not q.lstat().st_file_attributes&1024,q
 assert p.resolve()==p and (p.is_dir() or p.stat().st_nlink==1)
 return p
def read(p):return assertpath(p).read_bytes()
def dump(p,x):
 with p.open('x',encoding='utf8') as f:json.dump(x,f,indent=1,ensure_ascii=False)
def load(p):return json.loads(read(p))
def now():return datetime.datetime.now().astimezone().isoformat()
assert __debug__ and B==P('WORKSPACE/dsh-plugin-hub/research/notifier/round-15/windows/r15-multi-50b-20261225-2327')
assertpath(B)
assert sha(read(old/'check.py'))=='8076fe002a1a433f1e6cca7592a74c23f5f56625b55627753a39e41a19436829'
base=runpy.run_path(str(old/'check.py'))
tools=base['tools']
if sys.argv[1]=='audit':
 a=base['audit']();dump(B/'source.json',a)
 rt=base['runtime']();dump(B/'runtime.json',rt)
 dump(B/'batch.json',dict(runId='5a44b2e9f8284cdc90b578daf659cd85',challenge=secrets.token_hex(24),time=now(),source=sha(read(B/'source.json')),runtime=sha(read(B/'runtime.json'))))
 print(now());sys.exit(0)
meta=load(B/'batch.json');rid=meta['runId'];challenge=meta['challenge']
assert rid=='5a44b2e9f8284cdc90b578daf659cd85'
scratch=P('WORKSPACE/H50b-5a44b2e9f8284cdc90b578daf659cd85');inp=scratch/'inbox';out=scratch/'outbox';ctl=inp/'control'
wsb=P(os.environ['LOCALAPPDATA'])/'Microsoft/WindowsApps/wsb.exe'
assert sha(read(P('C:/Program Files/WindowsApps/MicrosoftWindows.WindowsSandbox_0.8.114.0_x64__cw5n1h2txyewy/wsb.exe')))=='4f9fe30377550174cdda53fba78d76f83692e0b10334d6c42e1af3771a6ba07c'
cut=datetime.datetime.fromisoformat('2026-12-26T00:15:00+08:00').timestamp()
flags='Networking ClipboardRedirection PrinterRedirection AudioInput VideoInput VGpu'.split()
def xml(bootsha):
 r=ET.Element('Configuration')
 for t in flags:ET.SubElement(r,t).text='Disable'
 ET.SubElement(r,'MemoryInMB').text='8192';maps=ET.SubElement(r,'MappedFolders')
 for d,g,m in [(inp,'WSBInput','true'),(out,'WSBOutput','false')]:
  f=ET.SubElement(maps,'MappedFolder');ET.SubElement(f,'HostFolder').text=str(assertpath(d));ET.SubElement(f,'SandboxFolder').text='C:\\'+g;ET.SubElement(f,'ReadOnly').text=m
 cmd=r'''C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe -NoLogo -NoProfile -NonInteractive -Command "$p='C:\WSBInput\boot.ps1'; if((Get-FileHash -LiteralPath $p -Algorithm SHA256).Hash -eq 'HASH'){& ([scriptblock]::Create([IO.File]::ReadAllText($p,[Text.Encoding]::UTF8)))}"'''.replace('HASH',bootsha)
 ET.SubElement(ET.SubElement(r,'LogonCommand'),'Command').text=cmd
 s=ET.tostring(r,encoding='unicode');q=ET.fromstring(s);assert all(q.findtext(t)=='Disable' for t in flags) and q.findtext('LogonCommand/Command')==cmd
 assert [tuple(i.text for i in f) for f in q.find('MappedFolders')]==[(str(inp),'C:\\WSBInput','true'),(str(out),'C:\\WSBOutput','false')]
 return s

def fixed(path,h):
 data=read(path);assert sha(data)==h;return data

def build():
 assert not scratch.exists() and assertpath(scratch.parent) and time.time()<cut
 assert sha(read(B/'runtime.json'))==meta['runtime'] and sha(read(B/'source.json'))==meta['source']
 rt=load(B/'runtime.json');src=load(B/'source.json')
 probe=fixed(tools/'guest/probe-lib.ps1','1e925a2ee39d0e6fa9a2ab1711a3e9a95a148a37815916a1060a18ab09adc467').decode('utf-8-sig')
 extra=fixed(old/'extra.ps1','e1d195ef119969021a069c88167f4caf9912527940b8921578cac1091cdc5081').decode().replace('Check47','Check48')
 extra=extra.replace(' if(!$r.ok){$r.dns.dotnetRecords=@();$r.dns.systemRecords=@();$r.dns.registryRecords=@()}', '')
 extra=extra.replace(' return $r', ''' $r.dnsService=(Get-Service -Name Dnscache -ErrorAction Stop).Status.ToString()
 $r.dnsStartType=(Get-Service -Name Dnscache -ErrorAction Stop).StartType.ToString()
 $trio='fec0:0:0:ffff::1,fec0:0:0:ffff::2,fec0:0:0:ffff::3'
 $r.dnsTrioException=($r.dns.classification -eq 'site-local-trio-no-route' -and $r.dns.sourcesMatch -and !$r.foreignDns -and !$r.dns.registryRecords.Count -and ($r.dns.dotnetAddresses -join ',') -ceq $trio -and ($r.dns.systemAddresses -join ',') -ceq $trio -and $r.dns.hasRouteToSiteLocalTrio -eq $false -and $r.dns.dotnetRecords.Count -eq 1 -and $r.dns.dotnetRecords[0].interfaceType -eq 'Loopback' -and $r.dns.dotnetRecords[0].interfaceIndex -eq $r.net[0].v6Index -and $r.net[0].v6Index -eq $r.net[0].v4Index)
 $r.dnsAllowed=($r.dns.classification -eq 'none' -or $r.dnsTrioException)
 if(!$r.dnsAllowed){$r.reasons+=@('dns-outside-approved-policy');$r.dns.dotnetRecords=@();$r.dns.systemRecords=@();$r.dns.registryRecords=@()}
 $r.ok=($r.ok -and $r.dnsAllowed -and $r.proxy.winhttpDirect -eq $true -and $r.proxy.winhttpExitCode -eq 0 -and !$r.errors.Count -and !$r.reasons.Count)
 if($r.ok){
  $r.ipv4=Test-LoopbackEcho ([Net.IPAddress]::Loopback)
  $r.ipv6=Test-LoopbackEcho ([Net.IPAddress]::IPv6Loopback)
  $r.ok=($r.ipv4.ok -and $r.ipv6.ok)
 }
 return $r''')
 iso=probe[probe.index('function Test-LoopbackEcho'):].rstrip()+'\n'+extra
 boot=fixed(old/'boot.ps1','7b95679262b6dbc7e2eb18bbfa2532f412b60d998fa5b52d9e66290e9190335e').decode().replace('9857ce0d24f14f97916594c0056529e7',rid).replace('Check47','Check48').replace('INSTANCE47','INSTANCE48').replace('CHALLENGE47',challenge).replace('265000','900000')
 boot=boot[:boot.index(' $denied=$false')]+boot[boot.index(" $stage='seal'"):];boot=boot.replace('inputDenied=$denied;','')
 boot=boot.replace('hash47','hash48').replace('emit47','emit48')
 boot=boot.replace(' $fin.end=', ''' $ledger=@($fin.files|ForEach-Object {$_.sha+' *'+$_.name})
 [IO.File]::WriteAllLines("$out\\SHA256SUMS.txt",[string[]]$ledger,$utf)
 $fin.ledger=hash48 "$out\\SHA256SUMS.txt"
 $fin.end=''')
 cli=fixed(tools/'notifier/kit/fixtures/official-cli.cjs','97df040fe29648654dbe52996ec2d3811343044de3c112df199bf63fe59ba7f1')
 tgz=base['tgz'];files={tgz.name:fixed(tgz,src['package']),'official-cli.cjs':cli,**{x:read(B/x) for x in ['source.json','case.mjs','page.mjs','scenario.mjs','profile.mjs','ui.mjs','fixtures/mock-llm.mjs','fixtures/approval-fixture.mjs','lib/question-answer.cjs']}}
 assert len(rt)==1891 and len(src['members'])==172
 for p in (scratch,inp,out,ctl):p.mkdir();assertpath(p)
 cat=[]
 with zipfile.ZipFile(inp/'data.zip','x',compression=zipfile.ZIP_STORED) as z:
  def add(s,d):
   base['rel'](s);z.writestr(s,d);cat.append(dict(path=s,bytes=len(d),sha=sha(d)))
  for s,h in rt.items():add('app/'+s,fixed(base['app']/base['rel'](s),h))
  for s,d in files.items():add(s,d)
 assert len({x['path'].lower() for x in cat})==len(cat)
 dump(inp/'catalog.json',cat);(inp/'isolation.ps1').write_bytes(iso.encode())
 seal=dict(runId=rid,challenge=challenge,deadline=int((cut+720)*1000),files=[dict(name=n,sha=sha(read(inp/n))) for n in ('data.zip','catalog.json','isolation.ps1')]);dump(inp/'seal.json',seal)
 boot=boot.replace('SEALHASH',sha(read(inp/'seal.json')));(inp/'boot.ps1').write_bytes(boot.encode())
 for n in ['isolation.ps1','boot.ps1','catalog.json','seal.json']:(B/n).write_bytes(read(inp/n))
 (B/'config.wsb').write_bytes(xml(sha(read(inp/'boot.ps1'))).encode())
 dump(B/'prepared.json',dict(time=now(),runId=rid,hashes={n:sha(read(B/n)) for n in ['isolation.ps1','boot.ps1','catalog.json','seal.json','config.wsb','case.mjs','page.mjs','scenario.mjs','profile.mjs','ui.mjs','fixtures/mock-llm.mjs','fixtures/approval-fixture.mjs','lib/question-answer.cjs','host.py']},count=len(cat),mapped=[str(inp),str(out)]))

def validate(empty):
 for p in [scratch,inp,out,ctl]:assertpath(p)
 assert set(scratch.iterdir())=={inp,out} and set(x.name for x in inp.iterdir())=={'data.zip','catalog.json','seal.json','isolation.ps1','control','boot.ps1'}
 if empty:assert not list(out.iterdir()) and not list(ctl.iterdir())
 doc=load(B/'prepared.json');assert doc['runId']==rid
 for n,h in doc['hashes'].items():
  fixed(B/n,h)
  if n in ('isolation.ps1','boot.ps1','catalog.json','seal.json'):fixed(inp/n,h)
 fixed(inp/'data.zip',load(B/'seal.json')['files'][0]['sha'])
 assert read(B/'config.wsb').decode()==xml(doc['hashes']['boot.ps1'])
 return doc

def call(label,*args):
 dest=B/(label+'.json');assert not dest.exists()
 cmd=[str(wsb),*args,'--raw'];start=now()
 try:
  p=sp.run(cmd,capture_output=True,timeout=90,stdin=sp.DEVNULL)
  raw=p.stdout.decode('utf-8-sig','replace');code=p.returncode
 except sp.TimeoutExpired as e:
  raw=(e.stdout or b'').decode('utf-8-sig','replace');code=None
 try:response=json.loads(raw)
 except ValueError:response=None
 rec=dict(runId=rid,start=start,end=now(),command=['wsb.exe',*args,'--raw'],exit=code,response=response,stdoutHash=sha(raw.encode()))
 dump(dest,rec);print(label,code,str(response)[:600],flush=True);return rec

def listing(label):
 x=call(label,'list');assert x['exit']==0
 rows=x['response']['WindowsSandboxEnvironments'];assert isinstance(rows,list);return rows

def identity(x):
 if isinstance(x,dict):
  ids=[v for k,v in x.items() if k.lower() in ('id','sandboxid','windowssandboxid','environmentid','windowssandboxenvironmentid','instanceid','sandboxenvironmentid')]
  if not ids and len(x)==1:ids=list(x.values())
  assert len(ids)==1;x=ids[0]
 assert isinstance(x,str) and re.fullmatch(r'(?i)[a-f0-9]{8}-?[a-f0-9]{4}-?[a-f0-9]{4}-?[a-f0-9]{4}-?[a-f0-9]{12}',x)
 return x.lower()

def owned(rows):
 start=load(B/'start.json');assert start['runId']==rid and start['exit']==0 and start['command']==['wsb.exe','start','--config',read(B/'config.wsb').decode(),'--raw']
 assert load(B/'before.json')['response']['WindowsSandboxEnvironments']==[]
 x=identity(start['response']);assert len(rows)==1 and identity(rows[0])==x
 return x

def readyok(r):
 assert r['runId']==rid and r['challenge']==challenge and r['seal']==sha(read(B/'seal.json')) and r['boot']==sha(read(B/'boot.ps1'))
 i=r['iso'];assert i['id']==rid and i['phase']=='ready' and i['ok'] is True and not i['reasons'] and not i['errors']
 assert i['guestIdentity']['tokenMatchesWdag'] and i['dualStack'] and i['ipv4']['ok'] and i['ipv6']['ok']
 assert len(i['net'])==1 and i['net'][0]['type']=='Loopback' and i['net'][0]['state']=='Up' and i['net'][0]['gatewayCount']==0
 assert not any(i[k] for k in ('activeNonLoopbackIps','nonLoopbackLinks','adapterUpCount','forwardingCount','foreignDns')) and not i['tunnels']['tunnelInterfaceCount']
 assert i['routes'] and all(x['isLoopbackIf'] and x['isLocalNextHop'] and x['prefix'] in ('127.0.0.0/8','127.0.0.1/32','127.255.255.255/32','::1/128','224.0.0.0/4','255.255.255.255/32','ff00::/8') for x in i['routes'])
 d=i['dns'];assert d['sourcesMatch'] and not d['registryRecords'] and d['hasRouteToSiteLocalTrio'] is False and i['dnsAllowed'] is True
 assert all(d[k] is True for k in ['dotnetReadOk','systemReadOk','registryReadOk'])
 nic=i['net'][0];idx=nic['v6Index'];assert idx==nic['v4Index'] and idx>0 and not nic['nonLoopbackUnicastCount']
 assert all(x['ifIndex']==idx for x in i['routes']) and {x['family'] for x in i['routes']}=={'IPv4','IPv6'}
 trio=['fec0:0:0:ffff::'+str(j) for j in (1,2,3)];expected=d['dotnetAddresses']
 assert expected==d['systemAddresses'] and (expected==[] and d['classification']=='none' or expected==trio and d['classification']=='site-local-trio-no-route' and i['dnsTrioException'] is True)
 for name in ['dotnetRecords','systemRecords']:
  assert d[name] and all(row['interfaceIndex']==idx for row in d[name])
  assert sorted(addr.split('%')[0].lower() for row in d[name] for addr in row['addresses'])==expected
 p=i['proxy'];assert p['winhttpDirect'] and p['winhttpExitCode']==0 and not any(p[k] for k in ('userProxyEnabled','userAutoConfigUrl','envProxyCount'))

def returned(n):
 assert n in ('ready.json','report.json','finish.json','SHA256SUMS.txt') or re.fullmatch('^[a-z0-9][a-z0-9_-]{0,47}\\.png$',n)
 p=assertpath(out/n);assert p.is_file() and p.stat().st_size<12000000
 data=read(p)
 if n.endswith('.json'):assert json.loads(data)['runId']==rid
 if n.endswith('.png'):assert data.startswith(b'\x89PNG\r\n\x1a\n')
 return data

def collect():
 validate(False);names=[f.name for f in out.iterdir()];assert len(names)<64
 files={n:returned(n) for n in names};dig={n:sha(d) for n,d in files.items()}
 target=B/'evidence';target.mkdir()
 for n,d in files.items():
  with (target/n).open('xb') as f:f.write(d)
  assert sha(read(target/n))==dig[n]
 fin=json.loads(files['finish.json']);assert dig['SHA256SUMS.txt']==fin['ledger']
 entries=fin['files'];assert {e['name'] for e in entries}==set(names)-{'finish.json','SHA256SUMS.txt'}
 assert files['SHA256SUMS.txt'].decode().splitlines()==[e['sha']+' *'+e['name'] for e in entries]
 for e in entries:assert e['sha']==dig[e['name']] and e['bytes']==len(files[e['name']])
 if 'instance' in fin:assert fin['instance']==identity(load(B/'start.json')['response'])
 if 'report.json' in files:assert json.loads(files['report.json'])['instance']==fin['instance']
 dump(B/'collected.json',dict(time=now(),runId=rid,sha256=dig,stage=fin['stage']));print('collected',fin['stage'],names)

def waitfile(names,seconds):
 end=time.monotonic()+seconds
 while not any((out/n).exists() for n in names):
  if time.monotonic()>=end:raise TimeoutError(names)
  time.sleep(.5)

def execute(mode):
 if mode=='build':
  build();print(validate(True));assert listing('preflight')==[]
 elif mode=='start':
  off=load(B/'offline.json');assert off['pass'] is True and off['prepared']==sha(read(B/'prepared.json')) and off['runId']==rid
  validate(True);assert not (B/'start.json').exists() and listing('before')==[]
  assert time.time()<cut;dump(B/'attempt.json',dict(runId=rid,time=now()))
  call('start','start','--config',read(B/'config.wsb').decode());rows=listing('running');print(owned(rows))
 elif mode=='connect':
  instance=owned(listing('connecting'));assert not (B/'connect.json').exists();cmd=[str(wsb),'connect','--id',instance,'--raw'];start=now()
  q=sp.run(cmd,stdout=sp.DEVNULL,stderr=sp.DEVNULL,stdin=sp.DEVNULL,timeout=120)
  dump(B/'connect.json',dict(runId=rid,start=start,end=now(),command=cmd[1:],exit=q.returncode));print('connect',q.returncode);assert q.returncode==0
 elif mode=='ready':
  waitfile(['ready.json','finish.json'],420)
  for n in ['ready.json','finish.json']:
   if (out/n).exists():print(returned(n).decode()[:7000])
 elif mode=='permit':
  validate(False);assert not list(ctl.iterdir()) and set(out.iterdir())=={out/'ready.json'}
  data=returned('ready.json');readyok(json.loads(data));instance=owned(listing('grant-list'))
  assert time.time()-datetime.datetime.fromisoformat(load(B/'start.json')['start']).timestamp()<720
  permit=dict(runId=rid,challenge=challenge,instance=instance,ready=sha(data),seal=sha(read(B/'seal.json')))
  dump(B/'permit.json',permit);dump(ctl/'pending',permit);(ctl/'pending').rename(ctl/'permit.json');print('released',instance)
 elif mode=='collect':
  waitfile(['finish.json'],1020 if (B/'permit.json').exists() else 30);collect()
 elif mode=='stop':
  assert not (B/'stop.json').exists();rows=listing('stop-list');instance=owned(rows)
  dump(B/'stop-attempt.json',dict(time=now(),instance=instance,runId=rid));call('stop','stop','--id',instance)
 elif mode=='verify':
  assert listing('after')==[];print('instance absent',now())
 elif mode=='clean':
  assert load(B/'after.json')['response']['WindowsSandboxEnvironments']==[]
  validate(False);assert load(B/'collected.json')['runId']==rid
  for p in out.iterdir():assert sha(returned(p.name))==sha(read(B/'evidence'/p.name))
  for p in ctl.iterdir():assert p.name=='permit.json' and read(p)==read(B/'permit.json')
  assert scratch.resolve()==P('WORKSPACE/H50b-5a44b2e9f8284cdc90b578daf659cd85')
  for d in [ctl,inp,out,scratch]:
   for p in d.iterdir():assert assertpath(p).is_file();p.unlink()
   d.rmdir()
  assert not scratch.exists();dump(B/'clean.json',dict(time=now(),runId=rid,scratchRemoved=True))
 else:raise ValueError('invalid-mode')
execute(sys.argv[1])
