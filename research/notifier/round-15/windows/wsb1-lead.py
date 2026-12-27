import contextlib
import hashlib
import io
import json
import pathlib
import runpy
import tempfile


root = pathlib.Path(__file__).resolve().parent / 'wsb1-20261223-1125'
entry = root / 'wsb-env.py'
r = root / 'runs/runtime-3'
sha = lambda data: hashlib.sha256(data).hexdigest()
if sha(entry.read_bytes()) != '9cca8396e4eb346103ad5b7bc19099da2f721ee0be7545e3e0b428d7ac5ef5fd':
    raise SystemExit('WSB1 entry changed')
manifest = (root / 'SHA256SUMS.txt').read_bytes()
if sha(manifest) != 'efc6002222023998107147186a7ad48f403bdf3eea87a3c7cb3c1da4a17dc2af':
    raise SystemExit('WSB1 manifest changed')
files = {}
for line in manifest.decode('utf-8-sig').splitlines():
    name = line[66:].replace('\\', '/')
    if not name.startswith('runs/runtime-3/') or not name.endswith(('.json', '.xml')):
        continue
    f = root / name
    if f.resolve().parent != r or f.is_symlink() or f.stat().st_size > 262144:
        raise SystemExit('invalid source')
    data = f.read_bytes()
    if sha(data) != line[:64].lower():
        raise SystemExit('record changed')
    files[f.name] = data
api = runpy.run_path(str(entry))
changes = [
    ('control', None, '', None),
    ('route-index', 'network-initial', 'routes.0.ifIndex', 999),
    ('input-changed', 'host', 'inputUnchanged', False),
    ('missing-start', 'started', '', None),
    ('stale-runtime', 'runtime', 'id', '0' * 32),
    ('wrong-version', 'runtime', 'versions.dshCli.version', '0.3.0-rc.3'),
    ('input-writable', 'result', 'readonlyInput.writeDenied', False),
    ('old-sentinel', 'result', 'sentinel.previousAbsent', False),
    ('no-click', 'runtime', 'edgePureLoopback.detail.serverPingHits', 0),
    ('first-failed', 'runtime', 'dshFirstLaunch.ok', False),
    ('no-boot', 'runtime', 'dshSecondLaunch.edgeCheck.detail.hasDshBoot', False),
    ('forced-stop', 'runtime', 'dshFirstLaunch.stopInfo.forceKilled', True),
    ('still-listening', 'runtime', 'dshSecondLaunch.portFreed', False),
    ('driver-failed', 'runtime-driver-stdio', 'exitCode', 1),
    ('dns-disagreement', 'network-final', 'net.0.dns', []),
]
unexpected = []
with tempfile.TemporaryDirectory(prefix='wsb1-lead-') as td:
    for label, key, field, value in changes:
        d = pathlib.Path(td) / label
        d.mkdir()
        for name, data in files.items():
            if name == f'{key}.json':
                if not field:
                    continue
                obj = node = json.loads(data)
                *keys, leaf = field.split('.')
                for k in keys:
                    node = node[int(k) if k.isdigit() else k]
                if leaf not in node or node[leaf] == value:
                    raise SystemExit('mutation missed')
                node[leaf] = value
                data = json.dumps(obj).encode()
            (d / name).write_bytes(data)
        stream = io.StringIO()
        with contextlib.redirect_stdout(stream):
            code = api['verify_archived_dir'](d)
        reasons = json.loads(stream.getvalue())['reasons']
        print(label, code, reasons)
        if code != int(label != 'control'):
            unexpected.append(label)
print('unexpected:', len(unexpected), unexpected)
raise SystemExit(int(bool(unexpected)))
