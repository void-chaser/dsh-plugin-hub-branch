from pathlib import Path
import re,json,hashlib
B=Path(__file__).resolve().parent;E=B/'evidence'
read=lambda n:(E/(n+'.log')).read_text(encoding='utf8')
fail=lambda n:sorted(re.findall('^ FAIL  .*$',read(n),re.M))
before=fail('before-test');after=fail('checked-test');assert before==after and len(before)==9
records={}
for path in sorted(E.glob('*.command.json')):
    n=path.name.removesuffix('.command.json');v=json.loads(path.read_bytes());assert v['logSha256']==hashlib.sha256((E/(n+'.log')).read_bytes()).hexdigest();records[n]=v
for i in range(1,11):
    n=f'target-{i:02}';assert records[n]['exit']==0 and '46 passed | 6 skipped (52)' in read(n)
for n,v in records.items():
    if n.startswith('checked-'):assert v['exit']==int(n=='checked-test')
assert records['integration']['exit']==0 and '133 passed | 3 skipped (136)' in read('integration')
(E/'gates.json').write_text(json.dumps(dict(identicalFailures=before,tenConsecutive=True,commands=records),indent=2,ensure_ascii=False),encoding='utf8')
print(len(records),len(before),{n:v['exit'] for n,v in records.items() if v['exit']})
