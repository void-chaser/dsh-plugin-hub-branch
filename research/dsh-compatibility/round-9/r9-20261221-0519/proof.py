from pathlib import Path
import json,os,subprocess as sp,hashlib
out=Path(__file__).resolve().parent;w=out.parents[3]/'worktrees/r9-min';old='a62a25398248f554a7e2ac4c03d10fac79745216'
log=[];env=dict(os.environ,GIT_INDEX_FILE=str(out/'proof.index'))
def git(*args):
 r=sp.run(['git',*args],cwd=w,env=env,capture_output=True);log.append([args,r.returncode,r.stderr.decode('utf8',errors='replace')]);r.check_returncode();return r.stdout.decode('utf8').strip()
git('read-tree',old);git('add','-A');tree=git('write-tree');assert tree!=old
changes=git('diff','--name-status',old,tree).splitlines();assert len(changes)==16 and all(c.startswith('M\t') for c in changes),changes
full=git('diff','--name-status','HEAD',tree).splitlines();assert len(full)==87 and sum(c.startswith('A') for c in full)==12
patch=out/'round9.patch';git('diff','--check',old,tree);git('diff','--binary','--full-index','--no-ext-diff','--no-textconv','--output='+str(patch),old,tree)
git('read-tree',old);git('apply','--cached','--check',str(patch));git('apply','--cached',str(patch));forward=git('write-tree');assert forward==tree
git('apply','--cached','-R','--check',str(patch));git('apply','--cached','-R',str(patch));back=git('write-tree');assert back==old
result=dict(head=git('rev-parse','HEAD'),base=old,tree=tree,forward=forward,reverse=back,bytes=patch.stat().st_size,sha256=hashlib.sha256(patch.read_bytes()).hexdigest(),increment=changes,total=full,commands=log)
(out/'proof.json').write_text(json.dumps(result,indent=2),'utf8');print(tree,back,result['bytes'],result['sha256']);print(git('diff','--stat',old,tree))
