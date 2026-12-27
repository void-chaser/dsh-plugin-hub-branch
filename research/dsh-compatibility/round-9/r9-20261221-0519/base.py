from pathlib import Path
import json, os, subprocess as sp, hashlib
out=Path(__file__).resolve().parent
root=out.parents[3]
wt=root/'worktrees/r9-min'
m=json.loads((root/'research/dsh-compatibility/round-8/linux/r8l-20261220-0229/L2-20261220-185412/manifest-r8l-l2.json').read_text('utf8'))
b=m['baseline']; c=m['source_candidate_chain']; a=m['selected_experimental_artifacts']
assert not wt.exists() and not (out/'chain.index').exists()
env=dict(os.environ,GIT_INDEX_FILE=str(out/'chain.index'))
log=[]
def git(*args):
 r=sp.run(['git',*args],cwd=root/'main',env=env,capture_output=True); log.append([args,r.returncode,r.stdout.decode().strip(),r.stderr.decode(errors='replace')]);r.check_returncode();return log[-1][2]
def check(file,size,sha):
 p=(root/file).resolve(); assert p.is_relative_to(root/'research'); data=p.read_bytes();assert len(data)==size and hashlib.sha256(data).hexdigest()==sha;log.append([file,size,sha]);return str(p)
assert git('rev-parse','HEAD')==b['commit']=='952447f9eda5ad6f388d12484fc1238dfe413d06'
check(b['bundle_path'],b['bundle_bytes'],b['bundle_sha256'])
git('read-tree',b['commit']);assert git('write-tree')==b['commit_tree']
for pack in a['packages']:check(a['source_dir']+'/'+pack['filename'],pack['bytes'],pack['sha256'])
for patch in c['patches']:
 p=check(patch['path'],patch['bytes'],patch['sha256']);git('apply','--cached',p);tree=git('write-tree');print(patch['id'],tree)
 if patch['order']>=4:assert tree==list(c['trees_verified_in_main_git'].values())[patch['order']-4]
assert tree=='a62a25398248f554a7e2ac4c03d10fac79745216'
diff=git('diff','--name-status',b['commit'],tree).splitlines();assert len(diff)==74 and sum(x.startswith('M') for x in diff)==62 and sum(x.startswith('A') for x in diff)==12
sp.run(['git','-C',root/'main','worktree','add','--no-checkout','--detach',wt,b['commit']],check=True)
for args in [['read-tree',tree],['checkout-index','-a'],['add','-A'],['write-tree']]:
 r=sp.run(['git',*args],env=env,cwd=wt,capture_output=True);log.append([args,r.returncode,r.stdout.decode().strip(),r.stderr.decode(errors='replace')]);r.check_returncode()
assert log[-1][2]==tree
sp.run(['git','read-tree','HEAD'],cwd=wt,check=True)
(out/'baseline.json').write_text(json.dumps(log,indent=2),'utf8')
