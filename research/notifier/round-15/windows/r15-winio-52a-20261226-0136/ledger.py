import json,runpy
from pathlib import Path as P
b=P(__file__).resolve().parent;c=runpy.run_path(str(b/'check.py'))
f='case.mjs';h=c['digest'](b/f);row=h+' *'+f
assert c['ledger']([row],b,1)
for rows,n in [(['0'*64+' *'+f],1),([h+' *../'+f],1),([row,row.upper()],2),([],1)]:
 try:c['ledger'](rows,b,n)
 except AssertionError:continue
 raise AssertionError('ledger accepted invalid list')
print(json.dumps(dict(pass_=True,count=5)).replace('pass_', 'pass'))
