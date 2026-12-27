import tarfile,hashlib,json,sys,pathlib
old=pathlib.Path(sys.argv[1]); new=pathlib.Path(sys.argv[2])
def audit(path):
 b=path.read_bytes(); t=tarfile.open(path,'r:gz'); ms=[]
 for m in t.getmembers():
  if m.isfile():
   import io
   data=t.extractfile(m).read()
   ms.append({'name':m.name,'type':'file','mode':m.mode,'mtime':m.mtime,'uid':m.uid,'gid':m.gid,'uname':m.uname,'gname':m.gname,'size':m.size,'sha256':hashlib.sha256(data).hexdigest()})
  else: ms.append({'name':m.name,'type':str(m.type),'mode':m.mode})
 return {'path':str(path),'bytes':len(b),'sha256':hashlib.sha256(b).hexdigest(),'members':ms}
a=audit(old/'artifacts/A/wingsky-1-dsh-notifier-0.2.13.tgz'); b=audit(old/'artifacts/B/wingsky-1-dsh-notifier-0.2.13.tgz')
ma={m['name']:m for m in a['members']}; mb={m['name']:m for m in b['members']}
changed=[]; same=0
for k in sorted(set(ma)|set(mb)):
 if ma.get(k)!=mb.get(k): changed.append({'member':k,'A':ma.get(k),'B':mb.get(k)})
 else: same+=1
pkgA=tarfile.open(old/'artifacts/A/wingsky-1-dsh-notifier-0.2.13.tgz','r:gz').extractfile('package/package.json').read(); pkgB=tarfile.open(old/'artifacts/B/wingsky-1-dsh-notifier-0.2.13.tgz','r:gz').extractfile('package/package.json').read(); ja=json.loads(pkgA); jb=json.loads(pkgB)
diffs=[]
for k in sorted(set(ja)|set(jb)):
 if ja.get(k)!=jb.get(k): diffs.append({'field':k,'A':ja.get(k),'B':jb.get(k)})
report={'A':{'path':a['path'],'bytes':a['bytes'],'sha256':a['sha256'],'members':len(a['members'])},'B':{'path':b['path'],'bytes':b['bytes'],'sha256':b['sha256'],'members':len(b['members'])},'memberCountEqual':len(a['members'])==len(b['members']),'sameMemberEntries':same,'changedMemberEntries':changed,'packageJsonDiffs':diffs,'A_engines':ja.get('engines'),'B_engines':jb.get('engines'),'peerEqual':ja.get('peerDependencies')==jb.get('peerDependencies'),'dependenciesEqual':ja.get('dependencies')==jb.get('dependencies')}
(new/'evidence/readonly-verification.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),'utf-8')
print(json.dumps({'A_sha256':a['sha256'],'B_sha256':b['sha256'],'changedEntries':len(changed),'changedNames':[c['member'] for c in changed],'packageJsonDiffFields':[d['field'] for d in diffs],'A_engines':ja.get('engines'),'B_engines':jb.get('engines'),'peerEqual':report['peerEqual'],'sameMembers':same},ensure_ascii=False))
