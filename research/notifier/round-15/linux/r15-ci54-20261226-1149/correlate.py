from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parent))
from watch import *

def correlate():
    pr=js('pull-live.json')
    assert pr['base']==base and pr['head']==sha and pr['head_repo']==pr['base_repo']==repo and pr['draft'] and pr['state']=='open'
    merge=pr['merge_commit_sha'];assert re.fullmatch('[0-9a-f]{40}',merge)
    f='.github/workflows/ci.yml'
    ids=git('rev-parse','HEAD:'+f,'origin/main:'+f,name='ci-blobs.log',limit=120).splitlines()
    assert len(ids)==2 and ids[0]==ids[1]
    obj=json.loads(read(['api',api+'/contents/'+f+'?ref='+base,'--jq','{sha,path,size,type}'],'main-workflow.json',limit=240))
    assert obj['path']==f and obj['sha']==ids[0] and obj['type']=='file'
    src=git('show','origin/main:'+f,raw=True)
    assert hashlib.sha1(f'blob {len(src)}\x00'.encode()+src).hexdigest()==ids[0]
    write('trigger.log','\n'.join(src.decode().splitlines()[:18])+'\n')
    rs=json.loads(read(['api',api+'/git/commits/'+merge,'--jq','{sha,parents:[.parents[].sha],tree:.tree.sha}'],'merge-link.json',limit=280))
    assert rs['parents']==[base,sha] and rs['tree']==git('rev-parse','HEAD^{tree}').strip()
    read(['api',api+'/commits/'+merge+'/check-suites','--jq','{total_count,suites:[.check_suites[]|{id,status,conclusion,app:.app.slug,head_sha}]}'],'merge-checks.json',limit=450)
    read(['run','list',*args,'--commit',merge,'--json','databaseId,headSha,workflowName,status,event,conclusion,createdAt,url'],'merge-runs.json',limit=450)
    read(['pr','view','25',*args,'--json','number,author,headRefOid,baseRefOid,closingIssuesReferences,isCrossRepository,isDraft,mergeable,mergeStateStatus,reviewDecision,labels,createdAt'],'closing-refs.json',limit=580)
    paths=json.loads(read(['api',api+'/pulls/25/files?per_page=100','--jq','[.[]|{filename,status,sha,additions,deletions}]'],'github-files.json'))
    assert sorted(x['filename'] for x in paths)==sorted((b/'initial-files.log').read_text().splitlines())
    assert all(x['status']=='modified' for x in paths)
    print('Remote and local file sets agree:',len(paths))
    read(['api',api+'/actions/workflows/ci.yml/runs?event=pull_request&per_page=1','--jq','{total_count,latest:[.workflow_runs[]|{id,name,head_sha,event,status,conclusion,created_at}]}'],'workflow-pr-history.json',limit=480)
    read(['api',api+'/branches/main','--jq','{name,sha:.commit.sha,protected,checks:.protection.required_status_checks}'],'main-required.json',limit=500)
    checks('required-initial.json',True)

if __name__=='__main__':stage(correlate)
