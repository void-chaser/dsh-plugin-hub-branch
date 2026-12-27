from pathlib import Path, PurePosixPath
import sys, base64, tarfile,re
sys.path.insert(0,str(Path(__file__).resolve().parent))
from run import *
def read(f):return json.loads((E/f).read_bytes())
def git(*args,env=None,cwd=W):return sp.check_output(['git','--no-optional-locks',*args],env=env,cwd=cwd)
def save(f,v):
    with (E/f).open('x',encoding='utf8',newline='\n') as output:json.dump(v,output,indent=2,ensure_ascii=False)
old=B.parents[2]/'round-14/windows/r14n-20261221-2303'
ledger=(old/'SHA256SUMS.txt').read_text().splitlines();assert len(ledger)==87
for line in ledger:
    digest,path=line.split(' *',1);assert (old/path).resolve().is_relative_to(old) and sha(old/path)==digest
red=read('red-before-fix.json');green=read('green-after-fix.json');tree=green['winio']['tree'];assert red['winio']['tree']==A and green['ok'] and not red['ok']
assert red['R14']==green['R14'] and red['main']==green['main'] and green['sources']=={f:sha(P/f) for f in files}
assert git('diff','--name-only',A,tree).decode().splitlines()==sorted('packages/dsh-notifier/'+f for f in files)
assert git('diff','--check',A,tree)==b''
patch=B/'patches/abb3-to-r15winio.patch';patch.parent.mkdir(exist_ok=True)
patch.write_bytes(git('diff','--binary','--full-index','--no-renames',A,tree))
with tempfile.TemporaryDirectory() as d:
    env=dict(os.environ,GIT_INDEX_FILE=d+'/index')
    git('read-tree',A,env=env);git('apply','--check','--cached',str(patch),env=env);git('apply','--cached',str(patch),env=env)
    replay=git('write-tree',env=env).decode().strip();assert replay==tree
    git('apply','--reverse','--cached',str(patch),env=env);reverse=git('write-tree',env=env).decode().strip();assert reverse==A
    git('read-tree','HEAD',env=env);git('add','-A','--','.',env=env);assert git('write-tree',env=env).decode().strip()==tree
assert git('diff','--cached','--name-only')==b''
name='artifacts/wingsky-1-dsh-notifier-0.2.13.tgz';tgz=B/name
assert sha(old/name)==red['oldPackage']
def members(p):
    out={}
    with tarfile.open(p,'r:gz') as tf:
        for m in tf:
            k=m.name;assert m.isfile() and k.startswith('package/') and '..' not in PurePosixPath(k).parts and k not in out and '\\' not in k
            out[k]=tf.extractfile(m).read()
    return out
before=members(old/name);after=members(tgz);assert before.keys()==after.keys() and len(after)==172
changed=sorted(k for k in after if before[k]!=after[k]);server='package/lib/index.js';client='package/lib/client.js'
def h(b):return hashlib.sha256(b).hexdigest()
assert h(before[client])=='c7f0e845b4ddc13e62775554625a5017aac6d78e6710f429e0e4c279348c7e0f' and before[client]==after[client]
for k in [client,server]:assert after[k]==(P/k[8:]).read_bytes()
assert server in changed and b'EBUSY' in after[server] and b'EPERM' in after[server]
(E/'members.tsv').write_text('name\tbytes\tsha256\tR14-sha256\tidentical\n'+''.join(f'{k}\t{len(v)}\t{h(v)}\t{h(before[k])}\t{v==before[k]}\n' for k,v in sorted(after.items())),encoding='utf8',newline='\n')
info=dict(ABB3=A,R15WINIO_TREE=tree,replay=replay,reverse=reverse,staged=0,patchSHA256=sha(patch),patchBytes=patch.stat().st_size,originalLedgerVerified=len(ledger),tgzBytes=tgz.stat().st_size,tgzSHA256=sha(tgz),sri='sha512-'+base64.b64encode(hashlib.sha512(tgz.read_bytes()).digest()).decode(),members=len(after),changed=changed,server=h(after[server]),client=h(after[client]),clientIdentical=True)
print(json.dumps(info,indent=2));save('identity.json',info)
