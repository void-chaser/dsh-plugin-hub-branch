import fs from 'node:fs'
import {createHash} from 'node:crypto'
import {join} from 'node:path'
import assert from 'node:assert/strict'
const B=import.meta.dirname
assert.equal(B,'WORKSPACE/dsh-plugin-hub\\research\\notifier\\round-15\\windows\\r15-nonmulti-49-20261225-1926')
const prev='r15-hist03-48g-20261225-1826'
const hashes={'host.py':'f0c1daff5aae23db660960ca714d08661ffcecdbfc202a9afce85e586073ed3f','case.mjs':'2d14ddbc61d13f9c8d033ecaf2171147c2ae4e51694ddb9a0e121936bbf484a0','page.mjs':'dbca0e696e027a20994fee399539b46805fd5d14b1f32052e05629949d083c04','boot.ps1':'68dc454712349c8bd01c19d2fbd7ed5f6f24621892924d79d9a2e58f038e1351'}
const old={}
for(const [name,sha] of Object.entries(hashes)){
 const bytes=fs.readFileSync(join(B,'..',prev,name));assert.equal(createHash('sha256').update(bytes).digest('hex'),sha)
 old[name]=bytes.toString().replaceAll('\r\n','\n')
}
const put=(name,s)=>fs.writeFileSync(join(B,name),s,{flag:'wx'})
const host=old['host.py'].replaceAll(prev,'r15-nonmulti-49-20261225-1926').replaceAll('97614b33890741f19178195132b51074','6e2fa12cfc2145dcb80aaf543ed98656').replaceAll('H48-','H49-').replace('2026-12-25T18:35:30+08:00','2026-12-25T20:30:00+08:00').replace('[a-z]{1,24}\\\\.png','^[a-z0-9][a-z0-9_-]{0,47}\\\\.png$').replace('len(names)<20','len(names)<64').replace('950 if','1020 if').replace("'source.json','case.mjs','page.mjs'","'source.json','case.mjs','page.mjs','scenario.mjs'").replace("'page.mjs','host.py'","'page.mjs','scenario.mjs','host.py'").replace("  validate(True);assert not (B/'start.json')",`  off=load(B/'offline.json');assert off['pass'] is True and off['prepared']==sha(read(B/'prepared.json')) and off['runId']==rid
  validate(True);assert not (B/'start.json')`).replace(" elif mode=='ready':",` elif mode=='connect':
  instance=owned(listing('connecting'));assert not (B/'connect.json').exists();assert call('connect','connect','--id',instance)['exit']==0
 elif mode=='ready':`)
assert(host.includes('^[a-z0-9]'))
put('host.py',host)
