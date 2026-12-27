from pathlib import Path
import tempfile, json, hashlib, subprocess, os, time, secrets, shutil, sys, stat
import xml.etree.ElementTree as ET
from datetime import datetime, timezone

here = Path(__file__).resolve().parent
assert here == Path('WORKSPACE/dsh-plugin-hub/research/notifier/round-15/windows/wsb-20261223-1100')
assert sys.argv[1] in ['first','second','third']
tag = sys.argv[1]
archive = here/tag
archive.mkdir()
launcher = Path('C:/Windows/System32/WindowsSandbox.exe')
assert launcher.is_file()
env = {k:os.environ[k] for k in ('SystemRoot','WINDIR','TEMP','TMP','LOCALAPPDATA','APPDATA','USERPROFILE','ProgramData','ProgramFiles','ProgramFiles(x86)','SystemDrive','COMSPEC','USERNAME','COMPUTERNAME') if k in os.environ}
env['PATH'] = r'C:\Windows\system32;C:\Windows;C:\Windows\System32\WindowsPowerShell\v1.0'
def busy():
    return 'WindowsSandbox' in subprocess.check_output(['C:/Windows/System32/tasklist.exe','/FI','IMAGENAME eq WindowsSandbox*','/FO','CSV','/NH'],env=env).decode('ascii','ignore')
def sha(b): return hashlib.sha256(b).hexdigest()
def regular(p):
    s=p.lstat()
    assert not s.st_file_attributes & stat.FILE_ATTRIBUTE_REPARSE_POINT and stat.S_ISREG(s.st_mode) and s.st_nlink==1
    return s.st_size
assert not busy()
run = Path(tempfile.mkdtemp(prefix='R15WSB-',dir='D:/Projects'))
print('scratch:', run, flush=True)
source = run/'in'
out = run/'out'
source.mkdir();out.mkdir()
probe=(here/'probe.ps1').read_text(encoding='utf-8-sig').replace('直接访问',r'\u76f4\u63a5\u8bbf\u95ee').replace('直接存取',r'\u76f4\u63a5\u5b58\u53d6')
(source/'probe.ps1').write_bytes(probe.encode('utf-8'))
(archive/'guest.ps1').write_bytes(probe.encode('utf-8'))
uid=secrets.token_hex(16)
(source/'id.txt').write_bytes(uid.encode('ascii'))
blob=os.urandom(32*1024*1024)
(source/'payload.bin').write_bytes(blob)
root=ET.Element('Configuration')
for key in ['Networking','ClipboardRedirection','PrinterRedirection','AudioInput','VideoInput','VGpu']:
    ET.SubElement(root,key).text='Disable'
ET.SubElement(root,'MemoryInMB').text='4096'
maps=ET.SubElement(root,'MappedFolders')
for src,dst,ro in [(source,'WSBInput','true'),(out,'WSBOutput','false')]:
    entry=ET.SubElement(maps,'MappedFolder')
    ET.SubElement(entry,'HostFolder').text=str(src)
    ET.SubElement(entry,'SandboxFolder').text='C:\\'+dst
    ET.SubElement(entry,'ReadOnly').text=ro
ET.SubElement(ET.SubElement(root,'LogonCommand'),'Command').text=r'C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe -NoLogo -NoProfile -NonInteractive -Command "& ([scriptblock]::Create([IO.File]::ReadAllText(\'C:\WSBInput\probe.ps1\')))"'.replace("\\'","'")
ET.indent(root)
xml=ET.tostring(root,encoding='utf-8')
conf=run/'probe.wsb'
conf.write_bytes(xml)
(archive/'config.xml').write_bytes(xml)
assert ET.parse(conf).findtext('Networking')=='Disable' and not busy()
r=dict(id=uid,source=sha(blob),probe=sha(probe.encode()),config=sha(xml),start=datetime.now(timezone.utc).isoformat(),scratch=run.name)
start=time.monotonic()
p=subprocess.Popen([str(launcher),str(conf)],env=env,cwd=run,stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
r['pid']=p.pid
while time.monotonic()-start<480:
    if (out/'result.json').exists(): break
    if (out/'started.json').exists() and 'bootSeconds' not in r: r['bootSeconds']=round(time.monotonic()-start,2)
    if p.poll() is not None and time.monotonic()-start>10 and not busy(): break
    time.sleep(.35)
r['elapsedToResult']=round(time.monotonic()-start,2)
try: p.wait(timeout=24)
except subprocess.TimeoutExpired: pass
r['exit']=p.poll(); r['busy']=busy()
r['outputs']=sorted(f.name for f in out.iterdir())
r['inputUnchanged']=sorted(f.name for f in source.iterdir())==['id.txt','payload.bin','probe.ps1'] and sha((source/'payload.bin').read_bytes())==r['source'] and (source/'probe.ps1').read_bytes()==probe.encode() and (source/'id.txt').read_bytes()==uid.encode()
r['pass']=False
for name in ['started.json','network.json','result.json']:
    path=out/name
    if path.exists() and regular(path)<32768:
        raw=path.read_bytes(); result=json.loads(raw); assert result['id']==uid
        (archive/name).write_bytes(raw)
        if name=='result.json':
            print(json.dumps(result,ensure_ascii=True),flush=True)
            if result['ok'] and regular(out/'echo.bin')==len(blob):
                r['echo']=sha((out/'echo.bin').read_bytes())
                r['pass']=r['echo']==r['source']==result['sha'].lower() and r['inputUnchanged'] and not r['busy'] and r['exit'] in (None,0) and r['outputs']==['echo.bin','network.json','result.json','started.json']
r['cleanup']=False
if not r['busy'] and r['exit'] is not None and run.resolve()==run and run.parent==Path('D:/Projects') and run.name.startswith('R15WSB-') and all(f in ['echo.bin','network.json','result.json','started.json'] for f in r['outputs']) and r['inputUnchanged']:
    for f in [*source.iterdir(),*out.iterdir(),conf]:
        assert f.resolve()==f and run in f.parents
        regular(f);f.unlink()
    source.rmdir();out.rmdir();run.rmdir();r['cleanup']=not run.exists()
(archive/'host.json').write_text(json.dumps(r,indent=2),encoding='ascii')
print(json.dumps(r,indent=2))
sys.exit(0 if r['pass'] and r['cleanup'] else 3)
