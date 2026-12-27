import sys,pathlib
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parent))
from run import *
mode=sys.argv[1];prefix=sys.argv[2] if len(sys.argv)>2 else ''
checks={}
paths=['packages/dsh-notifier/'+f for f in files]
if mode=='static':
    checks={'prettier':[M,'exec','prettier','--check',*paths],'lint':[M,'lint','packages/dsh-notifier'],'export':['scripts/gate/export-surface-snapshot.mjs','--package','dsh-notifier'],'dir-imports':['scripts/gate/verify-dir-imports.mjs','--package','dsh-notifier'],'locale':['scripts/gate/plugin-locale.ts','--package','dsh-notifier']}
if mode=='build':
    checks={k:[M,'--filter','@wingsky-1/dsh-notifier',k] for k in ['build','typecheck','test']}
if mode=='pack':
    (B/'artifacts').mkdir(exist_ok=True)
    checks={k:[M,k,'--packages','dsh-notifier'] for k in ['contract','pack:check','verify:npmlayout']}
    checks['tgz']=[M,'--filter','@wingsky-1/dsh-notifier','pack','--pack-destination',B/'artifacts']
if mode=='repeat':checks={f'target-{i:02}':[M,'exec','vitest','run',*paths[2:]] for i in range(1,11)}
assert checks
out={}
for k,args in checks.items():
    out[k]=run(prefix+k.replace(':','-'),args)
    if mode in ['repeat','build'] and out[k]:break
print(out);sys.exit(max(out.values()))
