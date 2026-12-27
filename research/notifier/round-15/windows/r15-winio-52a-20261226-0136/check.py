import os,json,hashlib as H,base64,tarfile,re,subprocess as sp,tempfile,datetime
from pathlib import Path as P
b=P(__file__).resolve().parent
assert __debug__ and b==P('WORKSPACE/dsh-plugin-hub/research/notifier/round-15/windows/r15-winio-52a-20261226-0136')
root=b.parents[4];wt=root/'worktrees/r15-notifier-winio'
tools=b.parent/'r15-tools46-offline-20261224-1505/tools'
app=P('D:/Apps/Deepseek Harness');freeze=b.parent/'r15-fix51-winio-20261226-0050'
tgz=freeze/'artifacts/wingsky-1-dsh-notifier-0.2.13.tgz'
index='0a02544cfc5aea180769599f957d72b852e761cc5cbf45b6c590e25e749be1e7'
client='c7f0e845b4ddc13e62775554625a5017aac6d78e6710f429e0e4c279348c7e0f'
package='192efbba19b592aa5d541060eae1228de83b6a5299c322f91d9f98679bb48c2d'
sri='sha512-LJUArvf0qsG6VXKj6LjrNGwuRFY9mWmONeiDL5Ct+0V3DClmIHxISjFYpYvSsd65PvYGEXYaXP58It/63AZlbw=='
sha=lambda data:H.sha256(data).hexdigest()
def regular(p):
 for q in [p,*p.parents]: assert not q.lstat().st_file_attributes&1024,q
 assert p.is_file() and p.stat().st_nlink==1,p
 return p
def digest(p):
 with regular(p).open('rb') as f:return H.file_digest(f,'sha256').hexdigest()
def rel(s):
 assert s and not re.search(r'[:\\\x00-\x1f]|^/|(?:^|/)\.{1,2}(?:/|$)|//|[. ](?:/|$)|/$',s),s
 return s
def ledger(lines,folder,n):
 rows=[x.split(' *',1) for x in lines];assert len(rows)==len({rel(s).casefold() for h,s in rows})==n
 for h,s in rows:assert re.fullmatch('[0-9a-f]{64}',h) and digest(folder/s)==h,s
 return True
def audit():
 sums=freeze/'SHA256SUMS.txt';assert digest(sums)=='378e53e1cad95bf8f31f7bbcdeaa2c76eaa1afc820a03fac2e435de2dce7b571'
 ledger(sums.read_text(encoding='utf8').splitlines(),freeze,102)
 patch=digest(freeze/'patches/abb3-to-r15winio.patch');assert patch=='a3051d42a0e9a93094adedd46e37a8e665a2ae0f20db9fe57a542ee6c98560fa'
 def git(*args,env=None,data=None):return sp.check_output(['git','--no-optional-locks','-C',wt,*args],env=env,input=data).decode().rstrip('\x00\n')
 status=git('status','--porcelain','-z','-uall').split('\0'); assert [sum(s.startswith(t) for s in status) for t in [' M ','?? ']]==[87,12] and len(status)==99 and not git('diff','--cached','--name-only')
 head=git('rev-parse','HEAD');assert head==git('rev-parse','origin/main')=='952447f9eda5ad6f388d12484fc1238dfe413d06' and git('rev-parse','--abbrev-ref','HEAD')=='HEAD'
 tree='8e2274459d1e37ee5a39d16e766f850a5156239b'
 changed=git('diff','--name-only','-z','HEAD',tree).split('\0');assert sorted(changed)==sorted(s[3:] for s in status)
 obj={s.split('\t')[1]:s.split()[:3] for s in git('ls-tree','-rz',tree).split('\0')};actual={};rows=[]
 delta=git('diff','--name-only','-z','9da97e682fd1dace8d1806e495689bcb2cbaf188',tree).split('\0')
 assert len(delta)==4 and all(s.startswith('packages/dsh-notifier/') for s in delta)
 for s in changed:
  mode,kind,blob=obj[s];assert kind=='blob' and mode=='100644'
  d=regular(wt/rel(s)).read_bytes();assert blob in [H.sha1(b'blob '+str(len(x)).encode()+b'\0'+x).hexdigest() for x in (d,d.replace(b'\r\n',b'\n'))],s
  rows.append(f'{mode} {blob}\t{s}\0');actual[s]=dict(gitBlob=blob,sha256=sha(d))
 with tempfile.TemporaryDirectory(dir=b) as scratch:
  env=os.environ.copy();env.update(GIT_INDEX_FILE=str(P(scratch)/'index'),GIT_OBJECT_DIRECTORY=scratch,GIT_ALTERNATE_OBJECT_DIRECTORIES=git('rev-parse','--path-format=absolute','--git-path','objects'))
  git('read-tree',head,env=env);git('update-index','-z','--index-info',env=env,data=''.join(rows).encode());assert git('write-tree',env=env)==tree
 assert tgz.stat().st_size==414312 and digest(tgz)==package and 'sha512-'+base64.b64encode(H.sha512(tgz.read_bytes()).digest()).decode()==sri
 members={};ref={}
 for line in (freeze/'evidence/members.tsv').read_text(encoding='utf8').splitlines()[1:]:
  name,size,h,*_=line.split('\t');ref[name]=(int(size),h)
 with tarfile.open(tgz) as t:
  for item in t:
   assert item.isfile() and rel(item.name).startswith('package/') and item.size<5000000
   h=sha(t.extractfile(item).read());assert ref[item.name]==(item.size,h);members[item.name[8:]]=h
  assert len(t.getmembers())==len(set(k.lower() for k in members))==len(ref)==172
  pkg=json.load(t.extractfile('package/package.json'));print(pkg.get('scripts',{}).keys(),pkg.get('dependencies'),t.extractfile('package/cordis.patch.yml').read()[:550]);assert not pkg.get('dependencies') and pkg['name']=='@wingsky-1/dsh-notifier' and pkg['version']=='0.2.13'
 assert members['lib/index.js']==index and members['lib/client.js']==client
 print('R15WINIO 102/102',tree,'99/99 tgz 172/172',package)
 return dict(candidate='R15WINIO',manifest=digest(sums),verified=102,patch=patch,head=head,tree=tree,modified=87,untracked=12,staged=0,changed=actual,package=package,bytes=414312,sri=sri,members=members)
def runtime():
 inv=tools/'runtime-reviewed-rc5.json';assert digest(inv)=='77bf74b678113f31ab56e8fcf2a70c14a48ca3cb46a1d1c24778a1b15da09ec1'
 data=json.loads(inv.read_bytes());assert len(data['admitted'])==1891
 files={}
 for r in data['admitted']:
  s=rel(r['path']);assert re.fullmatch(r'resources/runtime/primary-runtime/dependencies/pnpm/dist/node_modules/undici/lib/web/cache/(cache|cachestorage|symbols|util)\.js',s) or not re.search(r'(?i)(?:^|/)(logs?|cache|userdata|\.dsh)(?:/|$)|\.log$|\.env$|\.npmrc$',s),s
  p=app/s;assert p.stat().st_size==r['bytes'] and digest(p)==r['sha256'],s
  files[s]=r['sha256']
 assert len(files)==1891;print('rc.5',len(files),files['resources/app.asar']);return files
if __name__=='__main__':
 for name,fn in [('source',audit),('runtime',runtime)]:
  data=fn();p=b/(name+'.json')
  if p.exists():assert json.loads(p.read_bytes())==data
  else:
   with p.open('x',encoding='utf8') as f:json.dump(data,f,indent=1,ensure_ascii=False)
