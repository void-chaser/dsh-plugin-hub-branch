"""R15 task 44: offline producer/consumer contract checks against the new batch copy."""
import contextlib
import copy
import hashlib
import io
import json
import os
import runpy
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

B = Path(__file__).resolve().parents[1]
PROJECTS = Path(r"D:\Projects")
sha = lambda data: hashlib.sha256(data).hexdigest()
assert sys.flags.isolated and sys.flags.dont_write_bytecode and not B.is_junction()
wsb = runpy.run_path(str(B / "wsb-env.py"))
fail = []


def check(name, ok, detail):
    print("MATCH" if ok else "MISMATCH", name, detail)
    if not ok:
        fail.append(name)


def build_v2_manifest_and_report(scratch: Path):
    fake_tree = scratch / "_port44_fake_desktop"
    if fake_tree.exists():
        shutil.rmtree(fake_tree)
    stage_files = {
        "DeepSeek Harness.exe": b"MZ-fake",
        "version": b"0.3.0-rc.5\n",
        "resources/app.asar": b"asar-fake",
        "resources/runtime/primary-runtime/dependencies/node/bin/node.exe": b"MZ-node",
        "resources/runtime/primary-runtime/dependencies/pnpm/bin/pnpm.mjs": b"export {};\n",
        "resources/runtime/primary-runtime/runtime.json": b"{}",
        "resources/app.asar.unpacked/dsh/node_modules/koffi/bin/win32-x64/a.dll": b"MZ-dll",
    }
    for rel, body in stage_files.items():
        fp = fake_tree / rel
        fp.parent.mkdir(parents=True, exist_ok=True)
        fp.write_bytes(body)
    mf = wsb["stage_runtime_zip"](
        {
            "runtimeSources": {
                "dshDesktopDir": str(fake_tree),
                "expectedDshVersion": "0.3.0-rc.5",
                "expectedNodeVersion": "24.22.3",
                "expectedPnpmVersion": "11.28.5",
            }
        },
        scratch / "_port44_stage.zip",
        scratch / "_port44_synth.tgz",
    )
    rid = "a1" * 16
    chal = "b2" * 16
    nonce = "1" * 32

    def stop(label, pid):
        return {
            "schema": "r15wsb2-stop/3",
            "label": label,
            "pid": pid,
            "requestedAtMs": 100,
            "finishedAtMs": 200,
            "exitObservedAtMs": 150,
            "attempts": [{"kind": "official-runprofile-shutdown-request", "requestWritten": True, "exited": True}],
            "exitObserved": True,
            "aliveAfter": False,
            "forceKilled": False,
            "signalCode": None,
            "exitCode": 0,
            "expectedNonce": nonce,
            "completionEvidence": {
                "schema": "r15-official-runprofile-dispose/1",
                "kind": "official-runprofile-shutdown-await-resolved",
                "source": "official-runprofile-returned-shutdown-handle",
                "desktopVersion": "0.3.0-rc.5",
                "nonce": nonce,
                "startedAtMs": 90,
                "requestSeenAtMs": 110,
                "observedAtMs": 130,
                "receiptWrittenAtMs": 140,
                "outcome": "resolved",
                "shutdownCode": 0,
                "disposeRejected": False,
                "forcedExit": False,
                "pid": pid,
            },
        }

    def launch(which, pid):
        edge = {
            "ok": True,
            "browserSandboxPreserved": True,
            "onlyLoopbackCdp": True,
            "cdpHost": "127.0.0.1",
            "cdpListeners": [{"localAddress": "127.0.0.1"}],
            "nonLoopbackRequests": [],
            "cdpPortFreed": True,
            "detail": {"hasDshBoot": True, "html200": True, "js200Count": 1, "textLen": 128, "rootChildren": 1, "scriptCount": 1},
        }
        return {
            "label": which,
            "ok": True,
            "ready": True,
            "tokenUrlObserved": True,
            "readyMs": 25,
            "httpRootStatus": 401,
            "listeners": [{"localAddress": "127.0.0.1", "owningProcess": pid}],
            "onlyLoopbackListen": True,
            "portFreed": True,
            "error": None,
            "attemptedExternalHosts": [],
            "stopInfo": stop("dsh-" + which + "-launch", pid),
            "edgeCheck": edge,
            "releaseCheck": {"proven": True, "reason": "official-runprofile-shutdown-resolved-before-exit"},
        }

    rt = {
        "schema": "r15wsb2-runtime/2",
        "id": rid,
        "challenge": chal,
        "ok": True,
        "error": None,
        "residualProcesses": [],
        "zipSha256": mf["zipSha256"],
        "extractedFiles": mf["totalFiles"],
        "extractedBytes": mf["totalBytes"],
        "fileManifestCheck": {"ok": True, "exactMemberSet": True, "checkedFiles": mf["totalFiles"], "checkedBytes": mf["totalBytes"]},
        "keyBinaryChecks": {k: {"exists": True, "match": True, "sha256": v} for k, v in mf["keyBinarySha256"].items()},
        "versions": {
            "dshCli": {"exitCode": 0, "version": "0.3.0-rc.5"},
            "bundledNode": {"exitCode": 0, "version": "v24.22.3"},
            "bundledPnpm": {"exitCode": 0, "version": "11.28.5"},
        },
        "pnpmSyntheticOffline": {"ok": True, "exitCode": 0, "installedOk": True},
        "edgePureLoopback": {
            "ok": True,
            "browserSandboxPreserved": True,
            "onlyLoopbackCdp": True,
            "cdpHost": "127.0.0.1",
            "cdpListeners": [{"localAddress": "127.0.0.1"}],
            "nonLoopbackRequests": [],
            "cdpPortFreed": True,
            "detail": {"pageNonceMatched": True, "replyNonceMatched": True, "serverPingHits": 1},
        },
        "dshFirstLaunch": launch("first", 4101),
        "dshSecondLaunch": launch("second", 4102),
        "secondLaunchDecision": {"allowed": True, "actualInvocations": 1, "reason": "first-release-proven-and-isolation-ok"},
        "launchInvocations": ["first", "second"],
        "isolationBeforeSecondLaunch": {"ok": True, "exitCode": 0, "reportFile": "network-pre-second-launch.json"},
    }
    return mf, rt, rid, chal


def set_dotted(obj, path_str, value):
    keys = path_str.split(".")
    target = obj
    for key in keys[:-1]:
        target = target[int(key) if key.isdigit() else key]
    target[keys[-1]] = value


def archive_checks(t: Path, env: dict):
    fixture = B / "offline/sandbox_archive_fixture.py"
    subprocess.run([sys.executable, "-I", "-B", str(fixture), str(t)], check=True, stdout=subprocess.DEVNULL, env=env)
    d = t / "positive-smoke"
    load = lambda name: json.loads((d / (name + ".json")).read_bytes())

    def save(name, data):
        (d / (name + ".json")).write_bytes((json.dumps(data, indent=2) + "\n").encode())

    def verify():
        buf = io.StringIO()
        with contextlib.redirect_stdout(buf):
            rc = wsb["verify_archived_dir"](d)
        result = json.loads(buf.getvalue())
        assert rc == int(not result["ok"])
        return result["reasons"]

    assert verify() == []
    mf, rt, rid, chal = build_v2_manifest_and_report(t)
    host, meta, res, started = map(load, ["host", "run-meta", "result", "started"])
    for doc in [host, meta, res, started]:
        doc["mode"] = "runtime"
    host["runtimeZipSha256"] = mf["zipSha256"]
    box = t / "delivery"
    box.mkdir()
    delivery, digest = wsb["write_runtime_delivery"](box)
    save("runtime-delivery", delivery)
    meta["hashes"]["runtimeDeliverySha256"] = digest
    for f, key in [("runtime-driver.mjs", "runtimeDriverSha256"), ("runtime-safety.mjs", "runtimeSafetySha256")]:
        raw = (box / f).read_bytes()
        meta["hashes"][key] = sha(raw)
        (d / ("guest-" + f)).write_bytes(raw)
    res["runtime"] = dict(ok=True, driverExitCode=0, extractedFiles=rt["extractedFiles"], extractedBytes=rt["extractedBytes"])
    save("result", res)
    save("run-meta", meta)
    save("started", started)
    save("runtime", rt)
    save("runtime-manifest", mf)
    save("runtime-driver-stdio", dict(schema="r15wsb1-driver-stdio/1", id=rid, exitCode=0, stdoutTail="", stderrTail=""))
    save("network-pre-second-launch", wsb["make_synthetic_isolation"](rid, "pre-second-launch"))
    out = t / "guest-output"
    out.mkdir()
    (out / "echo.bin").write_bytes(b"r15-tools41-synthetic-transfer-blob-not-secret")
    for file in wsb["ALLOWED_OUTPUT_RUNTIME"] - wsb["SETTINGS_PNG_FILES"] - {"echo.bin"}:
        shutil.copyfile(d / file, out / file)
    v = wsb["verify_output_directory"](out, "runtime", rid, chal, host["blobBytes"], host["blobSha256"], mf["zipSha256"], mf, digest)
    assert v["ok"], v["reasons"]
    host["verify"] = v
    save("host", host)
    size = (d / "runtime-manifest.json").stat().st_size
    reasons = verify()
    check("runtime-producer-to-archive", not reasons, (len(mf["fileManifest"]), size, reasons))

    # Oversize manifest control
    big = d / "runtime-manifest.json"
    with big.open("ab") as stream:
        stream.truncate(wsb["MAX_RUNTIME_MANIFEST_BYTES"] + 1)
    assert any(x.startswith("archive-unreadable:runtime-manifest.json") for x in verify())
    save("runtime-manifest", mf)

    # 14 independent reader negative controls (self-contained, no external script slicing)
    controls = [
        ("missing-started", "started", "", None),
        ("wrong-init-runid", "network-initial", "id", "0" * 32),
        ("wrong-final-phase", "network-final", "phase", "initial"),
        ("host-input-changed", "host", "inputUnchanged", False),
        ("host-cleanup-false", "host", "automaticCleanup", False),
        ("host-client-pid-leftover", "host", "clientPidsAfterWait", [{"pid": 999}]),
        ("host-late-result", "host", "lateResultObserved", True),
        ("result-not-ok", "result", "ok", False),
        ("driver-nonzero-exit", "runtime-driver-stdio", "exitCode", 1),
        ("runtime-wrong-zip-sha", "runtime", "zipSha256", "0" * 64),
        ("runtime-different-valid-nonce", "runtime", "dshFirstLaunch.stopInfo.completionEvidence.nonce", "2" * 32),
        ("runtime-bool-false-shutdown-code", "runtime", "dshFirstLaunch.stopInfo.completionEvidence.shutdownCode", False),
        ("runtime-empty-attempts", "runtime", "dshFirstLaunch.stopInfo.attempts", []),
        ("runtime-rc4-version-mismatch", "runtime", "dshFirstLaunch.stopInfo.completionEvidence.desktopVersion", "0.3.0-rc.4"),
    ]
    for name, file, path_str, value in controls:
        original = load(file)
        if not path_str:
            (d / "started.json").unlink()
        else:
            obj = copy.deepcopy(original)
            set_dotted(obj, path_str, value)
            save(file, obj)
        r = verify()
        print("control", name, r)
        assert r, f"Expected rejection for control {name}"
        save(file, original)
    assert not verify()
    print("reader-only-control + oversize +", len(controls), "negative controls matched")

    for mode in ["none", "trio"]:
        snap = wsb["make_synthetic_isolation"](rid, "initial", dns_mode=mode)
        assert wsb["verify_isolation_snapshot"](snap, rid, "initial")[0]
        snap["dns"].update(systemReadOk=False, classification="error", hasRouteToSiteLocalTrio=None)
        print("guest-emitted-flags", mode, wsb["verify_isolation_snapshot"](snap, rid, "initial"))


def same_batch_bridge_checks(t: Path, env: dict):
    # Create a real same-batch archive copy for empty DNS and trio DNS and test sandbox_to_notifier.cjs
    for mode in ["none", "trio"]:
        ad = t / f"sb-{mode}"
        ad.mkdir()
        rid = "c" * 32
        chal = "d" * 32
        now_ms = 1766509200000
        ts0 = "2025-12-23T17:00:00.000Z"
        ts1 = "2025-12-23T17:01:00.000Z"
        xml = (
            "<Configuration>"
            "<Networking>Disable</Networking><ClipboardRedirection>Disable</ClipboardRedirection>"
            "<PrinterRedirection>Disable</PrinterRedirection><AudioInput>Disable</AudioInput>"
            "<VideoInput>Disable</VideoInput><VGpu>Disable</VGpu><MemoryInMB>4096</MemoryInMB>"
            "</Configuration>"
        ).encode("utf-8")
        (ad / "config.xml").write_bytes(xml)
        (ad / "run-meta.json").write_text(json.dumps({"schema": "r15wsb1-run-meta/1", "runId": rid, "challenge": chal, "mode": "smoke", "createdUtc": ts0}), encoding="utf-8")
        (ad / "host.json").write_text(json.dumps({"schema": "r15wsb1-host/1", "runId": rid, "challenge": chal, "mode": "smoke", "configSha256": sha(xml), "startedUtc": ts0}), encoding="utf-8")
        s_init = wsb["make_synthetic_isolation"](rid, "initial", dns_mode=mode)
        s_init["capturedAtUtc"] = ts0
        s_final = wsb["make_synthetic_isolation"](rid, "final", dns_mode=mode)
        s_final["capturedAtUtc"] = ts1
        (ad / "network-initial.json").write_text(json.dumps(s_init), encoding="utf-8")
        (ad / "network-final.json").write_text(json.dumps(s_final), encoding="utf-8")
        node_cmd = [
            r"D:\Apps\NodeJS\node.exe",
            "--permission",
            f"--allow-fs-read={B / 'offline'}",
            f"--allow-fs-read={B / 'notifier/kit'}",
            f"--allow-fs-read={ad}",
            str(B / "offline/sandbox_to_notifier.cjs"),
            str(ad),
            f"--now-ms={now_ms + 120000}",
        ]
        res = subprocess.run(node_cmd, capture_output=True, text=True, cwd=B, env={"SYSTEMROOT": env["SYSTEMROOT"], "WINDIR": env["WINDIR"]})
        out = json.loads(res.stdout)
        check(f"same-batch-bridge-{mode}", res.returncode == 0 and out["ok"] is True, out.get("errors"))

    # Negative: missing final frame MUST fail whole batch
    ad_nofinal = t / "sb-nofinal"
    shutil.copytree(t / "sb-trio", ad_nofinal)
    (ad_nofinal / "network-final.json").unlink()
    res = subprocess.run([
        r"D:\Apps\NodeJS\node.exe", "--permission",
        f"--allow-fs-read={B / 'offline'}", f"--allow-fs-read={B / 'notifier/kit'}", f"--allow-fs-read={ad_nofinal}",
        str(B / "offline/sandbox_to_notifier.cjs"), str(ad_nofinal), f"--now-ms={1766509200000 + 120000}"
    ], capture_output=True, text=True, cwd=B, env={"SYSTEMROOT": env["SYSTEMROOT"], "WINDIR": env["WINDIR"]})
    out = json.loads(res.stdout)
    check("same-batch-reject-missing-final", res.returncode != 0 and any("missing-required-phase:final" in e for e in out.get("errors", [])), out.get("errors"))

    # Negative: wrong route ifIndex even with isLoopbackIf=true MUST fail
    ad_badif = t / "sb-badif"
    shutil.copytree(t / "sb-trio", ad_badif)
    s = json.loads((ad_badif / "network-initial.json").read_text(encoding="utf-8"))
    s["routes"][0]["ifIndex"] = 999
    (ad_badif / "network-initial.json").write_text(json.dumps(s), encoding="utf-8")
    res = subprocess.run([
        r"D:\Apps\NodeJS\node.exe", "--permission",
        f"--allow-fs-read={B / 'offline'}", f"--allow-fs-read={B / 'notifier/kit'}", f"--allow-fs-read={ad_badif}",
        str(B / "offline/sandbox_to_notifier.cjs"), str(ad_badif), f"--now-ms={1766509200000 + 120000}"
    ], capture_output=True, text=True, cwd=B, env={"SYSTEMROOT": env["SYSTEMROOT"], "WINDIR": env["WINDIR"]})
    out = json.loads(res.stdout)
    check("same-batch-reject-bad-route-ifindex", res.returncode != 0 and not out["ok"], out.get("errors"))

    # Negative: wrong runId in initial snapshot MUST fail
    ad_badid = t / "sb-badid"
    shutil.copytree(t / "sb-trio", ad_badid)
    s = json.loads((ad_badid / "network-initial.json").read_text(encoding="utf-8"))
    s["id"] = "0" * 32
    (ad_badid / "network-initial.json").write_text(json.dumps(s), encoding="utf-8")
    res = subprocess.run([
        r"D:\Apps\NodeJS\node.exe", "--permission",
        f"--allow-fs-read={B / 'offline'}", f"--allow-fs-read={B / 'notifier/kit'}", f"--allow-fs-read={ad_badid}",
        str(B / "offline/sandbox_to_notifier.cjs"), str(ad_badid), f"--now-ms={1766509200000 + 120000}"
    ], capture_output=True, text=True, cwd=B, env={"SYSTEMROOT": env["SYSTEMROOT"], "WINDIR": env["WINDIR"]})
    out = json.loads(res.stdout)
    check("same-batch-reject-wrong-runid", res.returncode != 0 and any("phase-runId-mismatch" in e for e in out.get("errors", [])), out.get("errors"))


JS = r"""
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
 const emptyGetDom=review('empty-get-and-dom-after',(_,obs)=>obs('HIST-03',o=>{o.manualRefresh.pageGet.recordsSnapshot=[];o.manualRefresh.pageGet.recordCount=0;o.manualRefresh.domAfter.texts=[];}),'lead');
 return [clean,stale,emptyGetDom].map(x=>[x.name,x.injectionCount,x.internalConsistencyOk,x.passCount,x.formalExit,x.reasons]);}
 return runCase('control',{}).then(reviewCases);`;
vm.compileFunction(base+extra,['require','__dirname'],{filename:file})(req(file),path.dirname(file)).then(manual=>console.log(JSON.stringify({dns,manual}))).catch(e=>{console.error(e);process.exitCode=2});
"""


def notifier_checks(t: Path, env: dict):
    p = t / "serialized"
    p.mkdir()
    subprocess.run([shutil.which("pwsh") or "pwsh", "-NoProfile", "-NonInteractive", "-File", str(B / "offline/probe-serialization.ps1"), "-OutDir", str(p)], check=True, env=env)
    node = [r"D:\Apps\NodeJS\node.exe", "--permission"] + [
        "--allow-fs-read=" + str(x)
        for x in (B / "notifier/kit", B / "notifier/evidence/r15a4-independent-replay.r15-tools41.cjs", p)
    ]
    result = json.loads(subprocess.check_output(node + ["-e", JS, str(p)], cwd=B, env={x: env[x] for x in ["SYSTEMROOT", "WINDIR"]}))
    for x in result["dns"]:
        expected = x["name"] in ("empty", "trio")
        assert x["control"] == expected
        check(x["name"], x["ok"] == expected, x)
    clean, early, empty_get = result["manual"]
    assert clean[2:5] == [True, 16, 2] and early[1] == 1 and empty_get[1] == 1
    check("refresh-before-send", not early[2] and early[3] < 16, early)
    check("refresh-empty-get-and-dom-after", not empty_get[2] and empty_get[3] < 16, empty_get)


with tempfile.TemporaryDirectory(prefix="port44-", dir=PROJECTS) as tmp:
    env = {x: os.environ[x] for x in ["WINDIR", "SYSTEMROOT", "PATH", "COMSPEC", "SystemDrive", "ProgramFiles", "ProgramFiles(x86)"]}
    env.update(TEMP=tmp, TMP=tmp, USERPROFILE=tmp, HOME=tmp, POWERSHELL_TELEMETRY_OPTOUT="1")
    notifier_checks(Path(tmp), env)
    archive_checks(Path(tmp), env)
    same_batch_bridge_checks(Path(tmp), env)
print("mismatches", fail, "temporary directory removed", not Path(tmp).exists())
sys.exit(int(bool(fail)))
