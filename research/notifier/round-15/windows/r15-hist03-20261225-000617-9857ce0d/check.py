import hashlib as H, json, os, re, tarfile, subprocess as sp, datetime, base64
from pathlib import Path as P
b=P(__file__).resolve().parent
root=b.parents[4]
tools=b.parent/'r15-tools46-offline-20261224-1505/tools'
r14=root/'research/notifier/round-14/windows/r14n-20261221-2303'
wt=root/'worktrees/r14-notifier-b3'
tgz=r14/'artifacts/wingsky-1-dsh-notifier-0.2.13.tgz'
app=P('D:/Apps/Deepseek Harness')
sha=lambda data:H.sha256(data).hexdigest()
def regular(p):
 for q in [p,*p.parents]: assert not q.lstat().st_file_attributes&1024,q
 assert p.is_file() and p.stat().st_nlink==1,p
 return p
def digest(p):
 with regular(p).open('rb') as f:return H.file_digest(f,'sha256').hexdigest()
def rel(s):
 assert not re.search(r'[:\\]|^/|(?:^|/)\.{1,2}(?:/|$)|//|[. ](?:/|$)',s),s
 return s
def write(p,data):
 with p.open('x',encoding='utf8') as f:json.dump(data,f,indent=1,ensure_ascii=False)
def audit():
 sums=r14/'SHA256SUMS.txt'; assert digest(sums)=='685ecaed6aa565fc1624da1eab204d6cdfc9e44d311a786fca79638087587b0d'
 rows=[x.split(' *',1) for x in sums.read_text().splitlines()];assert len(rows)==len({rel(s).casefold() for h,s in rows})==87
 for h,s in rows:assert digest(r14/s)==h,s
 assert digest(r14/'patches/abb2-to-abb3.patch')=='f00d25247735d2ec55837b493681973f8eda7bf3ffc6b495b229233ebd7dc13f'
 assert digest(r14/'patches/r9-to-abb3.patch')=='9d068e4cc8a035a4b84f3d2c18494a643b2c8de45e0c428608766454d89f32b0'
 tree='9da97e682fd1dace8d1806e495689bcb2cbaf188'
 def git(*args):return sp.check_output(['git','--no-optional-locks','-C',wt,*args]).decode().rstrip('\x00\n')
 status=git('status','--porcelain','-z','-uall').split('\0'); assert [sum(s.startswith(t) for s in status) for t in [' M ','?? ']]==[83,12] and len(status)==95
 assert git('rev-parse','HEAD')=='952447f9eda5ad6f388d12484fc1238dfe413d06'
 changed=git('diff','--name-only','-z','HEAD',tree).split('\0');assert sorted(changed)==sorted(s[3:] for s in status)
 obj={s.split('\t')[1]:s.split()[2] for s in git('ls-tree','-rz',tree).split('\0')}
 actual={}
 for s in changed:
  d=regular(wt/rel(s)).read_bytes(); normal=d.replace(b'\r\n',b'\n');assert obj[s] in [H.sha1(b'blob '+str(len(x)).encode()+b'\0'+x).hexdigest() for x in (d,normal)],s
  actual[s]=dict(gitBlob=obj[s],sha256=sha(d))
 assert tgz.stat().st_size==413808 and digest(tgz)=='d4a0357c120c01e4447478aafc4dc4ab0ae731baf4b5500db3c7b30e27460e87'
 members={}
 with tarfile.open(tgz) as t:
  for item in t:
   assert item.isfile() and rel(item.name).startswith('package/') and item.size<5000000
   members[item.name[8:]]=sha(t.extractfile(item).read())
  assert len(t.getmembers())==len(set(k.lower() for k in members))==172
  pkg=json.load(t.extractfile('package/package.json'));print(pkg.get('scripts',{}).keys(),pkg.get('dependencies'),t.extractfile('package/cordis.patch.yml').read()[:550]);assert not pkg.get('dependencies')
 assert members['lib/index.js']=='39ebc3b8a37924f895c83a55dd318db5a3d56a04aa539d91be48284c0b1ff0e4' and members['lib/client.js']=='c7f0e845b4ddc13e62775554625a5017aac6d78e6710f429e0e4c279348c7e0f'
 print('R14 87/87 ABB3 95/95 tgz 172/172')
 return dict(time=datetime.datetime.now().isoformat(),manifest=digest(sums),verified=87,tree=tree,changed=actual,package=digest(tgz),sri='sha512-'+base64.b64encode(H.sha512(tgz.read_bytes()).digest()).decode(),members=members)
def runtime():
 inv=tools/'runtime-reviewed-rc5.json';assert digest(inv)=='77bf74b678113f31ab56e8fcf2a70c14a48ca3cb46a1d1c24778a1b15da09ec1'
 data=json.loads(inv.read_bytes());assert len(data['admitted'])==1891
 files={}
 for r in data['admitted']:
  s=rel(r['path']);assert re.fullmatch(r'resources/runtime/primary-runtime/dependencies/pnpm/dist/node_modules/undici/lib/web/cache/(cache|cachestorage|symbols|util)\.js',s) or not re.search(r'(?i)(?:^|/)(logs?|cache|userdata|\.dsh)(?:/|$)|\.log$|\.env$|\.npmrc$',s),s
  p=app/s;assert p.stat().st_size==r['bytes'] and digest(p)==r['sha256'],s
  files[s]=r['sha256']
 print('rc.5',len(files),files['resources/app.asar'],[s for s in files if '/' not in s and s.endswith('.exe')]);return files
if __name__=='__main__':
 a=audit();assert json.loads((b/'source.json').read_bytes())|{'time':a['time']}==a;write(b/'runtime.json',runtime())
