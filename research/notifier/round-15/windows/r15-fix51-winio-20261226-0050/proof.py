import sys, pathlib
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parent))
from run import *
head='952447f9eda5ad6f388d12484fc1238dfe413d06'
old=W.parent/'r14-notifier-b3';base=W.parents[1]/'main';r14=B.parents[2]/'round-14/windows/r14n-20261221-2303'
name='wingsky-1-dsh-notifier-0.2.13.tgz'
def git(*args,w=W,env=None):return sp.check_output(['git','--no-optional-locks',*args],cwd=w,env=env)
def proof(w):
    assert git('rev-parse','HEAD','origin/main',w=w).decode().split()==[head,head]
    assert not git('diff','--cached','--name-only',w=w)
    s=git('status','--porcelain','-uall',w=w).decode().splitlines(); info=dict(path=str(w),HEAD=head,staged=0,M=sum(i.startswith(' M ') for i in s),untracked=sum(i.startswith('?? ') for i in s),total=len(s))
    if w==base: assert not s
    else:
        with tempfile.TemporaryDirectory() as d:
            env=dict(os.environ,GIT_INDEX_FILE=d+'/index');git('read-tree','HEAD',w=w,env=env);git('add','-A','--','.',w=w,env=env);info['tree']=git('write-tree',w=w,env=env).decode().strip()
        delta=sorted(git('diff','--name-only',A,info['tree'],w=w).decode().splitlines())
        expected=sorted('packages/dsh-notifier/'+f for f in files) if w==W and phase=='green-after-fix' else []
        assert delta==expected and info['M']==83+len(expected) and info['untracked']==12 and len(s)==95+len(expected)
    return info
phase=sys.argv[1]; data=dict(main=proof(base),R14=proof(old),winio=proof(W),stress=sha(B/'stress.mjs'),sources={f:sha(P/f) for f in files},oldPackage=sha(r14/'artifacts'/name),oldLedger=sha(r14/'SHA256SUMS.txt'))
assert data['R14']['tree']==A and data['oldPackage']=='d4a0357c120c01e4447478aafc4dc4ab0ae731baf4b5500db3c7b30e27460e87' and data['oldLedger']=='685ecaed6aa565fc1624da1eab204d6cdfc9e44d311a786fca79638087587b0d'
if phase=='red-before-fix':assert data['winio']['tree']==A
else:assert data['stress']==json.loads((E/'red-before-fix.json').read_text())['stress']
raw=E/(sys.argv[-1]+'.log');data['command']=json.loads((E/(sys.argv[-1]+'.command.json')).read_text());assert sha(raw)==data['command']['logSha256'];data.update(json.loads(raw.read_bytes()));assert data['ok']==(data['command']['exit']==0)
with (E/(phase+'.json')).open('x') as f:json.dump(data,f,indent=2)
print(data['winio'],data['atomic']['errors'],data['history']['errors'],data['ok'])
