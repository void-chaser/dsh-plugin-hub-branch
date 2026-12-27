from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parent))
from draft import *
api='repos/'+repo
args=['-R',repo]
checkfields='name,bucket,workflow,state,link,startedAt,completedAt'
runfields='databaseId,headSha,workflowName,event,status,conclusion,createdAt,url,headBranch,attempt,startedAt,updatedAt,workflowDatabaseId,jobs'
start=dt.datetime.fromisoformat(js('opened.json')['createdAt'].replace('Z','+00:00'))
def age():return (dt.datetime.now(dt.timezone.utc)-start).total_seconds()
def read(args_,name,allowed=(0,),timeout=40,**kwargs):
    for n in range(3):
        f=name if n==0 else name+'.try'+str(n)
        try:
            out=gh(*args_,name=f,ok=allowed,timeout=timeout,**kwargs)
            if not out and (b/(f+'.err')).is_file():
                detail=(b/(f+'.err')).read_text(encoding='utf8')
                if 'no checks reported' not in detail and 'no required checks' not in detail:raise RuntimeError(detail)
            if n and not (b/(f+'.err')).exists():
                original=b/name
                if original.exists():write(name+'.transport-error',original.read_text(encoding='utf8'))
                original.write_text(out,encoding='utf8',newline='\n')
            return out
        except (RuntimeError,sp.TimeoutExpired) as e:
            if n==2 or not re.search('connectex|timed out|timeout|connection reset|EOF|HTTP 50[234]|TLS handshake',str(e),re.I):raise
            print('transport retry',f,flush=True)

def runs(tag):
    data=json.loads(read(['api',api+'/actions/workflows/ci.yml/runs?event=pull_request&head_sha='+sha,'--jq','{total_count,runs:[.workflow_runs[]|{id,name,head_sha,head_branch,event,status,conclusion,html_url,run_attempt,workflow_id,path,created_at,pr:[.pull_requests[].number]}]}'],tag+'.json'))
    print(now(),int(age()),data,flush=True)
    if data['total_count']==0:return None
    assert data['total_count']==len(data['runs'])==1
    d=data['runs'][0];assert d['name']=='CI' and d['workflow_id']==js('workflow.json')['id'] and d['event']=='pull_request' and d['head_sha']==sha and d['head_branch']==branch and d['pr']==[25] and d['run_attempt']==1
    assert type(d['id'])==int and d['id']>0 and d['html_url']==f"https://github.com/{repo}/actions/runs/{d['id']}"
    write('bound.json',d);return d

def checks(name,required=False):
    return read(['pr','checks','25',*args, *(['--required'] if required else []),'--json',checkfields],name,allowed=(0,1,8),limit=550)

def inspectstate():
    read(['api',api+'/pulls/25','--jq','{number,state,draft,mergeable,mergeable_state,merge_commit_sha,head:.head.sha,base:.base.sha,head_repo:.head.repo.full_name,base_repo:.base.repo.full_name,created_at}'],'pull-live.json',limit=600)
    checks('checks-initial.json');runs('pr-runs')

def discover():
    for i in range(1,23):
        if age()>=1480:break
        if runs(f'discovery-{i:02d}'):return
        if age()>=1420:break
        time.sleep(min(65,max(0,1450-age())))
    print('no run registered at cutoff',now(),flush=True)

def rid():
    s=js('bound.json');assert s['head_sha']==sha and type(s['id'])==int and s['id']>0
    return str(s['id'])

def view(name):
    d=json.loads(read(['run','view',rid(),*args,'--json',runfields],name))
    assert d['headSha']==sha and d['headBranch']==branch and d['workflowName']=='CI' and d['event']=='pull_request' and d['attempt']==1
    print(now(),int(age()),d['status'],d['conclusion'],[(j['name'],j['conclusion'] or j['status']) for j in d['jobs'] if j['conclusion']!='skipped'],flush=True)
    return d

def follow():
    for i in range(1,32):
        left=1490-age()
        if left<12:break
        d=view(f'state-{i:02d}.json')
        if d['status']=='completed' or any(j['conclusion'] in ('failure','cancelled','timed_out') for j in d['jobs']):return
        time.sleep(min(48,max(0,left-15)))
    print('watch cutoff',now(),flush=True)
if __name__=='__main__':stage({'inspect':inspectstate,'discover':discover,'follow':follow}[sys.argv[1]])
