from batch import *
import fnmatch
mode=sys.argv[1]
if mode=='slice':
 diff=sorted(git('ci-files','diff','--name-only','origin/main','--').splitlines());assert diff==paths
 local('red-line',['scripts/gate/red-line-approval.mjs','--files',','.join(diff)])
 filters={}
 for line in (w/'.github/workflows/ci.yml').read_text(encoding='utf8').splitlines()[93:183]:
  line=line.strip()
  if not line or line.startswith('#'):continue
  if re.fullmatch('[a-z-]+:',line):key=line[:-1];filters[key]=[]
  else:
   assert line.startswith("- '") and line.endswith("'")
   filters[key].append(line[3:-1])
 matched={k:[p for p in diff if any(fnmatch.fnmatchcase(p,s) for s in patterns)] for k,patterns in filters.items()}
 assert [k for k,v in matched.items() if v]==['dsh-notifier'] and matched['dsh-notifier']==paths and matched['global']==[]
 env=dict(GLOBAL_HIT='false',FILTER_OUTCOME='success',BASE_SET=base,FILTER_OUTPUTS=json.dumps({k:str(bool(v)).lower() for k,v in matched.items()}),TEST_CHANGED_PACKAGES=json.dumps(sorted({p.split('/')[1] for p in diff if p.startswith(pkg+'test/')})))
 save('filters.json',dict(patterns=filters,matched=matched,env=env));env.update({k:os.environ[k] for k in ['SYSTEMROOT','WINDIR','PATH']})
 result=json.loads(run('ci-matrix',[node,'scripts/ci/ci-matrix.mjs','--json'],env=env));assert result['hitPackages']==result['mutationPackages']==['dsh-notifier'] and len(result['mutationCombos'])==10
elif mode=='gates':
 for name,args in [('typecheck',[pm,'--filter','@wingsky-1/dsh-notifier','typecheck']),('format',[pm,'format:check']),('format-package',[pm,'exec','prettier','--check','packages/dsh-notifier']),('contract',[pm,'contract','--packages','dsh-notifier']),('pack-check',[pm,'pack:check','--packages','dsh-notifier']),('layout',[pm,'verify:npmlayout','--packages','dsh-notifier']),('dir-imports',['scripts/gate/verify-dir-imports.mjs','--package','dsh-notifier'])]:
  local(name,args,(0,1,2))
elif mode in ('repeat','diagnostic'):
 for i in range(1,11):
  out=local(mode+'-%02d'%i,[pm,'exec','vitest','run',*tests]);assert '71 passed' in out and '6 skipped' in out
elif mode=='test':
 out=local('test',[pm,'--filter','@wingsky-1/dsh-notifier','test'],(0,1));actual=sorted(line.strip() for line in out.splitlines() if line.strip().startswith('FAIL  |'))
 original=sorted(line.strip() for line in json.loads((f/'evidence/gates.json').read_bytes())['identicalFailures']);save('failures.json',dict(expected=original,actual=actual,equal=actual==original));assert len(original)==9 and actual==original
else:raise ValueError(mode)
