from pathlib import Path as P
import hashlib,json
B=P(__file__).resolve().parent
assert B==P.cwd()==P('WORKSPACE/dsh-plugin-hub/research/notifier/round-15/windows/r15-multi-50b-20261225-2327') and __debug__
old=B.parent/'r15-multi-50-20261225-2241'
def fixed(n,h):
 p=old/n
 assert p.resolve()==p and p.stat().st_nlink==1 and not any(q.lstat().st_file_attributes&1024 for q in [p,*p.parents])
 d=p.read_bytes();assert hashlib.sha256(d).hexdigest()==h,n
 return d
meta=json.loads(fixed('prepared.json','82102c9df3402037fc3df0055adbd1c5c79322e629db0d87e00f158498ad16c7'))
hashes=meta['hashes']|{'check50.py':'d9f798bd39df55a2abcfca6cf82762d69131019fe9e39f09344d9c3b4684a14b','offline.mjs':'b6d0f80e5597efa40fff7dc09626c7337d49249d951391ea5fb2174a291e5a74'}
files={n:fixed(n,h) for n,h in hashes.items()}
for n in ['host.py','check50.py','offline.mjs','case.mjs','page.mjs','ui.mjs','profile.mjs','scenario.mjs','fixtures/approval-fixture.mjs','fixtures/mock-llm.mjs','lib/question-answer.cjs']:
 d=files[n]
 if n.endswith('.py'):
  d=d.replace(old.name.encode(),B.name.encode()).replace(b'H50-',b'H50b-').replace(meta['runId'].encode(),b'5a44b2e9f8284cdc90b578daf659cd85').replace(b'2026-12-25T23:45:00',b'2026-12-26T00:15:00')
 p=B/n;p.parent.mkdir(exist_ok=True)
 with p.open('xb') as f:f.write(d)
print('verified',len(files),'source files')
