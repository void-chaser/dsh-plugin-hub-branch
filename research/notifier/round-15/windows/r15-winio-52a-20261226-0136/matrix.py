import json,csv,runpy
from pathlib import Path as P
b=P(__file__).resolve().parent;c=runpy.run_path(str(b/'check.py'));assert b==c['b']
read=lambda n:json.loads(c['regular'](b/n).read_bytes())
r=read('evidence/report.json');data=read('timeline.json');review=read('review.json');assert data['instance']==r['instance']==review['instance']
times={x['id']:x for x in data['runs']}
ids='INST-01 CFG-01 HIST-01 HIST-02 HIST-03 HIST-04 B3-01 B3-02 B3-03a B3-03b RST-01'.split()
with (b/'matrix.tsv').open('x',encoding='utf8',newline='') as f:
 w=csv.writer(f,delimiter='\t',lineterminator='\n');w.writerow(['case','verdict','assertions true/total','evidence/report.json','runs (北京时间; 同一行按执行顺序)','checks (false 标 !)','error','PNG paths'])
 for key in ids:
  id=key.lower();m=r['matrix'].get(id,{});checks=[];detail=[];pics=[]
  def add(name,o):checks.extend(('' if v is True else '!')+name+'.'+k for k,v in o.items())
  add(id,m.get('checks',{}));proof='matrix.'+id
  if id=='inst-01':
   proof+='; commands; sessions[0].package/runtimeLoad/page.combo/initialEffective';pics=['inst-01'];p=r['sessions'][0]['package'];detail.append(f"{p['memberCount']}/172 file={p['lockHasFile']} SRI={p['lockHasSri']} index={p['indexSha256']} client={p['clientSha256']}")
  if id=='cfg-01':
   proof+='; sessions[0].page.configs[0:2]';pics=['cfg-off-saved','cfg-on-saved'];detail.append('PUT '+','.join(str(x.get('put',{}).get('http')) for x in r['sessions'][0]['page']['configs'][:2]))
  if id=='rst-01':
   proof+='; preRestart; postRestart; sessions[0:2]';pics=['rst-before','rst-after'];a=review['restart'];detail.append(f"restart {a['before']}->{a['after']} history={a['history']} status={a['status']} config={a['config']}")
  for t in m.get('runs',[]):
   name=t['id'];add(name,t.get('checks',{}));q=times.get(name);pics.extend(name+'-'+suffix for suffix in ['auto','channel','manual'])
   if q is None:continue
   rx=', '.join(f'{x[0]}->'+(f'{x[1]} HTTP {x[2]}' if x[1] else f'closed {x[4]} no response') for x in q['rx'])
   codes=';'.join(','.join(x['channelId']+':'+x['status']+('/'+x['reason']['code'] if x.get('reason') else '') for x in line) for line in q['delivery'])
   detail.append(f"{name} {q['route'] or 'browser'} timeoutSec={q['timeout']} click={q['clicks']} gap={q['gapMs']}ms accepted={q['accept']} rx={rx or 'none'} disk={q['history']} {codes} api={q['api']} DOM={q['dom']} SSE={q['sse']} muted={q['muted']} sample={q['sample']}ms quiet={q['quiet']}ms switchReads={q['switchReads']} manual={q['manual']} interrupted={q['fail']} holdMs={q['hold']}")
  pics.append(id+'-fail');shots=['evidence/'+n+'.png' for n in pics if (b/'evidence'/(n+'.png')).is_file()];count=len(checks);valid=sum(not s.startswith('!') for s in checks)
  assert count==review['matrix'][id]['count'];w.writerow([key,m.get('status','BLOCKED'),f'{valid}/{count}',proof,' | '.join(detail),'; '.join(checks),str(m.get('error','')),'; '.join(shots)])
  print(key,m.get('status'),valid,count,len(shots))
