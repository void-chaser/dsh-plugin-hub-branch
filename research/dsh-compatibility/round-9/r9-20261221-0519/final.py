from pathlib import Path
import re,hashlib,zipfile,json,subprocess as sp,os
out=Path(__file__).resolve().parent;root=out.parents[3];w=root/'worktrees/r9-min';h=root/'handoff/README.md'
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
proof=json.loads((out/'proof.json').read_text('utf8'));assert sha(out/'round9.patch')==proof['sha256']
for doc in [out/'REPORT.md',out/'STATUS.md',out/'Linux.md',h]:
 txt=doc.read_text('utf8');links=[]
 if doc==h:txt='\n'.join(l for l in txt.splitlines() if 'r9-20261221-0519' in l);assert len(txt.splitlines())==4 and proof['tree'] in txt
 for link in re.findall(r'\]\(([^)]+)\)',txt):
  p=(doc.parent/link).resolve();assert p.is_relative_to(root) and p.exists(),link;links.append(link)
 print(doc.name,len(links),'links OK')
assert not sp.check_output(['git','--no-optional-locks','status','--porcelain'],cwd=root/'main')
env=dict(os.environ,GIT_INDEX_FILE=str(out/'proof.index'));sp.run(['git','add','-A'],cwd=w,env=env,check=True);assert sp.check_output(['git','write-tree'],cwd=w,env=env,text=True).strip()==proof['tree']==proof['forward'] and proof['reverse']==proof['base'];print('clean main, tree verified',proof['tree'])
files=[]
for l in (out/'SHA256SUMS').read_text('utf8').splitlines():
 digest,name=l.split('  ');assert re.fullmatch('wingsky-1-dsh-[a-z-]+-0.2.13.tgz',name);f=out/'candidate'/name;assert sha(f)==digest and digest in (out/'REPORT.md').read_text('utf8');files.append(f)
assert len(set(files))==5 and set(files)==set((out/'candidate').iterdir());files.append(out/'SHA256SUMS');z=out/'round9-five.zip'
with zipfile.ZipFile(z,'x') as a:
 for p in files:a.write(p,p.name)
with zipfile.ZipFile(z) as a:
 for p in files:assert a.read(p.name)==p.read_bytes()
print('five identical, ZIP',sha(z));evidence=[p for d in (out,out/'rc3',out/'rc4',out/'candidate') for p in d.iterdir() if p.is_file() and p.suffix!='.index' and 'source.tmp' not in p.name and p.name!='archive.sha256'];(out/'archive.sha256').write_text(''.join(sha(p)+'  '+p.relative_to(out).as_posix()+'\n' for p in sorted(evidence)),'utf8',newline='\n');print('evidence',len(evidence))
