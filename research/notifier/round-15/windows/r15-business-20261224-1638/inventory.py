from pathlib import Path
import csv, hashlib, json, os, re, tarfile, stat
from collections import Counter, defaultdict

out = Path(__file__).resolve().parent
base = Path('\\\\?\\' + str(out.parent))
hub = base.parents[3]
assert base == hub/'research/notifier/round-15/windows'
old = hub/'research/notifier/round-14/windows/r14n-20261221-2303'
wt = hub/'worktrees/r14-notifier-b3/packages/dsh-notifier'
def sha(p):
    with p.open('rb') as f: return hashlib.file_digest(f,'sha256').hexdigest()
manifest=old/'SHA256SUMS.txt'
old=old.resolve()
assert sha(manifest)=='685ecaed6aa565fc1624da1eab204d6cdfc9e44d311a786fca79638087587b0d'
seen=set()
for line in manifest.read_text().splitlines():
    h, name=line.split(' *',1)
    p=(old/name).resolve(strict=True)
    assert p.is_relative_to(old) and p not in seen and sha(p)==h, name
    seen.add(p)
assert len(seen)==87
pkg=old/'artifacts/wingsky-1-dsh-notifier-0.2.13.tgz'
assert sha(pkg)=='d4a0357c120c01e4447478aafc4dc4ab0ae731baf4b5500db3c7b30e27460e87'
with tarfile.open(pkg) as t:
    members=t.getmembers()
    assert len(members)==len(set(x.name for x in members))==172
    assert all(x.isfile() and x.name.startswith('package/') and '..' not in x.name.split('/') for x in members)
    libs={}
    for name in ['lib/client.js','lib/index.js']:
        b=t.extractfile('package/'+name).read()
        assert b==(wt/name).read_bytes()
        libs[name]=hashlib.sha256(b).hexdigest()
rows=[]; skips=[]
def walk(d):
    for p in sorted(d.iterdir()):
        if p==base/out.name: continue
        s=p.lstat()
        if getattr(s,'st_file_attributes',0)&stat.FILE_ATTRIBUTE_REPARSE_POINT or p.is_symlink():
            skips.append(p.relative_to(base).as_posix()); continue
        if p.is_dir(): walk(p)
        elif p.is_file():
            path=p.relative_to(base).as_posix()
            assert not re.search(r'[\r\n\t]',path)
            protected=bool(re.search(r'(?i)config\.local|isolation-preflight-readonly|\.env$|credential|secret|token',path))
            h='' if protected else sha(p)
            rows.append((path,s.st_size,h,s.st_nlink))
walk(base)
latest='r15-tools46-offline-20261224-1505/tools/'
references='\n'.join(p.read_text(encoding='utf-8-sig',errors='replace').replace('\\','/') for p in (hub/'handoff').iterdir() if p.suffix in ['.md','.txt'])
anchors={}; table=[]; groups=defaultdict(Counter)
def rank(r):
    path=r[0]
    return (0 if path.startswith(latest) else 1 if '/runs/' in path else 2 if 'closure-' in path else 3,path)
for path,n,h,links in sorted(rows,key=rank):
    batch=path.split('/')[0]; tail=path[len(latest):] if path.startswith(latest) else ''
    ref=path in references
    if not h: k,why='C','敏感或本机配置，仅原地保护，不读正文'
    elif batch.startswith('r15n-') or path.endswith('coverage-16-items.tsv') or '/runs/' in path or re.search(r'/(?:STATUS|REPORT|offline-diagnostic-report)\.md$|(?:SHA256SUMS\.txt|MANIFEST.sha256|final-tool-hashes.txt)$',path): k,why='A','原始运行/决策/业务矩阵/封签，保留追溯'
    elif tail.startswith(('notifier/kit/lib/','notifier/kit/fixtures/')) and 'isolation' not in tail and 'env-and-gate' not in tail: k,why='B','只复用业务部分，编排和判据须核对，非直接运行入口'
    elif tail in ('guest/runtime-safety.mjs','notifier/kit/run-r15.cjs'): k,why='B','仅参考释放或命令分层，不继承平台流程'
    elif tail or ref: k,why='C','停用留档，末版参考或交接直接引用'
    elif h in anchors and n>=1024 and links==1 and re.search(r'(?i)(?:\.(?:tgz|zip|exe|dll|msi|7z|bin|mjs|cjs|js|py|ps1)|/runtime-manifest.json)$',path) and not re.search('(?:/evidence/|/runs/|/patches/|/results/)',path): k,why='D','同摘要旧副本；须复核历史封签及间接引用，未授权删除'
    else: k,why='C','历史研究或专用工具，退出主线、原地留档'
    keep=anchors.get(h,'') if h else ''
    if h and k!='D': anchors.setdefault(h,path)
    table.append((k,path,n,h,keep if k=='D' else '',int(ref),why))
    groups[batch][k]+=1; groups[batch]['bytes']+=n
seals={name:(base/name).read_text(encoding='utf-8-sig',errors='ignore').lower() for name,n,h,_ in rows if h and n<3000000 and re.search(r'(?i)(?:sha256|hashes|manifest|sums).*(?:txt|json|sha256)$',name)}
review=[]
for k,path,n,h,keep,ref,why in table:
    if k=='D':
        docs=[name for name,text in seals.items() if name.startswith(path.split('/')[0]) and h in text and Path(path).name.lower() in text]
        review.append((path,n,keep,(';'.join(docs) or '未命中；不等同无依赖'),h))
with (out/'duplicates-review.tsv').open('w',encoding='utf-8-sig',newline='') as f:
    w=csv.writer(f,delimiter='\t'); w.writerow(['D候选（禁止批删）','字节','同内容保留路径','同批清单命中摘要及文件名','SHA256']); w.writerows(sorted(review,key=lambda x:-x[1]))
print('D with possible seal',sum(not r[3].startswith('未命中') for r in review))
with (out/'assets.tsv').open('w',encoding='utf-8-sig',newline='') as f:
    w=csv.writer(f,delimiter='\t'); w.writerow(['分类','相对 windows 的原路径','字节','SHA256（敏感项留空）','D对应保留件','交接直接引用','处置']); w.writerows(sorted(table))
summary={k:[sum(1 for x in table if x[0]==k),sum(x[2] for x in table if x[0]==k)] for k in 'ABCD'}
assert len(set(r[1] for r in table))==len(rows)==sum(v[0] for v in summary.values())
assert all(r[4] and not r[5] and anchors[r[3]]==r[4] for r in table if r[0]=='D')
info=dict(scope='R15 windows before business batch, non-reparse files',files=len(rows),bytes=sum(x[1] for x in rows),reparseSkipped=skips,categoryCountBytes=summary,byBatch=groups,R14=dict(manifest=len(seen),tgz=sha(pkg),members=len(members),matchesLocalBuild=libs))
(out/'assets.json').write_text(json.dumps(info,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print(json.dumps(info,ensure_ascii=False))
