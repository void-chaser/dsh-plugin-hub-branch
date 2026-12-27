"""R15 task 41: offline producer/consumer checks against the pinned local research copy."""
import ast, contextlib, copy, hashlib, io, json, os, re, runpy, shutil, subprocess, sys, tempfile
from pathlib import Path

W = Path(__file__).resolve().parent
B = W / 'r15-tools41-20261223-193850'
M = B.with_suffix('.MANIFEST.sha256')
sha = lambda data: hashlib.sha256(data).hexdigest()
assert sys.flags.isolated and sys.flags.dont_write_bytecode and not B.is_junction()
assert sha(M.read_bytes()) == '6b638c50c429ff2c86d8f8c5a26e50a02c14c52b3ec78a70c83e46e74d5f7283'
files = {}
for row in M.read_text('utf8').splitlines():
    assert re.fullmatch(r'[a-f0-9]{64} [ *][\w./@+-]+', row)
    name = row[66:]
    f = B / name
    assert name not in files and f.resolve() == f and f.resolve().is_relative_to(B)
    assert sha(f.read_bytes()) == row[:64]
    files[name] = row[:64]
assert len(files) == 100 and {p.relative_to(B).as_posix() for p in B.rglob('*') if p.is_file()} == set(files)
wsb = runpy.run_path(str(B / 'wsb-env.py'))
fail = []

def check(name, ok, detail):
    print('MATCH' if ok else 'MISMATCH', name, detail)
    if not ok:
        fail.append(name)


def archive_checks(t, env):
    fixture = B / 'offline/sandbox_archive_fixture.py'
    subprocess.run([sys.executable, '-I', '-B', fixture, t], check=True, stdout=subprocess.DEVNULL, env=env)
    d = t / 'positive-smoke'
    load = lambda name: json.loads((d / (name + '.json')).read_bytes())
    def save(name, data):
        (d / (name + '.json')).write_bytes((json.dumps(data, indent=2) + '\n').encode())
    def verify():
        buf = io.StringIO()
        with contextlib.redirect_stdout(buf):
            rc = wsb['verify_archived_dir'](d)
        result = json.loads(buf.getvalue())
        assert rc == int(not result['ok'])
        return result['reasons']
    assert verify() == []
    mfile = B / 'offline/sandbox_manifest_checks.py'
    lines = mfile.read_text('utf8').splitlines()
    assert lines[87].strip() == 'count = 2294' and 'run_id, challenge' in lines[148]
    data = dict(sha=sha, json=json)
    exec('if True:\n' + '\n'.join(lines[87:149]), data)
    mf, rt, rid = data['runtime_manifest'], data['report'], data['run_id']
    host, meta, res, started = map(load, ['host', 'run-meta', 'result', 'started'])
    for doc in [host, meta, res, started]:
        doc['mode'] = 'runtime'
    host['runtimeZipSha256'] = mf['zipSha256']
    box = t / 'delivery'
    box.mkdir()
    delivery, digest = wsb['write_runtime_delivery'](box)
    save('runtime-delivery', delivery)
    meta['hashes']['runtimeDeliverySha256'] = digest
    for f, key in [('runtime-driver.mjs', 'runtimeDriverSha256'), ('runtime-safety.mjs','runtimeSafetySha256')]:
        raw = (box / f).read_bytes()
        meta['hashes'][key] = sha(raw)
        (d / ('guest-' + f)).write_bytes(raw)
    res['runtime'] = dict(ok=True, driverExitCode=0, extractedFiles=rt['extractedFiles'], extractedBytes=rt['extractedBytes'])
    save('result', res)
    save('run-meta', meta)
    save('started', started)
    save('runtime', rt)
    save('runtime-manifest', mf)
    save('runtime-driver-stdio', dict(schema='r15wsb1-driver-stdio/1', id=rid, exitCode=0, stdoutTail='', stderrTail=''))
    save('network-pre-second-launch', wsb['make_synthetic_isolation'](rid, 'pre-second-launch'))
    out = t / 'guest-output'
    out.mkdir()
    (out / 'echo.bin').write_bytes(b'r15-tools41-synthetic-transfer-blob-not-secret')
    for file in wsb['ALLOWED_OUTPUT_RUNTIME'] - {'echo.bin'}:
        shutil.copyfile(d / file, out / file)
    v = wsb['verify_output_directory'](out, 'runtime', rid, rt['challenge'], host['blobBytes'], host['blobSha256'], mf['zipSha256'], mf, digest)
    assert v['ok'], v['reasons']
    host['verify'] = v
    save('host', host)
    size = (d / 'runtime-manifest.json').stat().st_size
    reasons = verify()
    check('runtime-producer-to-archive', not reasons, (len(mf['fileManifest']), size, reasons))
    # Diagnostic control: add only the reader's expected alias to the synthetic copy.
    host['verify']['runtimeDeliverySummary'] = v['runtimeSummary']['runtimeDeliverySummary']
    save('host', host)
    assert not verify()
    big = d / 'runtime-manifest.json'
    with big.open('ab') as stream:
        stream.truncate(wsb['MAX_RUNTIME_MANIFEST_BYTES'] + 1)
    assert any(x.startswith('archive-unreadable:runtime-manifest.json') for x in verify())
    save('runtime-manifest', mf)
    controls = ast.literal_eval('\n'.join((W / 'wsb1-lead.py').read_text('utf8').splitlines()[31:48]).split('=', 1)[1].strip().replace("'0' * 32", repr('0' * 32)))
    for name, file, path, value in controls[1:]:
        assert file in ['network-initial','network-final','host','started','runtime','result','runtime-driver-stdio']
        original = load(file)
        if not path:
            (d / 'started.json').unlink()
        else:
            obj = target = copy.deepcopy(original)
            keys = path.split('.')
            for key in keys[:-1]:
                target = target[int(key) if key.isdigit() else key]
            target[keys[-1]] = value
            save(file, obj)
        reasons = verify()
        print('control', name, reasons)
        assert reasons
        save(file, original)
    assert not verify()
    print('reader-only-control + oversize +', len(controls)-1, 'negative controls matched')
    for mode in ['none', 'trio']:
        snap = wsb['make_synthetic_isolation'](rid, 'initial', dns_mode=mode)
        assert wsb['verify_isolation_snapshot'](snap, rid, 'initial')[0]
        snap['dns'].update(systemReadOk=False, classification='error', hasRouteToSiteLocalTrio=None)
        print('guest-emitted-flags', mode, wsb['verify_isolation_snapshot'](snap, rid, 'initial'))


JS = r'''
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),req=require('node:module').createRequire;
const K=path.resolve('notifier/kit'), f=path.join(K,'selftest/run-selftest.cjs');
const src=fs.readFileSync(f,'utf8');
const start=src.indexOf('  const nowIso =',src.indexOf('function buildVirtualResultDir('));
const end=src.indexOf('  const obs = opts.observations',start);
const {isoEv,outerRaw,nowIso}=vm.compileFunction(src.slice(start,end)+'return {isoEv,outerRaw,nowIso}', ['sha256Buffer'])(b=>require('node:crypto').createHash('sha256').update(b).digest('hex'));
const {evaluateIsolationGate}=require(K+'/lib/env-and-gate.cjs');
const {parseLiveProbeJson}=require(K+'/lib/live-isolation-probe.cjs');
const gate=liveState=>evaluateIsolationGate(isoEv,{nowMs:Date.parse(nowIso),liveState,fsOps:{lstatSync:()=>({isFile:()=>true,isSymbolicLink:()=>false}),readFileSync:()=>outerRaw}});
const dns=['empty','trio','single','trio-full3'].map(name=>{
 const raw=fs.readFileSync(path.join(process.argv[1],'probe-'+name+'.json'),'utf8');
 const live=parseLiveProbeJson(raw,nowIso), v=gate(live), control=gate({...live,dnsIsolation:JSON.parse(raw).dnsIsolation});
 return {name,parsed:live.dnsIsolation.mode,control:control.ok,ok:v.ok,errors:v.errors};
});
const file=path.resolve('notifier/evidence/r15a4-independent-replay.r15-tools41.cjs');
const base=fs.readFileSync(file,'utf8').split('  review(\'clean-synthetic\'')[0];
const extra=`
 const clean=review('clean-synthetic',()=>{},'control');
 const stale=review('preflight-instead-of-final',(_,obs)=>obs('HIST-03',o=>{const r=o.manualRefresh;const t=o.t0Ms-1000;r.domBeforeCapturedAtMs=t-10;r.clickRequestedAtMs=t;r.pageGet.startTs=t;r.pageGet.endTs=t+1;r.domAfter.capturedAtMs=t+2;}),'lead');
 return [clean,stale].map(x=>[x.name,x.injectionCount,x.internalConsistencyOk,x.passCount,x.formalExit,x.reasons]);}
 return runCase('control',{}).then(reviewCases);`;
vm.compileFunction(base+extra,['require','__dirname'],{filename:file})(req(file),path.dirname(file)).then(manual=>console.log(JSON.stringify({dns,manual}))).catch(e=>{console.error(e);process.exitCode=2});
'''


def notifier_checks(t, env):
    p = t / 'serialized'
    p.mkdir()
    subprocess.run([shutil.which('pwsh'), '-NoProfile', '-NonInteractive', '-File', B/'offline/probe-serialization.ps1', '-OutDir', p], check=True, env=env)
    node = ['D:/Apps/NodeJS/node.exe', '--permission'] + ['--allow-fs-read=' + str(x) for x in (B/'notifier/kit', B/'notifier/evidence/r15a4-independent-replay.r15-tools41.cjs', p)]
    result = json.loads(subprocess.check_output(node+['-e', JS, p], cwd=B, env={x:env[x] for x in ['SYSTEMROOT','WINDIR']}))
    for x in result['dns']:
        expected = x['name'] in ('empty','trio')
        assert x['control'] == expected
        check(x['name'], x['ok'] == expected, x)
    clean, early = result['manual']
    assert clean[2:5] == [True,16,2] and early[1] == 1
    check('refresh-before-send', not early[2] and early[3] < 16, result['manual'])


assert Path('D:/Projects') == W.parents[4]
with tempfile.TemporaryDirectory(prefix='lead41-',dir=W.parents[4]) as tmp:
    env = {x:os.environ[x] for x in ['WINDIR','SYSTEMROOT','PATH','COMSPEC','SystemDrive','ProgramFiles','ProgramFiles(x86)']}
    env.update(TEMP=tmp,TMP=tmp,USERPROFILE=tmp,HOME=tmp,POWERSHELL_TELEMETRY_OPTOUT='1')
    notifier_checks(Path(tmp), env)
    archive_checks(Path(tmp), env)
print('mismatches', fail, 'temporary directory removed', not Path(tmp).exists())
sys.exit(int(bool(fail)))
