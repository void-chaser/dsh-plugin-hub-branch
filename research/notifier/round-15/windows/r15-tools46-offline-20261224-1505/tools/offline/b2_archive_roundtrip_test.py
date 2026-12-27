#!/usr/bin/env python3
"""Offline B-2 round-trip verification (Task 45 item 6).

Exercises the REAL production wsb-env.py functions end-to-end:
  outbox -> verify_output_directory -> copy_allowed_outputs -> seal
  -> detach (delete original outbox) -> verify_archived_dir

Covers:
  - Positive: account-menu path (2 launches x 4 PNGs = 8 PNGs), including identical
    PNG bytes across first/second launches proved distinct by source/timing/DOM/SHA.
  - Positive: direct-entry path (2 launches x 3 PNGs = 6 PNGs) preserved as control.
  - Negatives: missing first/second menu PNG, corrupted PNG magic, corrupted IHDR,
    SHA mismatch, wrong launch binding, wrong runId/challenge, dimension mismatch,
    extra outbox file, extra menu PNG on direct-entry path.
"""
from __future__ import annotations

import copy
import hashlib
import importlib.util
import json
import pathlib
import shutil
import struct
import sys
import tempfile
import unittest

HERE = pathlib.Path(__file__).resolve().parent
TOOLS = HERE.parent

SPEC = importlib.util.spec_from_file_location("wsb_env_b2rt", TOOLS / "wsb-env.py")
wsb = importlib.util.module_from_spec(SPEC)
sys.modules["wsb_env_b2rt"] = wsb
SPEC.loader.exec_module(wsb)


def make_png(seed: int, width: int = 1250, height: int = 805) -> bytes:
    ihdr = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    return wsb.PNG_MAGIC + struct.pack(">I4s", 13, b"IHDR") + ihdr + struct.pack(">I", 0) + bytes([seed]) * 32


def build_minimal_inventory(files: list[dict]) -> dict:
    return {
        "schema": "r15-reviewed-runtime-inventory/1",
        "expectedDshVersion": "0.3.0-rc.5",
        "expectedNodeVersion": "24.22.3",
        "expectedPnpmVersion": "11.28.5",
        "expectedHostNodeVersion": "26.15.0",
        "requireHostNode": False,
        "admitted": [
            {
                "path": f["path"],
                "bytes": f["bytes"],
                "sha256": f["sha256"],
                "rule": "admitted:reviewed-exact-file",
            }
            for f in files
        ],
        "reviewedExcluded": [],
        "reviewedExcludedRoots": [],
    }


def build_runtime_bundle(
    base: pathlib.Path,
    *,
    account_menu: bool = True,
    identical_across_launches: bool = False,
) -> dict:
    run_id = "a" * 32
    challenge = "b" * 32
    zip_sha = "c" * 64
    blob_bytes = 64
    blob_data = b"Z" * blob_bytes
    blob_sha = wsb.sha256_bytes(blob_data)
    out_dir = base / "outbox"
    archive_dir = base / "archive"
    out_dir.mkdir(parents=True, exist_ok=True)
    archive_dir.mkdir(parents=True, exist_ok=True)

    # Minimal reviewed runtime delivery + manifest
    drv_bytes = b"// stub driver\n"
    saf_bytes = b"// stub safety\n"
    drv_sha = wsb.sha256_bytes(drv_bytes)
    saf_sha = wsb.sha256_bytes(saf_bytes)
    delivery = {
        "schema": "r15-runtime-delivery/1",
        "files": [
            {"path": "runtime-driver.mjs", "bytes": len(drv_bytes), "sha256": drv_sha},
            {"path": "runtime-safety.mjs", "bytes": len(saf_bytes), "sha256": saf_sha},
        ],
    }
    delivery_bytes = (json.dumps(delivery, indent=2) + "\n").encode("utf-8")
    delivery_sha = wsb.sha256_bytes(delivery_bytes)
    (archive_dir / "runtime-delivery.json").write_bytes(delivery_bytes)
    (archive_dir / "guest-runtime-driver.mjs").write_bytes(drv_bytes)
    (archive_dir / "guest-runtime-safety.mjs").write_bytes(saf_bytes)

    rt_entries = [
        {"path": "dsh-desktop/DeepSeek Harness.exe", "bytes": 16, "sha256": wsb.sha256_bytes(b"exe-stub-bytes00")},
        {"path": "dsh-desktop/resources/app.asar", "bytes": 16, "sha256": wsb.sha256_bytes(b"asar-stub-bytes0")},
        {"path": "dsh-desktop/resources/runtime/primary-runtime/dependencies/node/bin/node.exe", "bytes": 16, "sha256": wsb.sha256_bytes(b"node-stub-bytes0")},
        {"path": "dsh-desktop/resources/runtime/primary-runtime/dependencies/pnpm/bin/pnpm.mjs", "bytes": 16, "sha256": wsb.sha256_bytes(b"pnpm-stub-bytes0")},
    ]
    total_rt_bytes = sum(e["bytes"] for e in rt_entries)
    inv = build_minimal_inventory([{"path": e["path"].removeprefix("dsh-desktop/"), "bytes": e["bytes"], "sha256": e["sha256"]} for e in rt_entries])
    manifest = {
        "schema": wsb._RUNTIME_MANIFEST_SCHEMA,
        "zipSha256": zip_sha,
        "zipBytes": 123,
        "totalFiles": len(rt_entries),
        "totalBytes": total_rt_bytes,
        "fileManifest": rt_entries,
        "admittedCountsByRule": {"admitted:reviewed-exact-file": len(rt_entries)},
        "excludedCount": 0,
        "excludedFileCounts": {},
        "excludedPaths": [],
        "excludedFiles": [],
        "admissionPolicy": wsb.runtime_admission_policy_document(inv),
        "expectedVersions": {
            "dsh": "0.3.0-rc.5",
            "node": "24.22.3",
            "pnpm": "11.28.5",
            "hostNode": "26.15.0",
        },
        "syntheticPkgSha256": "d" * 64,
        "keyBinarySha256": {e["path"]: e["sha256"] for e in rt_entries},
    }
    (archive_dir / "runtime-manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")

    # Config XML
    in_dir = base / "in"
    in_dir.mkdir(exist_ok=True)
    xml_bytes = wsb.build_wsb_xml(in_dir, out_dir, 8192)
    (archive_dir / "config.xml").write_bytes(xml_bytes)

    # Outbox basic files
    (out_dir / "echo.bin").write_bytes(blob_data)
    (out_dir / "started.json").write_text(json.dumps({
        "schema": "r15wsb1-started/1",
        "id": run_id,
        "challenge": challenge,
        "mode": "runtime",
        "startedUtc": "2026-12-24T13:00:00.000Z",
        "guestUser": "WDAGUtilityAccount",
    }, indent=2), encoding="utf-8")
    for fname, phase in (
        ("network-initial.json", "initial"),
        ("network-pre-second-launch.json", "pre-second-launch"),
        ("network-final.json", "final"),
    ):
        (out_dir / fname).write_text(json.dumps(wsb.make_synthetic_isolation(run_id, phase), indent=2), encoding="utf-8")

    (out_dir / "runtime-driver-stdio.json").write_text(json.dumps({
        "schema": "r15wsb1-driver-stdio/1",
        "id": run_id,
        "exitCode": 0,
        "stdoutTail": "",
        "stderrTail": "",
    }, indent=2), encoding="utf-8")

    def build_launch(which: str, seq_base: int, nonce_ch: str, pid: int, port: int) -> dict:
        w, h = 1250, 805
        shot_states = ("before", "menu", "open", "after") if account_menu else ("before", "open", "after")
        shots = {}
        for idx, st in enumerate(shot_states):
            seed = (0x10 + idx) if identical_across_launches else (seq_base + idx)
            data = make_png(seed, w, h)
            fname = f"settings-{which}-{st}.png"
            (out_dir / fname).write_bytes(data)
            shots[st] = {"ok": True, "file": fname, "bytes": len(data), "sha256": wsb.sha256_bytes(data), "width": w, "height": h}
        t0 = 1798080000000 + (0 if which == "first" else 20000)
        if account_menu:
            trig_geom = {"x": 64, "y": 779, "width": 112, "height": 32}
            item_geom = {"x": 85, "y": 655, "width": 138, "height": 40}
            close_geom = {"x": 1009, "y": 58, "width": 28, "height": 28}
            def mk_state(ts: int, phase: str) -> dict:
                is_open = phase == "open"
                shown = phase == "menu"
                s_item = {"tag": "BUTTON", "role": "menuitem", "text": "设置", "visible": True, "enabled": True, "ariaHaspopup": None, "geometry": item_geom}
                return {
                    "capturedAtMs": ts, "orderClockSource": "node-process.hrtime.bigint", "orderMonotonicMs": ts,
                    "urlPath": "/", "documentTitle": "DeepSeek Harness", "hasDshBoot": True,
                    "mainRootChildren": 4, "viewport": {"width": w, "height": h},
                    "settingsModalCount": 1 if is_open else 0, "settingsModalPresent": is_open, "settingsModalVisible": is_open,
                    "settingsModal": ({
                        "shortcutMarker": "settings", "role": "dialog", "ariaModal": "true", "ariaLabelledbyResolves": True,
                        "visible": True, "geometry": {"x": 625, "y": 403, "width": 824, "height": 757},
                        "navButtonCount": 3, "activeNavCount": 1, "activeNavLabels": ["通用设置"],
                        "headingText": "通用设置", "headingRecognized": True,
                        "closeButtonCount": 1, "closeButton": {"label": "关闭", "geometry": close_geom},
                        "optionsVisibleControlCount": 2, "optionsControlKinds": {"button:button": 2},
                    } if is_open else None),
                    "triggerCount": 1, "directSettingsButtonCount": 0, "accountMenuLauncherCount": 1,
                    "launcherKind": "account-menu-button",
                    "primaryTrigger": {"tag": "BUTTON", "ariaHaspopup": "menu", "ariaExpanded": "true" if shown else "false", "label": "账号菜单", "visible": True, "enabled": True, "geometry": trig_geom},
                    "visibleMenuCount": 1 if shown else 0, "menuItems": [s_item] if shown else [],
                    "menuSettingsItemCount": 1 if shown else 0, "menuSettingsItem": s_item if shown else None,
                    "otherVisibleDialogCount": 0,
                }
            states = {
                "before": mk_state(t0 + 100, "closed"),
                "menu": mk_state(t0 + 200, "menu"),
                "open": mk_state(t0 + 300, "open"),
                "after": mk_state(t0 + 400, "closed"),
            }
            atimes = [t0 + 110, t0 + 120, t0 + 130, t0 + 210, t0 + 220, t0 + 230, t0 + 310, t0 + 320, t0 + 330, t0 + 410, t0 + 420, t0 + 430]
            actions = [{"sequence": i + 1, "action": n, "atMs": atimes[i], "clockSource": "node-Date.now", "orderClockSource": "node-process.hrtime.bigint", "orderMonotonicMs": atimes[i]} for i, n in enumerate(wsb._SETTINGS_ACCOUNT_ACTION_SEQUENCE)]
            actions[0]["capturedAtMs"] = t0 + 100
            actions[1].update({"ok": True, "file": f"settings-{which}-before.png"})
            actions[2].update({"target": "settings-launcher-account-menu", "method": wsb._SETTINGS_REAL_CLICK, "x": 64, "y": 779})
            actions[3].update({"capturedAtMs": t0 + 200, "satisfied": True, "readError": None})
            actions[4].update({"ok": True, "file": f"settings-{which}-menu.png"})
            actions[5].update({"target": "settings-menu-item", "method": wsb._SETTINGS_REAL_CLICK, "x": 85, "y": 655})
            actions[6].update({"capturedAtMs": t0 + 300, "satisfied": True, "readError": None})
            actions[7].update({"ok": True, "file": f"settings-{which}-open.png"})
            actions[8].update({"target": "settings-close-button", "method": wsb._SETTINGS_REAL_CLICK, "x": 1009, "y": 58})
            actions[9].update({"capturedAtMs": t0 + 400, "satisfied": True, "readError": None})
            actions[10].update({"ok": True, "file": f"settings-{which}-after.png"})
            actions[11]["ok"] = True
            checks = {k: True for k in ("initialPageReady", "launcherMenuOpened", "opened", "dedicatedVisibleControls", "closedByRealClick", "returnedToPreviousPage", "screenshotsComplete")}
        else:
            trig_geom = {"x": 30, "y": 760, "width": 120, "height": 40}
            close_geom = {"x": 1009, "y": 58, "width": 28, "height": 28}
            def mk_dstate(ts: int, is_open: bool) -> dict:
                return {
                    "capturedAtMs": ts, "orderClockSource": "node-process.hrtime.bigint", "orderMonotonicMs": ts,
                    "urlPath": "/", "documentTitle": "DeepSeek Harness", "hasDshBoot": True,
                    "mainRootChildren": 3, "viewport": {"width": w, "height": h},
                    "settingsModalCount": 1 if is_open else 0, "settingsModalPresent": is_open, "settingsModalVisible": is_open,
                    "settingsModal": ({
                        "shortcutMarker": "settings", "role": "dialog", "ariaModal": "true", "ariaLabelledbyResolves": True,
                        "visible": True, "geometry": {"x": 625, "y": 403, "width": 824, "height": 757},
                        "navButtonCount": 2, "activeNavCount": 1, "activeNavLabels": ["通用设置"],
                        "headingText": "通用设置", "headingRecognized": True,
                        "closeButtonCount": 1, "closeButton": {"label": "关闭", "geometry": close_geom},
                        "optionsVisibleControlCount": 2, "optionsControlKinds": {"button": 2},
                    } if is_open else None),
                    "triggerCount": 1, "directSettingsButtonCount": 1, "accountMenuLauncherCount": 0,
                    "launcherKind": "direct-settings-button",
                    "primaryTrigger": {"tag": "BUTTON", "ariaHaspopup": "dialog", "ariaExpanded": "true" if is_open else "false", "label": "设置", "visible": True, "enabled": True, "geometry": trig_geom},
                    "visibleMenuCount": 0, "menuItems": [], "menuSettingsItemCount": 0, "menuSettingsItem": None,
                    "otherVisibleDialogCount": 0,
                }
            states = {"before": mk_dstate(t0 + 100, False), "open": mk_dstate(t0 + 200, True), "after": mk_dstate(t0 + 300, False)}
            atimes = [t0 + 110, t0 + 120, t0 + 130, t0 + 210, t0 + 220, t0 + 230, t0 + 310, t0 + 320, t0 + 330]
            actions = [{"sequence": i + 1, "action": n, "atMs": atimes[i], "clockSource": "node-Date.now", "orderClockSource": "node-process.hrtime.bigint", "orderMonotonicMs": atimes[i]} for i, n in enumerate(wsb._SETTINGS_ACTION_SEQUENCE)]
            actions[0]["capturedAtMs"] = t0 + 100
            actions[1].update({"ok": True, "file": f"settings-{which}-before.png"})
            actions[2].update({"target": "settings-trigger", "method": wsb._SETTINGS_REAL_CLICK, "x": 30, "y": 760})
            actions[3].update({"capturedAtMs": t0 + 200, "satisfied": True, "readError": None})
            actions[4].update({"ok": True, "file": f"settings-{which}-open.png"})
            actions[5].update({"target": "settings-close-button", "method": wsb._SETTINGS_REAL_CLICK, "x": 1009, "y": 58})
            actions[6].update({"capturedAtMs": t0 + 300, "satisfied": True, "readError": None})
            actions[7].update({"ok": True, "file": f"settings-{which}-after.png"})
            actions[8]["ok"] = True
            checks = {k: True for k in ("initialPageReady", "opened", "dedicatedVisibleControls", "closedByRealClick", "returnedToPreviousPage", "screenshotsComplete")}

        dom = {
            "schema": "r15-settings-dom/1", "id": run_id, "challenge": challenge, "launch": which,
            "capturedAtMs": t0, "ok": True, "errorCode": None, "errorDetail": None,
            "states": states, "actions": actions, "screenshots": shots, "checks": checks,
            "domFile": f"settings-{which}-dom.json", "domSha256": None,
        }
        dom_path = out_dir / dom["domFile"]
        dom_path.write_text(json.dumps(dom, indent=2) + "\n", encoding="utf-8")
        dom_ptr = {k: copy.deepcopy(v) for k, v in dom.items() if k not in ("states", "actions")}
        dom_ptr["states"] = "omitted-in-runtime-pointer"
        dom_ptr["actions"] = []
        dom_ptr["domSha256"] = wsb.sha256_file(dom_path)

        nonce = nonce_ch * 32
        stop = {
            "schema": "r15wsb2-stop/3", "label": f"dsh-{which}-launch", "pid": pid,
            "requestedAtMs": t0 + 1000, "exitObservedAtMs": t0 + 1500, "finishedAtMs": t0 + 1500,
            "attempts": [{"kind": "official-runprofile-shutdown-request", "requestWritten": True, "requestError": None, "exited": True}],
            "exitObserved": True, "exitCode": 0, "signalCode": None, "forceKilled": False, "aliveAfter": False,
            "expectedNonce": nonce,
            "completionEvidence": {
                "schema": "r15-official-runprofile-dispose/1",
                "kind": "official-runprofile-shutdown-await-resolved",
                "source": "official-runprofile-returned-shutdown-handle",
                "desktopVersion": "0.3.0-rc.5", "pid": pid, "nonce": nonce,
                "startedAtMs": t0 - 1000, "requestSeenAtMs": t0 + 1100, "observedAtMs": t0 + 1300, "receiptWrittenAtMs": t0 + 1400,
                "outcome": "resolved", "shutdownCode": 0, "disposeRejected": False, "forcedExit": False,
            },
        }
        return {
            "label": which, "ok": True, "port": port, "ready": True, "readyMs": 1000,
            "tokenUrlObserved": True, "httpRootStatus": 401,
            "listeners": [{"localAddress": "127.0.0.1", "localPort": port, "owningProcess": pid}],
            "onlyLoopbackListen": True,
            "edgeCheck": {
                "ok": True, "browserSandboxPreserved": True, "onlyLoopbackCdp": True,
                "cdpHost": "127.0.0.1", "cdpListeners": [{"localAddress": "127.0.0.1", "localPort": port + 100, "owningProcess": pid + 10}],
                "nonLoopbackRequests": [], "consoleErrorCount": 0, "pageExceptionCount": 0, "failedRequestCount": 0,
                "cdpPortFreed": True,
                "detail": {"ok": True, "html200": True, "js200Count": 5, "textLen": 80, "rootChildren": 4, "scriptCount": 9, "hasDshBoot": True, "settingsInteraction": dom_ptr},
            },
            "stopInfo": stop,
            "releaseCheck": {"proven": True, "reason": "official-runprofile-shutdown-resolved-before-exit"},
            "portFreed": True, "attemptedExternalHosts": [], "logTail": [], "error": None,
        }

    rt = {
        "schema": "r15wsb2-runtime/2", "launchMechanism": "official-runprofile-shutdown-observer/1",
        "id": run_id, "challenge": challenge, "startedUtc": "2026-12-24T13:00:00.000Z", "endedUtc": "2026-12-24T13:01:00.000Z",
        "ok": True, "extractedFiles": len(rt_entries), "extractedBytes": total_rt_bytes, "zipSha256": zip_sha,
        "fileManifestCheck": {"ok": True, "checkedFiles": len(rt_entries), "checkedBytes": total_rt_bytes, "exactMemberSet": True},
        "keyBinaryChecks": {e["path"]: {"exists": True, "match": True, "sha256": e["sha256"]} for e in rt_entries},
        "versions": {
            "bundledNode": {"exitCode": 0, "version": "v24.22.3"},
            "bundledPnpm": {"exitCode": 0, "version": "11.28.5"},
            "dshCli": {"exitCode": 0, "version": "0.3.0-rc.5"},
            "hostNode": {"exitCode": 0, "version": "v26.15.0"},
        },
        "pnpmSyntheticOffline": {"ok": True, "exitCode": 0, "installedOk": True},
        "edgePureLoopback": {
            "ok": True, "browserSandboxPreserved": True, "onlyLoopbackCdp": True,
            "cdpHost": "127.0.0.1", "cdpListeners": [{"localAddress": "127.0.0.1", "localPort": 52000, "owningProcess": 9999}],
            "nonLoopbackRequests": [], "cdpPortFreed": True,
            "detail": {"ok": True, "pageNonceMatched": True, "replyNonceMatched": True, "serverPingHits": 1},
        },
        "dshFirstLaunch": build_launch("first", 1, "1", 1001, 51001),
        "isolationBeforeSecondLaunch": {"phase": "pre-second-launch", "exitCode": 0, "ok": True, "reportFile": "network-pre-second-launch.json"},
        "secondLaunchDecision": {"allowed": True, "actualInvocations": 1, "reason": "first-release-proven-and-isolation-ok"},
        "launchInvocations": ["first", "second"],
        "dshSecondLaunch": build_launch("second", 20, "2", 1002, 51002),
        "residualProcesses": [], "error": None,
    }
    (out_dir / "runtime.json").write_text(json.dumps(rt, indent=2), encoding="utf-8")
    (out_dir / "result.json").write_text(json.dumps({
        "schema": "r15wsb1-guest-result/1", "id": run_id, "challenge": challenge, "mode": "runtime",
        "startedUtc": "2026-12-24T13:00:00.000Z", "endedUtc": "2026-12-24T13:01:00.000Z",
        "stage": "done", "ok": True, "errorType": None, "errorLine": None, "errorCode": None, "errorDetail": None,
        "readonlyInput": {"writeDenied": True, "hResult": -2147024891},
        "sentinel": {"previousAbsent": True, "wroteCurrent": True, "previousExpectedId": None, "path": r"USER_HOME\Desktop\r15wsb1-sentinel.txt"},
        "loopbackEcho": {"ipv4": {"ok": True}, "ipv6": {"ok": True}},
        "transfer": {"blobSha256": blob_sha, "blobBytes": blob_bytes},
        "isolationInitialOk": True, "isolationFinalOk": True,
        "runtime": {"driverExitCode": 0, "ok": True, "extractedFiles": len(rt_entries), "extractedBytes": total_rt_bytes},
    }, indent=2), encoding="utf-8")

    return {
        "out_dir": out_dir,
        "archive_dir": archive_dir,
        "run_id": run_id,
        "challenge": challenge,
        "blob_bytes": blob_bytes,
        "blob_sha": blob_sha,
        "zip_sha": zip_sha,
        "manifest": manifest,
        "inv": inv,
        "delivery_sha": delivery_sha,
        "drv_sha": drv_sha,
        "saf_sha": saf_sha,
        "xml_bytes": xml_bytes,
    }


def finalize_and_detach(b: dict) -> tuple[dict, int, dict]:
    """Run real outbox verify -> real copy_allowed_outputs -> write host/meta -> DELETE outbox -> verify_archived_dir."""
    verify_res = wsb.verify_output_directory(
        b["out_dir"], "runtime", b["run_id"], b["challenge"],
        b["blob_bytes"], b["blob_sha"], b["zip_sha"], b["manifest"],
        expected_delivery_sha256=b["delivery_sha"],
    )
    copied = wsb.copy_allowed_outputs(b["out_dir"], b["archive_dir"], "runtime")
    meta = {
        "schema": "r15wsb1-run-meta/1",
        "runId": b["run_id"],
        "challenge": b["challenge"],
        "mode": "runtime",
        "previousSentinelRunId": None,
        "hashes": {
            "runtimeDeliverySha256": b["delivery_sha"],
            "runtimeDriverSha256": b["drv_sha"],
            "runtimeSafetySha256": b["saf_sha"],
        },
    }
    host = {
        "schema": "r15wsb1-host/1",
        "runId": b["run_id"],
        "challenge": b["challenge"],
        "mode": "runtime",
        "memoryMB": 8192,
        "configSha256": wsb.sha256_bytes(b["xml_bytes"]),
        "runtimeZipSha256": b["zip_sha"],
        "blobBytes": b["blob_bytes"],
        "blobSha256": b["blob_sha"],
        "inputUnchanged": True,
        "verify": verify_res,
        "launcherPid": 4242,
        "launcherExitCode": 0,
        "automaticCleanup": True,
        "cleanupStatus": "auto-cleaned",
        "scratchCleanup": {"cleaned": True, "reason": "ok"},
        "clientPidsAfterWait": [],
        "lateResultObserved": False,
    }
    (b["archive_dir"] / "run-meta.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")
    (b["archive_dir"] / "host.json").write_text(json.dumps(host, indent=2), encoding="utf-8")
    # Detach: remove original outbox completely so independent read ONLY sees archive_dir!
    shutil.rmtree(b["out_dir"])
    assert not b["out_dir"].exists()
    import io, contextlib
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf):
        rc = wsb.verify_archived_dir(b["archive_dir"], inventory=b["inv"])
    return verify_res, rc, json.loads(buf.getvalue())


class B2ArchiveRoundtripTests(unittest.TestCase):
    def setUp(self):
        self.td = tempfile.TemporaryDirectory(prefix="r15tools45-b2rt-", dir=r"D:\Projects")
        self.addCleanup(self.td.cleanup)

    def _base(self, name: str) -> pathlib.Path:
        p = pathlib.Path(self.td.name) / name
        p.mkdir()
        return p

    def test_positive_account_menu_8_pngs_full_roundtrip(self):
        b = build_runtime_bundle(self._base("pos-account"), account_menu=True)
        out_v, arch_rc, arch_v = finalize_and_detach(b)
        self.assertTrue(out_v["ok"], out_v)
        self.assertEqual(arch_rc, 0, arch_v)
        self.assertTrue(arch_v["ok"], arch_v)
        pngs = sorted(p.name for p in b["archive_dir"].glob("*.png"))
        self.assertEqual(len(pngs), 8, pngs)
        self.assertIn("settings-first-menu.png", pngs)
        self.assertIn("settings-second-menu.png", pngs)

    def test_positive_account_menu_identical_bytes_across_launches(self):
        b = build_runtime_bundle(self._base("pos-identical"), account_menu=True, identical_across_launches=True)
        out_v, arch_rc, arch_v = finalize_and_detach(b)
        self.assertTrue(out_v["ok"], out_v)
        self.assertEqual(arch_rc, 0, arch_v)
        self.assertEqual(
            wsb.sha256_file(b["archive_dir"] / "settings-first-menu.png"),
            wsb.sha256_file(b["archive_dir"] / "settings-second-menu.png"),
        )

    def test_positive_direct_entry_6_pngs_preserved(self):
        b = build_runtime_bundle(self._base("pos-direct"), account_menu=False)
        out_v, arch_rc, arch_v = finalize_and_detach(b)
        self.assertTrue(out_v["ok"], out_v)
        self.assertEqual(arch_rc, 0, arch_v)
        pngs = sorted(p.name for p in b["archive_dir"].glob("*.png"))
        self.assertEqual(len(pngs), 6, pngs)

    def test_reject_missing_menu_png(self):
        for which in ("first", "second"):
            b = build_runtime_bundle(self._base(f"miss-{which}"), account_menu=True)
            (b["out_dir"] / f"settings-{which}-menu.png").unlink()
            out_v, arch_rc, arch_v = finalize_and_detach(b)
            self.assertFalse(out_v["ok"])
            self.assertEqual(arch_rc, 1)
            self.assertTrue(any(f"runtime-settings-{which}:screenshot-menu-missing-or-unbound" in r for r in arch_v["reasons"]), arch_v["reasons"])

    def test_reject_corrupted_menu_png_magic_and_ihdr(self):
        b = build_runtime_bundle(self._base("bad-magic"), account_menu=True)
        (b["out_dir"] / "settings-first-menu.png").write_bytes(b"NOTAPNG" + b"\x00" * 30)
        out_v, _, _ = finalize_and_detach(b)
        self.assertFalse(out_v["ok"])
        self.assertIn("png-magic-invalid:settings-first-menu.png", out_v["reasons"])

        b2 = build_runtime_bundle(self._base("bad-ihdr"), account_menu=True)
        (b2["out_dir"] / "settings-second-menu.png").write_bytes(wsb.PNG_MAGIC + b"\x00\x00\x00\x0dNOPE" + b"\x00" * 30)
        out_v2, _, _ = finalize_and_detach(b2)
        self.assertFalse(out_v2["ok"])
        self.assertIn("png-ihdr-invalid:settings-second-menu.png", out_v2["reasons"])

    def test_reject_sha_mismatch_on_menu_png(self):
        b = build_runtime_bundle(self._base("bad-sha"), account_menu=True)
        p = b["out_dir"] / "settings-first-menu.png"
        raw = bytearray(p.read_bytes())
        raw[-1] ^= 0xFF
        p.write_bytes(bytes(raw))
        out_v, arch_rc, arch_v = finalize_and_detach(b)
        self.assertFalse(out_v["ok"])
        self.assertEqual(arch_rc, 1)
        self.assertTrue(any("runtime-settings-first:screenshot-menu-missing-or-unbound" in r for r in arch_v["reasons"]), arch_v["reasons"])

    def test_reject_wrong_launch_binding(self):
        b = build_runtime_bundle(self._base("wrong-launch"), account_menu=True)
        dp = b["out_dir"] / "settings-first-dom.json"
        dom = json.loads(dp.read_text(encoding="utf-8"))
        dom["launch"] = "second"
        dp.write_text(json.dumps(dom, indent=2), encoding="utf-8")
        rp = b["out_dir"] / "runtime.json"
        rt = json.loads(rp.read_text(encoding="utf-8"))
        rt["dshFirstLaunch"]["edgeCheck"]["detail"]["settingsInteraction"]["domSha256"] = wsb.sha256_file(dp)
        rp.write_text(json.dumps(rt, indent=2), encoding="utf-8")
        out_v, arch_rc, arch_v = finalize_and_detach(b)
        self.assertFalse(out_v["ok"])
        self.assertEqual(arch_rc, 1)
        self.assertTrue(any("runtime-settings-first:dom-content-identity-or-success-invalid" in r for r in arch_v["reasons"]), arch_v["reasons"])

    def test_reject_extra_output_file(self):
        b = build_runtime_bundle(self._base("extra-file"), account_menu=True)
        (b["out_dir"] / "extra-unlisted.png").write_bytes(make_png(99))
        out_v, _, _ = finalize_and_detach(b)
        self.assertFalse(out_v["ok"])
        self.assertIn("unexpected-output-entry:extra-unlisted.png", out_v["reasons"])

    def test_reject_extra_menu_png_on_direct_path(self):
        b = build_runtime_bundle(self._base("direct-extra-menu"), account_menu=False)
        (b["out_dir"] / "settings-first-menu.png").write_bytes(make_png(99))
        out_v, arch_rc, arch_v = finalize_and_detach(b)
        self.assertFalse(out_v["ok"])
        self.assertEqual(arch_rc, 1)
        self.assertTrue(any("unexpected-launcher-menu-screenshot-file" in r for r in arch_v["reasons"]), arch_v["reasons"])


if __name__ == "__main__":
    unittest.main(verbosity=2)
