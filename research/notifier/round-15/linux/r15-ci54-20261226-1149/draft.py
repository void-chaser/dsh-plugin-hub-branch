from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parent))
from ci54 import *
title='fix(dsh-notifier): 修复测试通知后的历史刷新及 Windows 读写竞争'
fields='number,url,state,isDraft,title,body,baseRefName,baseRefOid,headRefName,headRefOid,headRepositoryOwner,headRepository,changedFiles,additions,deletions,mergedAt,autoMergeRequest,createdAt,updatedAt,labels'
body=b/'body.md'
def checked_body():
    s=body.read_text(encoding='utf8')
    assert s.startswith('Refs #20\n') and not re.search(r'(?i)fixes|closes|resolves|[\U0001F000-\U0001FFFF\u2600-\u27bf\ufe0f]',s+title)
    assert all('`'+f[len(pkg):]+'`' in s for f in (b/'initial-files.log').read_text().splitlines())
    return s

def push():
    assert js('head-check.json')==[] and js('before-match.json')['src']==154
    checked_body();identity('push')
    assert not (b/'push.log').exists() and not (b/'create.log').exists()
    git('push','-u','origin',branch,name='push.log',limit=900,timeout=110)
    checksha('pushed')

def checksha(label):
    assert gh('api','repos/'+repo+'/git/ref/heads/'+branch,'--jq','.object.sha',name=label+'-sha.log',limit=80).strip()==sha

def readpr(num,name):
    assert re.fullmatch(r'[1-9][0-9]{0,8}',num)
    d=json.loads(gh('pr','view',num,'-R',repo,'--json',fields,name=name))
    print({k:d[k] for k in ['url','state','isDraft','baseRefName','headRefOid','changedFiles','mergedAt','autoMergeRequest']})
    assert d['headRepositoryOwner']['login']=='void-chaser' and d['headRepository']['name']=='dsh-plugin-hub'
    assert d['url']==f'https://github.com/{repo}/pull/{num}' and d['headRefOid']==sha and d['headRefName']==branch and d['baseRefOid']==base and d['baseRefName']=='main'
    assert d['state']=='OPEN' and d['isDraft'] and d['changedFiles']==17 and not d['autoMergeRequest'] and not d['mergedAt']
    assert d['title']==title and d['body'].replace('\r\n','\n').strip()==checked_body().strip()
    return d

def create():
    assert (b/'pushed-sha.log').read_text().strip()==sha
    checked_body()
    assert json.loads(gh('pr','list','-R',repo,'--head',branch,'--state','all','--json','number,url',name='pre-create.json'))==[]
    url=gh('pr','create','-R',repo,'--base','main','--head',branch,'--draft','--title',title,'--body-file',str(body),name='create.log',limit=300).strip()
    m=re.fullmatch(r'https://github\.com/void-chaser/dsh-plugin-hub/pull/([1-9][0-9]{0,8})',url);assert m
    readpr(m[1],'opened.json')
if __name__=='__main__':stage({'push':push,'create':create}[sys.argv[1]])
