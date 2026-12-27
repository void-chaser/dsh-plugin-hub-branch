from pathlib import Path as P
import json,datetime,runpy,sys,re,csv
b=P(__file__).resolve().parent;c=runpy.run_path(str(b/'check.py'));assert b==c['b']
read=lambda n:json.loads(c['regular'](b/n).read_bytes())
def save(n,v):
 with (b/n).open('x',encoding='utf8') as f:json.dump(v,f,ensure_ascii=False,indent=1)
def stamp(t):return datetime.datetime.fromtimestamp(t/1000,datetime.timezone(datetime.timedelta(hours=8))).isoformat(timespec='milliseconds')[11:23] if t else None
if sys.argv[1]=='seal':
 files=sorted(x.relative_to(b).as_posix() for x in b.rglob('*') if x.is_file() and x!=b/'SHA256SUMS.txt')
 name=b/'SHA256SUMS.txt';assert 'matrix.tsv' in files and 'result.txt' in files and 'clean.json' in files
 if not name.exists():
  with name.open('x',encoding='utf8',newline='\n') as f:
   for n in files:f.write(c['digest'](b/n)+' *'+n+'\n')
 rows=name.read_text(encoding='utf8').splitlines();assert [s.split(' *')[1] for s in rows]==files
 assert c['ledger'](rows,b,len(files));print('sealed',len(files),c['digest'](name));sys.exit(0)
r=read('evidence/report.json');ready=read('evidence/ready.json');fin=read('evidence/finish.json');review=read('review.json');src=read('source.json');off=read('offline.json')
assert r['runId']==ready['runId']==fin['runId']==off['runId']==read('batch.json')['runId'] and r['instance']==read('start.json')['response']['Id']==fin['instance']
phases=[ready['iso'],fin['pre'],*[x['proof'] for x in r['isolation']],fin['post']]
assert [x['phase'] for x in phases]==['ready','pre','pre','send','pre-restart','post']
for i in phases:
 assert i['ok'] and not i['errors'] and not i['reasons'] and i['id']==r['runId'] and i['dualStack'] and i['ipv4']['ok'] and i['ipv6']['ok']
 assert len(i['net'])==1 and i['net'][0]['type']=='Loopback' and not i['net'][0]['gatewayCount'] and not i['net'][0]['nonLoopbackUnicastCount'] and i['net'][0]['state']=='Up'
 ix=i['net'][0]['v6Index'];assert ix==i['net'][0]['v4Index'] and ix>0
 assert not any(i[k] for k in ['activeNonLoopbackIps','nonLoopbackLinks','adapterUpCount','forwardingCount','foreignDns']) and not i['tunnels']['tunnelInterfaceCount']
 assert i['routes'] and all(x['isLocalNextHop'] and x['isLoopbackIf'] and x['ifIndex']==ix and x['prefix'] in ['127.0.0.0/8','127.0.0.1/32','127.255.255.255/32','224.0.0.0/4','255.255.255.255/32','ff00::/8','::1/128'] for x in i['routes'])
 d=i['dns'];assert d['sourcesMatch'] and d['hasRouteToSiteLocalTrio'] is False and not d['registryRecords'] and i['dnsAllowed']
 assert d['dotnetAddresses']==d['systemAddresses'] and (not d['dotnetAddresses'] or i['dnsTrioException'] and d['dotnetAddresses']==['fec0:0:0:ffff::'+str(x) for x in (1,2,3)])
 assert all(row['interfaceIndex']==ix for key in ['dotnetRecords','systemRecords'] for row in d[key]);p=i['proxy'];assert p['winhttpDirect'] and not any(p[k] for k in ['userAutoConfigUrl','userProxyEnabled','winhttpExitCode','envProxyCount'])
assert len(r['sessions'])==2 and not r['webhook']['listening'] and not r.get('copyError')
for j,s in enumerate(r['sessions'],1):
 pkg=s['package'];load=s['runtimeLoad'];combo=s['page']['combo'];o=s['stop']['observerCompletion']
 assert pkg['tgzBytes']==414312 and pkg['tgzSha256']==src['package'] and pkg['tgzSri512']==src['sri'] and pkg['lockHasFile'] and pkg['lockHasSri'] and pkg['memberCount']==172 and not pkg['mismatches']
 assert load['hostPid']==s['host']['pid']==o['pid'] and load['hostVersion']=='0.3.0-rc.5' and any(f['relativePath']=='lib/index.js' and f['sha256']==src['members']['lib/index.js'] for f in load['notifierLoads'])
 assert s['host']['audit']==f'runtime-load-{j}.json' and combo['clientSha256']==src['members']['lib/client.js'] and combo['exactPreparedModule']
 assert o['launchSequence']==j and s['stop']['nonceMatch'] and not o['forcedExit'] and o['outcome']=='resolved' and o['shutdownCode']==s['stop']['hostExitCode']==s['browserStop']['exitCode']==0 and s['browserStop']['method']=='Browser.close' and s['browserStop']['exited']
 assert s['browser']['muteAudio'] and not s['page']['blocked'] and not s['page']['errors']
 print('loaded and disposed',j,load['hostPid'],s['browser']['pid'],pkg['indexSha256'],combo['clientSha256'])
ids='inst-01 cfg-01 hist-01 hist-02 hist-03 hist-04 b3-01 b3-02 b3-03a b3-03b rst-01'.split();assert list(r['matrix'])==ids
summary=[];checks=0;ok=0;rx=[];sends=0;notify=0
for id,m in r['matrix'].items():
 page=r['sessions'][int(id=='rst-01')]['page'];items=[*m.get('checks',{}).values()];print(id,m['status'],m.get('error'))
 for t in m['runs']:
  items.extend(t.get('checks',{}).values());name=t['id']
  if 'after' not in t:continue
  base=t['before']['history'];allrows=t['after']['history'];new=allrows[len(base):];posts=[x for x in page['requests'] if x['phase']==name+'-auto' and not x['side'] and x['name']=='test'];events=t.get('events',[]);rx.extend(events)
  if 'clicks' not in t:continue
  sends+=len(t['clicks']);notify+=len(t['notify']);clicks=[x['at'] for x in t['clicks']];accept=[x['response']['at'] for x in posts]
  conf=t['before']['config'];w=conf.get('wh',{});side=[x for x in page['requests'] if x['phase']==name+'-auto' and x['side']];active=[x for x in page['requests'] if x['phase']==name+'-auto' and not x['side']];hist=[x for x in active if x['name']=='history'];recovered=next((x for x in hist if x.get('http')==200),{})
  q=dict(id=name,clicks=list(map(stamp,clicks)),gapMs=clicks[-1]-clicks[0],accept=list(map(stamp,accept)),rx=[[stamp(x['at']),stamp(x.get('finished',{}).get('at') if x.get('finished') else None),x['sentStatus'],x['start']['mono']-x['mono'],stamp(x['close']['at'])] for x in events],history=[len(base),len(allrows)],disk=[t[k]['disk'].get('sha256') for k in ('before','after')],delivery=[x['channels'] for x in new],api=[stamp(x.get('api',{}).get('at')) for x in t.get('first',[])],dom=[stamp(x.get('dom')) for x in t.get('first',[])],route=conf.get('route'),timeout=w.get('timeoutSec'),sample=t['sampleTime']['mono']-t['accepted']['mono'],quiet=t['autoTime']['mono']-t['sampleTime']['mono'],manual=t['manual']['history']==t['auto']['history'],switchReads=t['switchReads'],muted=len(t['notify']),sse=len(t['sse']),side=len(side),pageReads=len(hist),fail=sum(bool(x.get('failed')) for x in hist),recovery=len(recovered.get('records',[])),hold=[x['holdMs'] for x in t['interceptions'] if 'holdMs' in x],lastStatus=t['after']['status'].get('webhook:webhook-1'),card=next((x for x in t['channel']['cards'] if x['type']=='webhook'),None))
  summary.append(q)
  if t.get('pass'):
   assert allrows==t['after']['disk']['records']==r['journal']['records'][:len(allrows)] and base==allrows[:len(base)] and len(new)==len(posts)==len(clicks)
   assert q['manual'] and not q['switchReads'] and q['quiet']>=5000 and not [x for x in active if x['mono']>=t['sampleTime']['mono'] and x['name'] in ('history','status','test')]
   assert not [x for x in page['actions'] if clicks[0]<x['at']<clicks[-1] and x['key']!='send'] and not [x for x in active if x['method']=='PUT']
   if t['fault']:assert q['fail']==t['fault'] and recovered['records']==allrows and t['disabled'] and q['hold'][0]<3000
   if t['gap']:assert accept[1]<events[0]['finished']['at']<events[1]['finished']['at'] and [x['sentStatus'] for x in events]==[200,500]
   if name=='hist-03':assert q['route']=='/fail/500' and q['timeout']==10 and events[0]['sentStatus']==500
  if name in ['b3-01','b3-01-seed','b3-02','hist-03','hist-04']:print(json.dumps(q,ensure_ascii=False))
 checks+=len(items);ok+=items.count(True)
 if m['status']=='PASS':assert items and all(x is True for x in items) and len(m['runs'])==(0 if id=='inst-01' else 2 if id.startswith('b3') or id=='cfg-01' else 1)
posts=sum(len([x for x in s['page']['requests'] if x['method']=='POST']) for s in r['sessions']);totals=dict(checks=checks,passed=ok,clicks=sends,posts=posts,received=len(r['webhook']['events']),notify=notify,history=len(r['journal']['records']),runs=len(summary),images=sum(len(s['page']['screens']) for s in r['sessions']))
print(totals)
if fin['driverExit']==0:assert sends==posts==17 and len(rx)==14 and rx==r['webhook']['events'] and notify==16 and checks==ok and all(m['status']=='PASS' for m in r['matrix'].values())
save('timeline.json',dict(runId=r['runId'],instance=r['instance'],totals=totals,runs=summary))
