from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parent))
from watch import *
segs='api channels client config events pipeline sdk shared stores upgrade'.split()

def finalidentity():
    identity('final');snapshot('after');verify('after')
    assert js('before-match.json')==js('after-match.json')
    assert git('rev-parse','@{u}',name='tracking.log').strip()==sha
    assert read(['api',api+'/git/ref/heads/'+branch,'--jq','.object.sha'],'final-remote.log',limit=65).strip()==sha
    assert json.loads(read(['issue','view','20',*args,'--json','number,state,closed,url'],'issue-final.json',limit=190))['state']=='OPEN'
    pr=json.loads(read(['pr','view','25',*args,'--json',fields+',statusCheckRollup,closingIssuesReferences,mergeable,mergeStateStatus'],'pr.json'))
    assert pr['headRefName']==branch and pr['headRefOid']==sha and pr['baseRefName']=='main' and pr['baseRefOid']==base
    assert pr['headRepositoryOwner']['login']=='void-chaser' and pr['headRepository']['name']=='dsh-plugin-hub' and pr['number']==25
    assert not pr['closingIssuesReferences'] and pr['changedFiles']==17 and pr['isDraft'] and pr['state']=='OPEN' and not pr['autoMergeRequest'] and not pr['mergedAt']
    assert pr['title']==title and pr['body'].replace('\r\n','\n').strip()==checked_body().strip()
    print({k:pr[k] for k in ['url','headRefOid','isDraft','state','changedFiles','closingIssuesReferences','autoMergeRequest']})
    print('rollup',len(pr['statusCheckRollup']))

def last():
    checks('checks-cli.json');checks('required-cli.json',True)
    read(['api',api+'/commits/'+sha+'/check-suites','--jq','{total_count,suites:[.check_suites[]|{id,app:.app.slug,status,conclusion,head_sha}]}'],'final-suites.json',limit=550)
    read(['api',api+'/commits/'+sha+'/check-runs?per_page=100','--jq','{total_count,check_runs:[.check_runs[]|{id,name,status,conclusion,started_at,completed_at,html_url,head_sha}]}'],'checks.json',limit=550)
    read(['run','list',*args,'--workflow','ci.yml','--event','pull_request','--branch',branch,'--commit',sha,'--json',runfields.replace(',jobs','')],'runs-final.json',limit=500)
    if not (b/'bound.json').exists():runs('last-binding')
    if (b/'bound.json').exists():view('run.json')
    else:
        raw=json.loads(read(['api',api+'/actions/workflows/ci.yml/runs?event=pull_request&head_sha='+sha],'run.json',limit=350))
        assert raw=={'total_count':0,'workflow_runs':[]} and js('runs-final.json')==[]
        assert js('final-suites.json')['total_count']==js('checks.json')['total_count']==0 and js('pr.json')['statusCheckRollup']==[]
        print('no matching CI reported, age',int(age()))

def unreported():
    assert js('run.json')=={'total_count':0,'workflow_runs':[]} and not (b/'bound.json').exists()
    empty=dict(status='NOT_RUN',killed=None,timeout=None,survived=None,noCoverage=None,coveredPercent=None)
    write('mutation-summary.json',dict(repository=repo,pr=25,sha=sha,runId=None,verdict=None,reason='No pull_request run reported by GitHub',thresholdPercent=60,anchorPercent=92.27,allowedDropPP=1,changePP=None,segments={k:empty for k in segs},aggregate=empty,clientIncludesIndexTsx=False))
    source=old/'full-compare.json'
    assert digest(source.read_bytes())+' *full-compare.json' in (old/'SHA256SUMS.txt').read_text().splitlines()
    sample=json.loads(source.read_text(encoding='utf-8')); assert len(sample['actual'])==9 and sample['actual']==sample['expected']
    write('linux-unverified.json',dict(origin='Task 53 Windows prior failures, not Linux results',cases=[{'case':x.removeprefix('FAIL  |unit| '),'linuxConclusion':None} for x in sample['actual']],gates={k:None for k in ['global','hitPackages','hasMutations','red-line-approval','build-test','smoke','typecheck','verify-dir-imports','contract','pack:check','verify:npmlayout','lint','mutation-verdict','repo-gate']}))
    print('no jobs; 9 Linux outcomes and 10 segment results not reported')
if __name__=='__main__':stage({'identity':finalidentity,'last':last,'unreported':unreported}[sys.argv[1]])
