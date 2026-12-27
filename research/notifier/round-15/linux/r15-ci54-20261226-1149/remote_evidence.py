from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parent))
from watch import *

def verifyremote():
    tree=git('ls-tree','-r','HEAD','--','packages/dsh-notifier/',raw=True).decode().splitlines()
    blobs={x.split('\t')[1]:x.split('\t')[0].split()[2] for x in tree}
    changes=js('github-files.json')
    assert len(changes)==17 and all(blobs[x['filename']]==x['sha'] for x in changes)
    out={x['filename']:x['sha'] for x in changes}
    print('Changed blobs:',len(out),'remote and local agree')
    write('changed-blobs.json',out)
    evs=json.loads(read(['api',api+'/events?per_page=40','--jq','[.[] | select(.type=="PullRequestEvent" and (.payload.pull_request.number==25 or .payload.number==25)) | {type,created_at,action:.payload.action,number:.payload.number,pr:.payload.pull_request.number}]'],'open-event.json',limit=850))
    read(['api',api+'/actions/runs?per_page=5','--jq','{latest:[.workflow_runs[]|{id,name,created_at,event,status,head_sha,conclusion}]}'],'recent-actions.json',limit=1350)
    read(['api',api+'/commits/'+sha+'/status','--jq','{sha,state,total_count,statuses:[.statuses[]|{context,state,updated_at}]}'],'legacy-status.json',limit=400)
    read(['api',api+'/rules/branches/main','--jq','[.[]|select(.type=="required_status_checks" or .type=="workflows")|{type,parameters}]'],'required-rules.json',limit=300)
    read(['issue','view','20',*args,'--json','number,state,closed,url'],'issue20.json',limit=240)
    print(now(),int(age()))
if __name__=='__main__':stage(verifyremote)
