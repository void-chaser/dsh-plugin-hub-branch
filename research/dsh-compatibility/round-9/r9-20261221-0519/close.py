from pathlib import Path
import os,shutil,hashlib,base64,json,re,subprocess as sp
out=Path(__file__).resolve().parent
assert out==Path('WORKSPACE/dsh-plugin-hub/research/dsh-compatibility/round-9/r9-20261221-0519')
load=lambda p:json.loads(p.read_text('utf8'))
packages=load(out/'packages.json');audit={}
for rc in ('rc3','rc4'):
 d=out/rc;root=d/'isolated'; assert root.is_dir() and root.resolve()==root and not root.is_symlink() and not root.is_junction()
 lock=(d/'lock.yaml').read_text('utf8');files={}
 for name,p in packages.items():
  f=out/'candidate'/p['filename'];assert hashlib.sha256(f.read_bytes()).hexdigest()==p['sha256'];sri='sha512-'+base64.b64encode(hashlib.sha512(f.read_bytes()).digest()).decode();assert 'integrity: '+sri+', tarball: file:../../../../../candidate/'+f.name in lock
  files[name]=sri
 assert lock.count('tarball:')==5
 for tag in ['initial','restart']:
  r=load(d/(tag+'.json'));assert all([r['rendered'],r['pass'],r['portClosed'],r['edgeClosed'],r['sameSkill'],r['verifyCount']==1,r['modelInvocable'],r['skillsHttp']==200,all(h['ok'] and h['status']==200 for h in r['health'].values())]);assert sum(r['checked'].values())==494
 v=load(d/'verify.json');fail=load(d/'controlled.json');assert v['portClosed'] and v['pidGone'] and v['homeRemoved'] and v['verdict']['providerUsage']['status']=='skip' and v['exit']==0 and fail['exit']==1
 for case in (v,fail):assert not case['tokenInJson'] and case['sentinel'] and not case['tempLeft']
 for f in d.iterdir():
  if f.is_file():assert not re.search(r'[?&]token=(?!\[redacted\])',f.read_text('utf8'),re.I),f.name
 audit[rc]=dict(integrity=files,healthChecks=6,skillChecks=2,verifyExit=v['exit'],failureExit=fail['exit'],tokenScan='clean',isolated=str(root))
for rc in audit:
 root=out/rc/'isolated';assert root.resolve()==Path(audit[rc]['isolated']) and root.parent.parent==out
 shutil.rmtree('\\\\?\\'+str(root));audit[rc]['removed']=not root.exists();assert audit[rc]['removed']
(out/'audit.json').write_text(json.dumps(audit,indent=2),'utf8');print('both: SRI 5/5 health 6/6 skill 2/2 verify 0+1 token scan clean, isolated runtime removed')
