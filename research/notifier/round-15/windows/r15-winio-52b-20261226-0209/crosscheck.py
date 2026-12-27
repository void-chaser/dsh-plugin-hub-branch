import json,runpy,datetime as dt,csv
from pathlib import Path as P
c=runpy.run_path('check.py');b=c['b'];assert P.cwd()==b
def load(n):return json.loads(c['regular'](b/(n+'.json')).read_bytes())
r=load('evidence/report');fin=load('evidence/finish');off=load('offline');src=load('source');s,=r['sessions'];p=s['page'];dom=p['dom'];mx=r['matrix'];marks=r['marks'];a,q,z=[marks[k] for k in 'ABC'];fixture=r['logs']['fixture'];mock=r['logs']['mock'];disk=r['journal']['records']
def one(seq):
 x,=seq;return x
def event(kind,x):return one(e for e in fixture if e['kind']==kind and e['sessionId']==x['sessionId'] and e['callId']==x['callId'])
def act(key):return one(e for e in p['actions'] if e['key']==key)['at']
def stamp(t):return dt.datetime.fromtimestamp(t/1000,dt.timezone(dt.timedelta(hours=8))).isoformat(timespec='milliseconds')
assert r['instance']==fin['instance']==load('start')['response']['Id']==load('stop-attempt')['instance'] and fin['runId']==off['runId']==r['runId']
assert off['pass'] and len(off['tests'])==45 and r['ok'] and fin['ok'] and fin['checked']==1902 and fin['driverExit']==0 and p['ok'] and p['blocked']==0 and not p['errors']
assert [(x['name'],x['exitCode']) for x in r['commands']]==[('official-init',0),('official-install',0)]
assert src==load('../r15-winio-52a-20261226-0136/source') and src['tree']=='8e2274459d1e37ee5a39d16e766f850a5156239b'
pkg=s['package'];assert pkg['ok'] and pkg['memberCount']==172 and not pkg['mismatches'] and pkg['lockHasFile'] and pkg['lockHasSri'] and pkg['tgzBytes']==414312 and pkg['tgzSha256']==c['package'] and pkg['tgzSri512']==c['sri']
assert s['runtimeLoad']['hostVersion']=='0.3.0-rc.5' and one(s['runtimeLoad']['notifierLoads'])['sha256']==pkg['indexSha256']==c['index'] and p['combo']['exactPreparedModule'] and p['combo']['clientSha256']==pkg['clientSha256']==c['client']
iso=[load('evidence/ready')['iso'],fin['pre'],*[x['proof'] for x in r['isolation']],fin['post']]
assert [x['phase'] for x in iso]==['ready','pre','pre','send','post']
for x in iso:
 assert x['ok'] and x['id']==r['runId'] and not x['reasons'] and not x['errors'] and x['dualStack'] and x['ipv4']['ok'] and x['ipv6']['ok'] and one(x['net'])['type']=='Loopback' and all(v['isLoopbackIf'] and v['isLocalNextHop'] for v in x['routes'])
 assert x['proxy']['winhttpDirect'] and x['dnsTrioException'] and not x['dns']['hasRouteToSiteLocalTrio'] and not x['forwardingCount']
patch=r['patch'];assert len(set(patch['disabled']))==16 and patch['trustedHosts']==[] and patch['followBrowserNetwork'] is False and patch['provider']=='r15mock' and patch['mockPort']==r['mock']['port']
assert len(p['configs'])>=1 and all(v['enabled'] is False and v['browser']['sound'] is False and v['connected'] and v['intact'] and not v['permissions'] for v in p['configs'])
for rpc in [p['rpcAtGate'],p['rpc']]:
 sock=one(rpc['sockets']);assert sock['http']==101 and min(sock['rx'],sock['tx'])>0 and 'end' not in sock
assert all(x.get('http')==200 for x in rpc['calls'])
w=p['welcome'];assert w['click']['trusted'] and w['click']['label']=='继续' and act('welcome-continue')<=w['click']['at']
assert all(w[k]['dialogs']==1 and w[k]['title']=='预览版说明' and w[k]['buttons']==1 and w[k]['hit'] for k in ('before','hover'))
assert all(w[k]['clear'] and not w[k]['dialogs'] and w[k]['inert'] is False for k in ('after','stable','final'))
assert len({x['sessionId'] for x in marks.values()})==3 and len({x['callId'] for x in marks.values()})==3
assert list(mx)==['MULTI-0'+str(i) for i in range(1,6)] and all(t['status']=='PASS' for t in mx.values())
m1,m2,m3,m4,m5=mx.values();assert m1['at']<=m2['at']<=m3['at']<=m4['at']<=m5['at']
assert len(p['screens'])==9 and all(c['digest'](b/'evidence'/x['name'])==x['sha256'] for x in p['screens'])
hist=[v for v in p['requests'] if v['name']=='history'];assert len(hist)==len(p['bindings'])==len(p['reads'])==3
for x,k,bind,req,rd in zip([a,q,z],['ask','question','ask'],p['bindings'],hist,p['reads']):
 assert rd['delay']>=260 and req['method']=='GET' and req['http']==200 and req['side'] and bind['selected']==[x['sessionId']]==dom[bind['name']]['selected']
 ev=event('question-request' if x==q else 'approval-request',x);assert bind['event']==ev and bind['notice'] in p['sse']
 row=bind['row'];assert row in req['records'] and disk.count(row)==1 and row['kind']==k and x['title'] in row['message'] and x.get('reason',x.get('question')) in row['message'] and row['channels']==[dict(channelId='browser',status='ok')]
 assert all(row[field]==bind['notice'][field] for field in ('kind','title','message','ts'))
 assert bind['notice']['at']<=rd['start']['at'] and ev['ts']<=rd['start']['at']
 assert one(e for e in mock if e['kind']=='toolcall-emit' and e['toolCallId']==x['callId'])['name']==('ask_user_question' if x==q else 'r15_noop_guarded')
news=[x['at'] for x in p['actions'] if x['key']=='new'];assert len(news)==3 and hist[0]['done']['at']<news[1] and m4['at']<news[2]
assert event('question-request',q)['matches']==1 and event('question-call',q)['id']==q['id']
ans=[dict(id=q['id'],selected=[q['answer']])];out=event('question-outcome',q);v=one(x for x in mock if x['kind']=='answer-verification');marker='R15_VERIFIED:'+q['done']
assert m2['preseeded'] is False and marker not in dom['multi-01-b-question']['text'] and act('option')<act('submit')<=out['ts']<=v['ts']<=m2['at']
assert out['answers']==ans and json.loads(v['rawToolContent'])=={'answers':ans} and v['actualCallId']==v['callIdTag']==q['callId'] and v['emitted']==marker and marker in dom['multi-02-b-continued']['text']
ag=[x for x in p['gates'] if x['callId']==a['callId']];assert all(x['pending'] and x['exec']==0 for x in p['gates']) and ag[0]['at']<news[1] and any(x['phase']=='MULTI-03' and x['at']>=m2['at'] for x in ag)
assert m3['pending'] and not m3['leak'] and m3['count']==0
assert q['answer'] not in str([x for x in fixture+mock if a['sessionId'] in str(x) or a['callId'] in str(x)])
for n in ('multi-01-a-pending','multi-04-a-returned','multi-04-a-rejected'):assert q['answer'] not in dom[n]['text']
assert dom['multi-01-a-pending']['approval']==dom['multi-04-a-returned']['approval'] and a['reason'] in one(dom['multi-04-a-returned']['approval'])
reject=event('approval-outcome',a);allow=event('approval-outcome',z);ex=one(x for x in fixture if x['kind']=='exec')
assert m3['at']<=act('back')<act('reject')<=reject['ts']<=m4['at'] and reject['outcome']=='rejected' and m4['count']==0
assert m5['before']==0 and m5['after']==1 and any(x['callId']==z['callId'] and x['at']<=act('allow') for x in p['gates'])
assert act('allow')<=allow['ts']<=ex['ts']<=m5['at'] and allow['outcome']=='allowed-once' and ex==event('exec',z) and ex['label']==z['label']
for x,n in [(a,'multi-04-a-rejected'),(q,'multi-02-b-continued'),(z,'multi-05-allow-once')]:
 d=dom[n];assert d['selected']==[x['sessionId']] and not d['stop'] and d['send']==1 and not d['questions'] and not d['approval']
assert s['browserStop']['method']=='Browser.close' and s['browserStop']['exitCode']==s['stop']['hostExitCode']==r['mock']['exit']==0 and mock[-1]['kind']=='closed'
assert s['stop']['nonceMatch'] and s['stop']['observerCompletion']['outcome']=='resolved' and not s['stop']['observerCompletion']['forcedExit']
assert load('stop')['exit']==0 and load('stop')['command']==['wsb.exe','stop','--id',r['instance'],'--raw'] and load('after')['response']['WindowsSandboxEnvironments']==[]
assert not load('remote-after')['alive'] and not load('remote-after')['remote'] and load('clean')['scratchRemoved'] and not P('WORKSPACE/H52b-'+r['runId']).exists()
proof=dict(instance=r['instance'],runId=r['runId'],configs=len(p['configs']),rpcPosts=len(rpc['calls']),socket=sock,click=stamp(w['click']['at']),clear=stamp(w['after']['at']),reads=p['reads'],sse=[x['notice']['seq'] for x in p['bindings']],disk=len(disk),pendingChecksA=len(ag),marks=marks,events=[(x['kind'],stamp(x['ts']),x['callId']) for x in fixture],verification=stamp(v['ts']),matrix={k:x['status'] for k,x in mx.items()},exec={'A':0,'C':1})
print(proof)
with (b/'crosscheck.json').open('x',encoding='utf8') as f:json.dump(proof,f,ensure_ascii=False,indent=2)
