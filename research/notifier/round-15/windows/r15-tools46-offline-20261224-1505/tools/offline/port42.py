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
    fixture_inv = wsb["_fixture_inventory_for_tests"](stage_files, {})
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
        inventory=fixture_inv,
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
    return mf, rt, rid, chal, fixture_inv


def set_dotted(obj, path_str, value):
    keys = path_str.split(".")
    target = obj
    for key in keys[:-1]:
        target = target[int(key) if key.isdigit() else key]
    target[keys[-1]] = value


def _port42_synthetic_settings_evidence(rt, rid, chal, out_dir, archive_dir):
    """Offline fixture only: emit producer-shaped synthetic settings evidence, never real-run evidence."""
    magic = wsb["PNG_MAGIC"]
    action_names = wsb["_SETTINGS_ACTION_SEQUENCE"]
    for which, field in (("first", "dshFirstLaunch"), ("second", "dshSecondLaunch")):
        def state(captured, is_open):
            return {
                "capturedAtMs": captured, "orderClockSource": "node-process.hrtime.bigint", "orderMonotonicMs": captured,
                "urlPath": "/", "documentTitle": "DeepSeek Harness", "hasDshBoot": True,
                "mainRootChildren": 3, "viewport": {"width": 1600, "height": 1000},
                "settingsModalCount": 1 if is_open else 0, "settingsModalPresent": is_open, "settingsModalVisible": is_open,
                "settingsModal": ({
                    "shortcutMarker": "settings", "role": "dialog", "ariaModal": "true", "ariaLabelledbyResolves": True,
                    "visible": True, "geometry": {"x": 640, "y": 440, "width": 900, "height": 640},
                    "navButtonCount": 2, "activeNavCount": 1, "activeNavLabels": ["General"],
                    "headingText": "General", "headingRecognized": True, "closeButtonCount": 1,
                    "closeButton": {"label": "Close", "geometry": {"x": 1500, "y": 150, "width": 28, "height": 28}},
                    "optionsVisibleControlCount": 2, "optionsControlKinds": {"button": 2},
                } if is_open else None),
                "triggerCount": 1, "directSettingsButtonCount": 1, "accountMenuLauncherCount": 0,
                "launcherKind": "direct-settings-button",
                "primaryTrigger": {"tag": "BUTTON", "ariaHaspopup": "dialog", "ariaExpanded": "true" if is_open else "false",
                                   "label": "Settings", "visible": True, "enabled": True,
                                   "geometry": {"x": 30, "y": 760, "width": 120, "height": 40}},
                "visibleMenuCount": 0, "menuItems": [], "menuSettingsItemCount": 0, "menuSettingsItem": None,
                "otherVisibleDialogCount": 0,
            }
        shots = {}
        import struct as _struct
        for index, state_name in enumerate(("before", "open", "after")):
            ihdr = _struct.pack(">IIBBBBB", 1600, 1000, 8, 2, 0, 0, 0)
            data = magic + _struct.pack(">I4s", 13, b"IHDR") + ihdr + _struct.pack(">I", 0) + bytes([index + 1]) * 16
            file_name = f"settings-{which}-{state_name}.png"
            (out_dir / file_name).write_bytes(data)
            shots[state_name] = {"ok": True, "file": file_name, "bytes": len(data), "sha256": sha(data), "width": 1600, "height": 1000}
        before, opened, after = state(1000, False), state(1050, True), state(1090, False)
        times = [1010, 1020, 1030, 1060, 1070, 1080, 1100, 1110, 1120]
        actions = [{"sequence": i + 1, "action": name, "atMs": times[i], "clockSource": "node-Date.now", "orderClockSource": "node-process.hrtime.bigint", "orderMonotonicMs": times[i]} for i, name in enumerate(action_names)]
        actions[0]["capturedAtMs"] = 1000
        actions[3].update({"capturedAtMs": 1050, "satisfied": True, "readError": None})
        actions[6].update({"capturedAtMs": 1090, "satisfied": True, "readError": None})
        actions[8]["ok"] = True
        actions[1].update({"ok": True, "file": f"settings-{which}-before.png"})
        actions[4].update({"ok": True, "file": f"settings-{which}-open.png"})
        actions[7].update({"ok": True, "file": f"settings-{which}-after.png"})
        actions[2].update({"target": "settings-trigger", "method": "cdp-Input.dispatchMouseEvent-real-left-click", "x": 30, "y": 760})
        actions[5].update({"target": "settings-close-button", "method": "cdp-Input.dispatchMouseEvent-real-left-click", "x": 1500, "y": 150})
        dom_file = f"settings-{which}-dom.json"
        dom = {"schema": "r15-settings-dom/1", "id": rid, "challenge": chal, "launch": which, "capturedAtMs": 900,
               "ok": True, "errorCode": None, "errorDetail": None, "states": {"before": before, "open": opened, "after": after},
               "actions": actions, "screenshots": shots,
               "checks": {k: True for k in ("initialPageReady", "opened", "dedicatedVisibleControls", "closedByRealClick", "returnedToPreviousPage", "screenshotsComplete")},
               "domFile": dom_file, "domSha256": None}
        dom_bytes = (json.dumps(dom, indent=2) + "\n").encode("utf-8")
        (out_dir / dom_file).write_bytes(dom_bytes)
        for name in [dom_file] + [shots[s]["file"] for s in ("before", "open", "after")]:
            shutil.copyfile(out_dir / name, archive_dir / name)
        record = copy.deepcopy(dom)
        record["domSha256"] = sha(dom_bytes)
        rt[field]["edgeCheck"]["detail"]["settingsInteraction"] = record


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
            rc = wsb["verify_archived_dir"](d, inventory=fixture_inv)
        result = json.loads(buf.getvalue())
        assert rc == int(not result["ok"])
        return result["reasons"]

    fixture_inv = None
    assert verify() == []
    mf, rt, rid, chal, fixture_inv = build_v2_manifest_and_report(t)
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
    save("runtime-manifest", mf)
    save("runtime-driver-stdio", dict(schema="r15wsb1-driver-stdio/1", id=rid, exitCode=0, stdoutTail="", stderrTail=""))
    save("network-pre-second-launch", wsb["make_synthetic_isolation"](rid, "pre-second-launch"))
    out = t / "guest-output"
    out.mkdir()
    for file in sorted(wsb["ALLOWED_OUTPUT_RUNTIME"] - wsb["SETTINGS_PNG_FILES"] - wsb["SETTINGS_DOM_FILES"] - {"echo.bin", "runtime.json"}):
        shutil.copyfile(d / file, out / file)
    (out / "echo.bin").write_bytes(b"r15-tools41-synthetic-transfer-blob-not-secret")
    _port42_synthetic_settings_evidence(rt, rid, chal, out, d)
    save("runtime", rt)
    shutil.copyfile(d / "runtime.json", out / "runtime.json")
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
    # Offline controls for the same-batch bridge. Archives are temporary fixtures modeled on the
    # real wsb-env run_sandbox_session output; no real sandbox or old evidence is touched.
    node = r"D:\Apps\NodeJS\node.exe"
    bridge = B / "offline/sandbox_to_notifier.cjs"
    rid = "c" * 32
    chal = "d" * 32
    now_ms = 1766509200000
    ts0 = "2025-12-23T17:00:00.000Z"
    ts_mid = "2025-12-23T17:00:30.000Z"
    ts1 = "2025-12-23T17:01:00.000Z"
    ts2 = "2025-12-23T17:02:00.000Z"
    bridge_now_ms = now_ms + 120000
    bridge_env = {"SYSTEMROOT": env["SYSTEMROOT"], "WINDIR": env["WINDIR"]}
    xml = (
        "<Configuration>"
        "<Networking>Disable</Networking><ClipboardRedirection>Disable</ClipboardRedirection>"
        "<PrinterRedirection>Disable</PrinterRedirection><AudioInput>Disable</AudioInput>"
        "<VideoInput>Disable</VideoInput><VGpu>Disable</VGpu><MemoryInMB>4096</MemoryInMB>"
        "</Configuration>"
    ).encode("utf-8")
    controls = []

    def write_json(p: Path, obj):
        p.write_text(json.dumps(obj, indent=2), encoding="utf-8")

    def mutate(ad: Path, name: str, fn):
        p = ad / name
        obj = json.loads(p.read_text(encoding="utf-8"))
        fn(obj)
        write_json(p, obj)

    def build_positive(name: str, mode: str, dns_mode: str) -> Path:
        ad = t / name
        ad.mkdir()
        (ad / "config.xml").write_bytes(xml)
        receipt_bytes = (json.dumps({"schema": "r15-cleanup-receipt/1", "runId": rid, "mode": "auto"}, indent=2) + "\n").encode("utf-8")
        (ad / "cleanup-receipt.json").write_bytes(receipt_bytes)
        write_json(ad / "run-meta.json", {
            "schema": "r15wsb1-run-meta/1", "runId": rid, "challenge": chal, "mode": mode,
            "createdUtc": ts0, "previousSentinelRunId": "0" * 32,
        })
        write_json(ad / "host.json", {
            "schema": "r15wsb1-host/1", "runId": rid, "challenge": chal, "mode": mode,
            "configSha256": sha(xml), "startedUtc": ts0, "endedUtc": ts2,
            "launcherPid": 4321, "launcherExitCode": 0, "clientPidsAfterWait": [],
            "automaticCleanup": True, "cleanupStatus": "auto-cleaned", "inputUnchanged": True,
            "verify": {"ok": True, "reasons": []},
            "scratchCleanup": {"cleaned": True, "reason": "ok", "receiptSha256": sha(receipt_bytes), "receiptMode": "auto"},
            "lateResultObserved": False,
        })
        write_json(ad / "outer-isolation-evidence.json", {
            "schema": "r15-outer-wsb/1", "environmentId": rid, "runId": rid, "challenge": chal, "mode": mode,
            "capturedAt": ts0, "configSha256": sha(xml), "attachedNicCount": 0,
            "hostOnlyOrSharedNatEnabled": False, "hostToGuestNetworkDisabled": True,
            "source": "wsb-env.py:run_sandbox_session:physical-host-pre-launch-observation (temporary offline fixture)",
        })
        write_json(ad / "started.json", {
            "schema": "r15wsb1-started/1", "id": rid, "challenge": chal, "mode": mode,
            "startedUtc": ts0, "guestUser": "WDAGUtilityAccount",
        })
        write_json(ad / "result.json", {
            "schema": "r15wsb1-guest-result/1", "id": rid, "challenge": chal, "mode": mode,
            "startedUtc": ts0, "endedUtc": ts2, "ok": True, "stage": "done",
        })
        if mode == "runtime":
            write_json(ad / "runtime.json", {
                "schema": "r15wsb2-runtime/2", "id": rid, "challenge": chal,
                "startedUtc": ts0, "endedUtc": ts2, "ok": True,
            })
            phases = [("initial", "network-initial.json", ts0), ("pre-second-launch", "network-pre-second-launch.json", ts_mid), ("final", "network-final.json", ts1)]
        else:
            phases = [("initial", "network-initial.json", ts0), ("final", "network-final.json", ts1)]
        for phase, fname, captured in phases:
            snap = wsb["make_synthetic_isolation"](rid, phase, dns_mode=dns_mode)
            snap["capturedAtUtc"] = captured
            assert wsb["verify_isolation_snapshot"](snap, rid, phase)[0]
            write_json(ad / fname, snap)
        return ad

    def run_bridge(ad: Path, extra_args=()):
        cmd = [
            node, "--permission",
            f"--allow-fs-read={B / 'offline'}", f"--allow-fs-read={B / 'notifier/kit'}", f"--allow-fs-read={ad}",
            str(bridge), str(ad), f"--now-ms={bridge_now_ms}", *extra_args,
        ]
        res = subprocess.run(cmd, capture_output=True, text=True, cwd=B, env=bridge_env)
        try:
            out = json.loads(res.stdout)
        except Exception:
            out = None
        return res, out

    def control(name: str, kind: str, ad: Path, expected=(), *, validator_expected=None, extra_args=(), validator_must_pass=False, min_observations=0):
        eval_res, ev = run_bridge(ad, list(extra_args))
        val_res, vv = run_bridge(ad, list(extra_args) + ["--validate-only"])
        ev = ev if isinstance(ev, dict) else {}
        vv = vv if isinstance(vv, dict) else {}
        errors = ev.get("errors", [])
        verrors = vv.get("errors", [])
        if validator_expected is None:
            validator_expected = list(expected)
        missing = [s for s in expected if not any(s in e for e in errors)]
        vmissing = [s for s in validator_expected if not any(s in e for e in verrors)]
        observations = ev.get("observations", [])
        if kind == "positive":
            ok = (eval_res.returncode == 0 and ev.get("ok") is True and not errors
                  and val_res.returncode == 0 and vv.get("ok") is True and not verrors
                  and len(observations) >= min_observations)
        else:
            ok = (eval_res.returncode != 0 and ev.get("ok") is False and not missing and not vmissing)
            if validator_must_pass:
                ok = ok and val_res.returncode == 0 and vv.get("ok") is True
            elif validator_expected:
                ok = ok and val_res.returncode != 0 and vv.get("ok") is False
        payload = {
            "name": name, "kind": kind, "ok": bool(ok), "rc": eval_res.returncode,
            "validatorRc": val_res.returncode, "validatorOk": vv.get("ok"), "evaluateOk": ev.get("ok"),
            "mode": ev.get("mode"), "stage": ev.get("stage"), "observationCount": len(observations),
            "errors": errors, "validatorErrors": verrors, "expected": list(expected),
            "missingExpected": missing, "validatorMissingExpected": vmissing,
        }
        controls.append(payload)
        print("bridge-control " + json.dumps(payload, ensure_ascii=True, sort_keys=True))
        if not ok:
            fail.append(name)

    def fresh(name: str, base: Path | None = None) -> Path:
        dst = t / name
        shutil.copytree(base or t / "sb-runtime-trio", dst)
        return dst

    # Positive controls: original smoke names stay MATCH groups for run-offline; runtime is a
    # machine-readable bridge-control positive plus the summary below.
    for dns_mode in ["none", "trio"]:
        ad = build_positive(f"sb-{dns_mode}", "smoke", dns_mode)
        res, out = run_bridge(ad)
        check(f"same-batch-bridge-{dns_mode}", res.returncode == 0 and isinstance(out, dict) and out["ok"] is True, (out or {}).get("errors"))
    rt = build_positive("sb-runtime-trio", "runtime", "trio")
    control("same-batch-bridge-runtime-trio", "positive", rt, min_observations=3)

    # Preserved legacy negatives (same names/expected errors).
    ad_nofinal = t / "sb-nofinal"
    shutil.copytree(t / "sb-trio", ad_nofinal)
    (ad_nofinal / "network-final.json").unlink()
    res, out = run_bridge(ad_nofinal)
    check("same-batch-reject-missing-final", res.returncode != 0 and any("missing-required-phase:final" in e for e in (out or {}).get("errors", [])), (out or {}).get("errors"))

    ad_badif = t / "sb-badif"
    shutil.copytree(t / "sb-trio", ad_badif)
    s = json.loads((ad_badif / "network-initial.json").read_text(encoding="utf-8"))
    s["routes"][0]["ifIndex"] = 999
    (ad_badif / "network-initial.json").write_text(json.dumps(s), encoding="utf-8")
    res, out = run_bridge(ad_badif)
    check("same-batch-reject-bad-route-ifindex", res.returncode != 0 and not (out or {"ok": True})["ok"], (out or {}).get("errors"))

    ad_badid = t / "sb-badid"
    shutil.copytree(t / "sb-trio", ad_badid)
    s = json.loads((ad_badid / "network-initial.json").read_text(encoding="utf-8"))
    s["id"] = "0" * 32
    (ad_badid / "network-initial.json").write_text(json.dumps(s), encoding="utf-8")
    res, out = run_bridge(ad_badid)
    check("same-batch-reject-wrong-runid", res.returncode != 0 and any("phase-runId-mismatch" in e for e in (out or {}).get("errors", [])), (out or {}).get("errors"))

    # 1. Launcher PID / integer-zero exit code cannot be deleted or replaced by a boolean.
    d = fresh("bridge-neg-launcher-pid-exit-deleted")
    mutate(d, "host.json", lambda h: (h.pop("launcherPid"), h.pop("launcherExitCode")))
    control("bridge-neg-launcher-pid-exit-deleted", "negative", d, ["host-launcher-pid-missing-or-invalid", "host-launcher-exit-not-zero-integer"])
    d = fresh("bridge-neg-launcher-exit-false")
    mutate(d, "host.json", lambda h: h.__setitem__("launcherExitCode", False))
    control("bridge-neg-launcher-exit-false", "negative", d, ["host-launcher-exit-not-zero-integer"])

    # 2. Observation time is explicit and ordered; no meta.createdUtc fallback, no skipping missing time.
    d = fresh("bridge-neg-final-time-deleted")
    mutate(d, "network-final.json", lambda s: s.pop("capturedAtUtc"))
    control("bridge-neg-final-time-deleted", "negative", d, ["phase-capturedAt-missing:final"], validator_expected=[], validator_must_pass=True)
    d = fresh("bridge-neg-initial-time-deleted")
    mutate(d, "network-initial.json", lambda s: s.pop("capturedAtUtc"))
    control("bridge-neg-initial-time-deleted", "negative", d, ["phase-capturedAt-missing:initial"], validator_expected=[], validator_must_pass=True)
    d = fresh("bridge-neg-final-time-invalid")
    mutate(d, "network-final.json", lambda s: s.__setitem__("capturedAtUtc", "2025-12-23 17:01:00"))
    control("bridge-neg-final-time-invalid", "negative", d, ["phase-capturedAt-invalid:final"], validator_expected=[], validator_must_pass=True)
    d = fresh("bridge-neg-final-time-before-predecessor")
    mutate(d, "network-pre-second-launch.json", lambda s: s.__setitem__("capturedAtUtc", "2025-12-23T17:01:30.000Z"))
    control("bridge-neg-final-time-before-predecessor", "negative", d, ["phase-time-out-of-order:final"], validator_expected=[], validator_must_pass=True)
    d = fresh("bridge-neg-final-observed-after-guest-finished")
    mutate(d, "network-final.json", lambda s: s.__setitem__("capturedAtUtc", "2025-12-23T17:02:30.000Z"))
    control("bridge-neg-final-observed-after-guest-finished", "negative", d, ["final-observed-after-guest-finished"], validator_expected=[], validator_must_pass=True)
    d = fresh("bridge-neg-outer-time-deleted")
    mutate(d, "outer-isolation-evidence.json", lambda o: o.pop("capturedAt"))
    control("bridge-neg-outer-time-deleted", "negative", d, ["outer-capturedAt-missing"])
    d = fresh("bridge-neg-host-started-time-deleted")
    mutate(d, "host.json", lambda h: h.pop("startedUtc"))
    control("bridge-neg-host-started-time-deleted", "negative", d, ["host-startedUtc-missing"])
    d = fresh("bridge-neg-outer-evidence-stale")
    mutate(d, "outer-isolation-evidence.json", lambda o: o.__setitem__("capturedAt", "2025-12-23T10:00:00.000Z"))
    control("bridge-neg-outer-evidence-stale", "negative", d, ["outer-capturedAt-stale"])
    d = fresh("bridge-neg-outer-time-after-host-ended")
    mutate(d, "outer-isolation-evidence.json", lambda o: o.__setitem__("capturedAt", "2025-12-23T17:03:00.000Z"))
    control("bridge-neg-outer-time-after-host-ended", "negative", d, ["outer-capturedAt-after-host-ended"])

    # 3. Challenge must bind host/meta/outer and the same-batch guest originals or trusted expectation.
    new_chal = "e" * 32
    d = fresh("bridge-neg-host-meta-challenge-swapped")
    mutate(d, "host.json", lambda h: h.__setitem__("challenge", new_chal))
    mutate(d, "run-meta.json", lambda m: m.__setitem__("challenge", new_chal))
    control("bridge-neg-host-meta-challenge-swapped", "negative", d, [
        "outer-challenge-binding-mismatch", "guest-started-challenge-mismatch", "guest-result-challenge-mismatch", "guest-runtime-challenge-mismatch",
    ])
    d = fresh("bridge-neg-challenge-all-rewritten-guest-original")
    for fname in ["host.json", "run-meta.json", "outer-isolation-evidence.json"]:
        mutate(d, fname, lambda o: o.__setitem__("challenge", new_chal))
    control("bridge-neg-challenge-all-rewritten-guest-original", "negative", d, [
        "expected-challenge-mismatch", "guest-started-challenge-mismatch", "guest-result-challenge-mismatch", "guest-runtime-challenge-mismatch",
    ], extra_args=[f"--expect-challenge={chal}"])
    d = fresh("bridge-neg-runtime-guest-challenge-mismatch")
    mutate(d, "runtime.json", lambda r: r.__setitem__("challenge", new_chal))
    control("bridge-neg-runtime-guest-challenge-mismatch", "negative", d, ["guest-runtime-challenge-mismatch"])
    d = fresh("bridge-neg-expected-challenge-mismatch")
    control("bridge-neg-expected-challenge-mismatch", "negative", d, ["expected-challenge-mismatch"], extra_args=[f"--expect-challenge={'f' * 32}"])
    d = fresh("bridge-neg-expected-runid-mismatch")
    control("bridge-neg-expected-runid-mismatch", "negative", d, ["expected-runId-mismatch"], extra_args=[f"--expect-run-id={new_chal}"])

    # 4. Mode is a closed enum checked at the outer stage.
    d = fresh("bridge-neg-mode-unknown")
    mutate(d, "host.json", lambda h: h.__setitem__("mode", "unknown-mode"))
    mutate(d, "run-meta.json", lambda m: m.__setitem__("mode", "unknown-mode"))
    control("bridge-neg-mode-unknown", "negative", d, ["meta-mode-invalid", "host-mode-invalid"])

    # 5. Host-recorded input immutability and execution/cleanup facts are enforced.
    d = fresh("bridge-neg-inputUnchanged-false")
    mutate(d, "host.json", lambda h: h.__setitem__("inputUnchanged", False))
    control("bridge-neg-inputUnchanged-false", "negative", d, ["host-inputUnchanged-not-true"])
    d = fresh("bridge-neg-host-verify-not-ok")
    mutate(d, "host.json", lambda h: h["verify"].__setitem__("ok", False))
    control("bridge-neg-host-verify-not-ok", "negative", d, ["host-verify-not-ok"])
    d = fresh("bridge-neg-host-automatic-cleanup-false")
    mutate(d, "host.json", lambda h: h.__setitem__("automaticCleanup", False))
    control("bridge-neg-host-automatic-cleanup-false", "negative", d, ["host-automaticCleanup-not-true"])
    d = fresh("bridge-neg-host-scratch-cleanup-failed")
    mutate(d, "host.json", lambda h: h["scratchCleanup"].update(cleaned=False, reason="failed"))
    control("bridge-neg-host-scratch-cleanup-failed", "negative", d, ["host-scratchCleanup-invalid"])
    d = fresh("bridge-neg-host-cleanup-receipt-mode-manual")
    mutate(d, "host.json", lambda h: h["scratchCleanup"].__setitem__("receiptMode", "manual"))
    control("bridge-neg-host-cleanup-receipt-mode-manual", "negative", d, ["host-scratchCleanup-receiptMode-not-auto"])

    # Missing/forged outer evidence and broken cross-file bindings are rejected, never synthesized.
    d = fresh("bridge-neg-outer-evidence-deleted")
    (d / "outer-isolation-evidence.json").unlink()
    control("bridge-neg-outer-evidence-deleted", "negative", d, ["outer-evidence-missing-or-invalid"])
    d = fresh("bridge-neg-outer-schema-forged")
    mutate(d, "outer-isolation-evidence.json", lambda o: o.__setitem__("schema", "synthetic-derived"))
    control("bridge-neg-outer-schema-forged", "negative", d, ["outer-schema-invalid"])
    d = fresh("bridge-neg-outer-source-missing")
    mutate(d, "outer-isolation-evidence.json", lambda o: o.pop("source"))
    control("bridge-neg-outer-source-missing", "negative", d, ["outer-source-invalid"])
    d = fresh("bridge-neg-config-xml-tampered-after-outer")
    (d / "config.xml").write_bytes(xml + b"\n")
    control("bridge-neg-config-xml-tampered-after-outer", "negative", d, ["config-xml-sha256-mismatch", "outer-config-sha256-mismatch"])
    d = fresh("bridge-neg-guest-started-deleted")
    (d / "started.json").unlink()
    control("bridge-neg-guest-started-deleted", "negative", d, ["guest-started-missing-or-invalid"])

    passed = sum(1 for c in controls if c["ok"])
    print("bridge-control-summary " + json.dumps({"total": len(controls), "passed": passed, "failed": len(controls) - passed}, sort_keys=True))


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
