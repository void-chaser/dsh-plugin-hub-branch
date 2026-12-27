import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tarfile
import tempfile

here = Path(__file__).resolve().parent
hub = here.parents[5]
r14 = hub / 'research/notifier/round-14/windows/r14n-20261221-2303'
package = hub / 'worktrees/r14-notifier-b3/packages/dsh-notifier'
entry = package / 'lib/index.js'
archive = r14 / 'artifacts/wingsky-1-dsh-notifier-0.2.13.tgz'
probe = here / 'sessions.mjs'


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


hashes = {'archive': digest(archive), 'lib/index.js': digest(entry),
          'r9-to-abb3.patch': digest(r14 / 'patches/r9-to-abb3.patch')}
if hashes != {
    'archive': 'd4a0357c120c01e4447478aafc4dc4ab0ae731baf4b5500db3c7b30e27460e87',
    'lib/index.js': '39ebc3b8a37924f895c83a55dd318db5a3d56a04aa539d91be48284c0b1ff0e4',
    'r9-to-abb3.patch': '9d068e4cc8a035a4b84f3d2c18494a643b2c8de45e0c428608766454d89f32b0',
}:
    sys.exit('R14 provenance mismatch')
with tarfile.open(archive, 'r:gz') as tar:
    member = tar.getmember('package/lib/index.js')
    if not member.isfile() or tar.extractfile(member).read() != entry.read_bytes():
        sys.exit('R14 product entry mismatch')

with tempfile.TemporaryDirectory(prefix='offline-', dir=here) as isolated:
    env = dict(DSH_HOME=isolated, TEMP=isolated, TMP=isolated, USERPROFILE=isolated,
               HOME=isolated, SystemRoot=os.environ['SystemRoot'])
    cmd = [r'D:\Apps\NodeJS\node.exe', '--permission', '--no-global-search-paths',
           *(f'--allow-fs-read={path}' for path in (entry, entry.parent / 'package.json', package / 'package.json', probe, isolated)),
           f'--allow-fs-write={isolated}', str(probe), str(entry)]
    race = '--read-race' in sys.argv[1:]
    if race:
        cmd.append('--read-race')
    process = subprocess.run(cmd, env=env, cwd=isolated, timeout=15, stdout=subprocess.PIPE)
    if process.returncode and not process.stdout:
        sys.exit(process.returncode)
    report = json.loads(process.stdout)
report.update(sha256=hashes, nodeExit=process.returncode, runtimeRemoved=not Path(isolated).exists())
output = json.dumps(report, ensure_ascii=True, indent=2) + '\n'
if '--record' in sys.argv[1:]:
    with (here / ('read-race.json' if race else 'evidence.json')).open('x', encoding='utf-8', newline='\n') as target:
        target.write(output)
print(output, end='')
sys.exit(process.returncode)
