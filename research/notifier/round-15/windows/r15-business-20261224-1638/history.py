import os, sys, shutil, subprocess, tempfile, json, concurrent.futures, time
from pathlib import Path
from datetime import datetime, timedelta, timezone
root = Path(__file__).resolve().parent
wt = root.parents[4]/'worktrees/r14-notifier-b3'
node = shutil.which('node')
assert node and wt.is_dir()
scenarios = ['HIST-03','HIST-01','HIST-02','HIST-04','B3-01','B3-02','B3-03a','B3-03b']
ids = sys.argv[1:] or scenarios
assert set(ids)<=set(scenarios) and len(ids)==len(set(ids))
def run(case):
    zone=timezone(timedelta(hours=8)); start=datetime.now(zone)
    if start.hour==17 and start.minute>=27: raise SystemExit('handoff window')
    folder=root/'history'/case/start.strftime('%H%M%S-%f')
    folder.mkdir(parents=True,exist_ok=False)
    home=Path(tempfile.mkdtemp(prefix='data-',dir=folder))
    env={key:str(home) for key in ['DSH_HOME','HOME','USERPROFILE','TEMP','TMP','APPDATA','LOCALAPPDATA']}
    env.update(SystemRoot=os.environ['SystemRoot'],NODE_ENV='test')
    script=root/'history.cjs'
    cmd=[node,'--permission',f'--allow-fs-read={wt}',f'--allow-fs-read={script}',f'--allow-fs-read={home}',f'--allow-fs-write={home}',str(script),case,str(wt)]
    with (folder/'events.jsonl').open('xb') as log,(folder/'stderr.log').open('xb') as err:
        rc=subprocess.run(cmd,cwd=home,env=env,stdin=subprocess.DEVNULL,stdout=log,stderr=err,timeout=58).returncode
    result=dict(case=case,exitCode=rc,started=start.isoformat(),elapsed=round((datetime.now(zone)-start).total_seconds(),3),nodeFlags=cmd[1:2],home=home.name)
    (folder/'exit.json').write_text(json.dumps(result)+'\n')
    print(folder.relative_to(root),rc,result['elapsed'],flush=True)
    return rc
with concurrent.futures.ThreadPoolExecutor(3) as pool:
    codes=list(pool.map(run,ids))
sys.exit(int(any(codes)))
