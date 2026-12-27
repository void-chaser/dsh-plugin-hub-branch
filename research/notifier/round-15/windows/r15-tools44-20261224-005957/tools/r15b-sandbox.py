#!/usr/bin/env python3
"""R15B Dedicated Windows Sandbox Entrypoint (Single Pinned Frozen Notifier Package Only).

Default command is read-only `check`. Running a sandbox requires:
  1. Explicit `--authorize-r15b` flag
  2. Pinned R14 Notifier tarball SHA-256 (d4a0357c...) + 172 members + dual lib hashes
  3. Verified notifier/kit/MANIFEST.sha256 (27/27 intact, zero extra files)
  4. Exact expectedDshVersion == '0.3.0-rc.5'
  5. Default-deny v2 staged runtime ZIP produced by wsb-env.py
Never weakens ordinary wsb-env.py smoke/runtime plugin restrictions.
"""
from __future__ import annotations

import argparse
import hashlib
import importlib.util
import json
import pathlib
import re
import secrets
import subprocess
import sys
import tarfile
import tempfile
import time
import xml.etree.ElementTree as ET
import zipfile
from typing import Any

HERE = pathlib.Path(__file__).resolve().parent
GUEST_DIR = HERE / "guest"
KIT_DIR = HERE / "notifier" / "kit"
DEFAULT_CONFIG = HERE / "config.local.json"
TEMPLATE_CONFIG = HERE / "config.template.json"

PINNED_DSH_VERSION = "0.3.0-rc.5"
PINNED_TGZ_REL = "artifacts/wingsky-1-dsh-notifier-0.2.13.tgz"
PINNED_TGZ_BYTES = 413_808
PINNED_TGZ_SHA256 = "d4a0357c120c01e4447478aafc4dc4ab0ae731baf4b5500db3c7b30e27460e87"
PINNED_TGZ_MEMBERS = 172
PINNED_CLIENT_JS_SHA256 = "c7f0e845b4ddc13e62775554625a5017aac6d78e6710f429e0e4c279348c7e0f"
PINNED_INDEX_JS_SHA256 = "39ebc3b8a37924f895c83a55dd318db5a3d56a04aa539d91be48284c0b1ff0e4"

ALLOWED_R15B_OUTPUTS = {
    "started.json",
    "network-initial.json",
    "network-final.json",
    "r15b-check.stdout.json",
    "r15b-check.stderr.txt",
    "r15b-run.stdout.json",
    "r15b-run.stderr.txt",
    "r15b-verify-results.stdout.json",
    "r15b-verify-results.stderr.txt",
    "r15b-results.zip",
    "result.json",
}
MAX_RESULTS_ZIP_BYTES = 64 * 1024 * 1024


def _load_wsb_env():
    spec = importlib.util.spec_from_file_location("r15_wsb_env_shared", HERE / "wsb-env.py")
    mod = importlib.util.module_from_spec(spec)
    sys.modules["r15_wsb_env_shared"] = mod
    spec.loader.exec_module(mod)
    return mod


wsb = _load_wsb_env()


def verify_pinned_kit_and_tgz(kit_dir: pathlib.Path) -> tuple[bool, list[str], dict[str, Any]]:
    reasons: list[str] = []
    manifest_file = kit_dir / "MANIFEST.sha256"
    if not manifest_file.is_file() or wsb.is_reparse_or_symlink(manifest_file):
        return False, ["kit-manifest-missing-or-reparse"], {}
    listed: dict[str, str] = {}
    for raw_ln in manifest_file.read_text(encoding="utf-8").splitlines():
        ln = raw_ln.strip()
        if not ln:
            continue
        m = re.fullmatch(r"([0-9a-f]{64}) \*([A-Za-z0-9./_-]+)", ln)
        if not m:
            reasons.append("kit-manifest-line-invalid")
            continue
        digest, rel = m.group(1), m.group(2)
        if rel.startswith("/") or ".." in rel.split("/") or rel in listed:
            reasons.append(f"kit-manifest-path-invalid-or-dup:{rel}")
            continue
        fp = kit_dir / rel
        if not fp.is_file() or wsb.is_reparse_or_symlink(fp):
            reasons.append(f"kit-member-missing-or-reparse:{rel}")
            continue
        if wsb.sha256_file(fp) != digest:
            reasons.append(f"kit-member-hash-mismatch:{rel}")
        listed[rel] = digest
    if len(listed) != 27:
        reasons.append(f"kit-manifest-count-unexpected:{len(listed)}")
    actual_files = set()
    for p in kit_dir.rglob("*"):
        if wsb.is_reparse_or_symlink(p):
            reasons.append(f"kit-reparse-detected:{p.name}")
            continue
        if p.is_file():
            rel = p.relative_to(kit_dir).as_posix()
            if rel != "MANIFEST.sha256":
                actual_files.add(rel)
    extras = sorted(actual_files - set(listed))
    if extras:
        reasons.append(f"kit-extra-files:{','.join(extras[:5])}")

    tgz = kit_dir / PINNED_TGZ_REL
    tgz_info: dict[str, Any] = {}
    if not tgz.is_file() or wsb.is_reparse_or_symlink(tgz):
        reasons.append("r14-tgz-missing-or-reparse")
    else:
        sz = tgz.stat().st_size
        sha = wsb.sha256_file(tgz)
        tgz_info = {"bytes": sz, "sha256": sha}
        if sz != PINNED_TGZ_BYTES:
            reasons.append(f"r14-tgz-size-mismatch:{sz}")
        if sha != PINNED_TGZ_SHA256:
            reasons.append("r14-tgz-sha256-mismatch")
        try:
            with tarfile.open(tgz, "r:gz") as tf:
                members = tf.getmembers()
                tgz_info["members"] = len(members)
                if len(members) != PINNED_TGZ_MEMBERS:
                    reasons.append(f"r14-tgz-member-count-mismatch:{len(members)}")
                for mname, exp_sha in (
                    ("package/lib/client.js", PINNED_CLIENT_JS_SHA256),
                    ("package/lib/index.js", PINNED_INDEX_JS_SHA256),
                ):
                    fobj = tf.extractfile(mname)
                    if fobj is None:
                        reasons.append(f"r14-tgz-missing-lib:{mname}")
                    else:
                        got_sha = hashlib.sha256(fobj.read()).hexdigest()
                        if got_sha != exp_sha:
                            reasons.append(f"r14-tgz-lib-mismatch:{mname}")
        except Exception as exc:
            reasons.append(f"r14-tgz-unreadable:{type(exc).__name__}")
    return len(reasons) == 0, sorted(set(reasons)), {
        "manifestSha256": wsb.sha256_file(manifest_file),
        "memberCount": len(listed),
        "tgz": tgz_info,
    }


def validate_r15b_request(
    cfg: dict[str, Any],
    *,
    authorized: bool,
    kit_dir: pathlib.Path = KIT_DIR,
    archive_dir: pathlib.Path | None = None,
) -> tuple[bool, list[str], dict[str, Any]]:
    reasons: list[str] = []
    if authorized is not True:
        reasons.append("r15b-explicit-authorization-required")
    rs = cfg.get("runtimeSources") or {}
    if rs.get("expectedDshVersion") != PINNED_DSH_VERSION:
        reasons.append(f"r15b-expected-dsh-version-must-be-{PINNED_DSH_VERSION}")
    # Reject arbitrary plugin overrides via config.pluginContract
    pc = cfg.get("pluginContract") or {}
    if pc.get("archivePath") or pc.get("testScript") or pc.get("resultDir"):
        reasons.append("r15b-arbitrary-plugin-contract-override-forbidden")
    if pc.get("archiveSha256") and pc.get("archiveSha256") != PINNED_TGZ_SHA256:
        reasons.append("r15b-plugin-sha256-not-pinned-r14")
    if archive_dir is not None and archive_dir.exists():
        reasons.append("r15b-archive-dir-must-be-new")
    kit_ok, kit_reasons, kit_info = verify_pinned_kit_and_tgz(kit_dir)
    if not kit_ok:
        reasons.extend(kit_reasons)
    return len(reasons) == 0, sorted(set(reasons)), {"kit": kit_info, "expectedDshVersion": PINNED_DSH_VERSION}


def build_r15b_wsb_xml(input_dir: pathlib.Path, output_dir: pathlib.Path, memory_mb: int) -> bytes:
    root = ET.Element("Configuration")
    for tag in wsb.DISABLE_TAGS:
        ET.SubElement(root, tag).text = "Disable"
    ET.SubElement(root, "MemoryInMB").text = str(int(memory_mb))
    maps = ET.SubElement(root, "MappedFolders")
    for src, dst, ro in (
        (input_dir, r"C:\WSBInput", "true"),
        (output_dir, r"C:\WSBOutput", "false"),
    ):
        mf = ET.SubElement(maps, "MappedFolder")
        ET.SubElement(mf, "HostFolder").text = str(src.resolve())
        ET.SubElement(mf, "SandboxFolder").text = dst
        ET.SubElement(mf, "ReadOnly").text = ro
    lc = ET.SubElement(root, "LogonCommand")
    ET.SubElement(lc, "Command").text = (
        r"C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe "
        r"-NoLogo -NoProfile -NonInteractive "
        '-Command "& ([scriptblock]::Create([IO.File]::ReadAllText(\'C:\\WSBInput\\r15b-bootstrap.ps1\',[Text.Encoding]::UTF8)))"'
    )
    ET.indent(root)
    return ET.tostring(root, encoding="utf-8", xml_declaration=False)


def stage_kit_zip(kit_dir: pathlib.Path, dest_zip: pathlib.Path) -> str:
    manifest_file = kit_dir / "MANIFEST.sha256"
    rels = []
    for raw_ln in manifest_file.read_text(encoding="utf-8").splitlines():
        ln = raw_ln.strip()
        if ln:
            rels.append(ln.split(" *", 1)[1])
    rels.append("MANIFEST.sha256")
    with zipfile.ZipFile(dest_zip, mode="w", compression=zipfile.ZIP_STORED) as zf:
        for rel in sorted(set(rels)):
            zf.write(kit_dir / rel, arcname=rel)
    return wsb.sha256_file(dest_zip)


def run_r15b_session(cfg: dict[str, Any], archive_dir: pathlib.Path, authorized: bool) -> int:
    ok, reasons, info = validate_r15b_request(cfg, authorized=authorized, archive_dir=archive_dir)
    if not ok:
        print(json.dumps({"ok": False, "stage": "r15b-gate", "reasons": reasons, "launched": False}, indent=2))
        return 2
    env = wsb.build_host_env()
    preflight = wsb.query_host_status(cfg, env)
    if not preflight["readyForRuntime"]:
        print(json.dumps({"ok": False, "stage": "preflight", "blockers": preflight["blockers"], "launched": False}, indent=2))
        return 2

    archive_dir.mkdir(parents=True, exist_ok=False)
    run_id = secrets.token_hex(16)
    challenge = secrets.token_hex(16)
    mem_mb = int(cfg["memoryMB"]["runtime"])
    scratch_parent = pathlib.Path(cfg["scratchParent"]).resolve()
    scratch_dir = pathlib.Path(tempfile.mkdtemp(prefix=cfg["scratchPrefix"], dir=str(scratch_parent)))
    in_dir = scratch_dir / "in"
    out_dir = scratch_dir / "out"
    in_dir.mkdir()
    out_dir.mkdir()
    (scratch_dir / "owner.json").write_text(json.dumps({
        "schema": "r15wsb1-owner/1", "runId": run_id, "mode": "r15b-notifier",
        "createdUtc": wsb.utc_now(), "archiveDir": str(archive_dir.resolve()),
    }, indent=2), encoding="utf-8")

    # Stage probe-lib, r15b-bootstrap, kit zip, runtime zip (v2 default-deny!)
    probe_bytes = (GUEST_DIR / "probe-lib.ps1").read_bytes()
    boot_bytes = (GUEST_DIR / "r15b-bootstrap.ps1").read_bytes()
    (in_dir / "probe-lib.ps1").write_bytes(probe_bytes)
    (in_dir / "r15b-bootstrap.ps1").write_bytes(boot_bytes)
    kit_zip_sha = stage_kit_zip(KIT_DIR, in_dir / "r15-kit.zip")
    runtime_manifest = wsb.stage_runtime_zip(cfg, in_dir / "dsh-runtime.zip", in_dir / "synthetic-pkg.tgz")
    (in_dir / "runtime-manifest.json").write_text(json.dumps(runtime_manifest, indent=2), encoding="utf-8")
    (archive_dir / "runtime-manifest.json").write_text(json.dumps(runtime_manifest, indent=2), encoding="utf-8")

    # Build & validate .wsb XML on host BEFORE generating outer evidence
    xml_bytes = build_r15b_wsb_xml(in_dir, out_dir, mem_mb)
    wsb_file = scratch_dir / "sandbox.wsb"
    wsb_file.write_bytes(xml_bytes)
    (archive_dir / "config.xml").write_bytes(xml_bytes)
    config_sha = wsb.sha256_bytes(xml_bytes)
    captured_at = wsb.utc_now()

    outer_ev = {
        "schema": "r15-outer-wsb/1",
        "environmentId": run_id,
        "capturedAt": captured_at,
        "configSha256": config_sha,
        "attachedNicCount": 0,
        "hostOnlyOrSharedNatEnabled": False,
        "hostToGuestNetworkDisabled": True,
        "expectedDshVersion": PINNED_DSH_VERSION,
        "pinnedTgzSha256": PINNED_TGZ_SHA256,
    }
    outer_bytes = (json.dumps(outer_ev, indent=2) + "\n").encode("utf-8")
    outer_sha = wsb.sha256_bytes(outer_bytes)
    (in_dir / "outer-isolation-evidence.json").write_bytes(outer_bytes)
    (archive_dir / "outer-isolation-evidence.json").write_bytes(outer_bytes)

    iso_ev = {
        "schemaVersion": 2,
        "environmentId": run_id,
        "mode": "no-external-nic-vm",
        "capturedAt": captured_at,
        "userAuthorized": True,
        "publicNetworkProbeSent": False,
        "outerEvidence": {
            "file": "./outer-isolation-evidence.json",
            "sha256": outer_sha,
            "capturedAt": captured_at,
        },
        "network": {
            "activeNonLoopbackAdapters": [],
            "defaultRoutesV4": [],
            "defaultRoutesV6": [],
            "nonLoopbackDnsServers": [],
            "activeTunnelsOrVpns": [],
            "proxyEnabled": False,
            "winHttpProxy": "direct",
            "forwardingEnabled": False,
            "hostOrLanReachable": False,
        },
        "processIsolation": {
            "dedicatedTempDirs": True,
            "inheritsParentCredentials": False,
            "reusesExistingDshService": False,
            "systemChannelDisabledPreseeded": True,
            "realToastOrAudioAuthorized": False,
        },
    }
    iso_bytes = (json.dumps(iso_ev, indent=2) + "\n").encode("utf-8")
    iso_sha = wsb.sha256_bytes(iso_bytes)
    (in_dir / "isolation-evidence.json").write_bytes(iso_bytes)
    (archive_dir / "isolation-evidence.json").write_bytes(iso_bytes)

    run_meta = {
        "schema": "r15b-run-meta/1",
        "runId": run_id,
        "challenge": challenge,
        "mode": "r15b-notifier",
        "expectedDshVersion": PINNED_DSH_VERSION,
        "createdUtc": captured_at,
        "hashes": {
            "probeLibSha256": wsb.sha256_bytes(probe_bytes),
            "bootstrapSha256": wsb.sha256_bytes(boot_bytes),
            "runtimeZipSha256": runtime_manifest["zipSha256"],
            "kitZipSha256": kit_zip_sha,
            "outerEvidenceSha256": outer_sha,
            "isolationEvidenceSha256": iso_sha,
            "pinnedTgzSha256": PINNED_TGZ_SHA256,
        },
    }
    (in_dir / "run-meta.json").write_text(json.dumps(run_meta, indent=2), encoding="utf-8")
    (archive_dir / "run-meta.json").write_text(json.dumps(run_meta, indent=2), encoding="utf-8")

    expected_input_snapshot = {p.name: wsb.sha256_file(p) for p in sorted(in_dir.iterdir()) if p.is_file()}
    launcher = pathlib.Path(cfg["launcherPath"])
    t_start = time.monotonic()
    boot_timeout = float(cfg["timeoutsSeconds"]["boot"])
    run_timeout = float(cfg["timeoutsSeconds"].get("r15bResult", 960))
    shutdown_wait = float(cfg["timeoutsSeconds"]["shutdownWait"])

    proc = subprocess.Popen(
        [str(launcher), str(wsb_file)],
        env=env, cwd=str(scratch_dir),
        stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )
    booted = False
    boot_sec = None
    timed_out = False
    res_sec = None
    while True:
        elapsed = time.monotonic() - t_start
        if (out_dir / "started.json").is_file() and not booted:
            booted = True
            boot_sec = round(elapsed, 2)
        if (out_dir / "result.json").is_file():
            res_sec = round(elapsed, 2)
            break
        if not booted and elapsed > boot_timeout:
            timed_out = True
            break
        if booted and (elapsed - (boot_sec or 0.0)) > run_timeout:
            timed_out = True
            break
        if proc.poll() is not None and elapsed > 15.0 and not wsb.list_sandbox_processes(env):
            break
        time.sleep(0.5)

    try:
        proc.wait(timeout=min(24.0, shutdown_wait))
    except subprocess.TimeoutExpired:
        pass
    launcher_exit = proc.poll()
    wait_end = time.monotonic() + shutdown_wait
    busy = wsb.list_sandbox_processes(env)
    while busy and time.monotonic() < wait_end:
        time.sleep(0.5)
        busy = wsb.list_sandbox_processes(env)

    # Whitelist-only pickup of untrusted guest outputs
    for fname in sorted(ALLOWED_R15B_OUTPUTS):
        fp = out_dir / fname
        if fp.exists() and not wsb.is_reparse_or_symlink(fp) and fp.is_file():
            limit = MAX_RESULTS_ZIP_BYTES if fname == "r15b-results.zip" else 8 * 1024 * 1024
            if fp.stat().st_size <= limit:
                (archive_dir / fname).write_bytes(fp.read_bytes())

    actual_input_snapshot = {p.name: wsb.sha256_file(p) for p in sorted(in_dir.iterdir()) if p.is_file() and not wsb.is_reparse_or_symlink(p)}
    input_unchanged = (actual_input_snapshot == expected_input_snapshot)
    launcher_zero = wsb._whole_number(launcher_exit) and launcher_exit == 0
    cl = None
    auto_cleaned = False
    cl_status = "blocked-not-cleaned"
    if not busy and launcher_zero and input_unchanged:
        cl = wsb.cleanup_scratch(scratch_dir, cfg, env, expected_run_id=run_id)
        auto_cleaned = bool(cl.get("cleaned"))
        cl_status = "auto-cleaned" if auto_cleaned else "cleanup-failed"
    elif busy:
        cl_status = "needs-confirmation-client-running"

    guest_res = None
    if (archive_dir / "result.json").is_file():
        try:
            guest_res = json.loads((archive_dir / "result.json").read_text(encoding="utf-8"))
        except Exception:
            guest_res = None

    host_rec = {
        "schema": "r15b-host/1",
        "runId": run_id,
        "challenge": challenge,
        "mode": "r15b-notifier",
        "expectedDshVersion": PINNED_DSH_VERSION,
        "pinnedTgzSha256": PINNED_TGZ_SHA256,
        "configSha256": config_sha,
        "startedUtc": captured_at,
        "endedUtc": wsb.utc_now(),
        "bootSeconds": boot_sec,
        "elapsedToResultSeconds": res_sec,
        "elapsedTotalSeconds": round(time.monotonic() - t_start, 2),
        "timedOut": timed_out,
        "lateResultObserved": bool(timed_out and (out_dir / "result.json").is_file()),
        "launcherPid": proc.pid,
        "launcherExitCode": launcher_exit,
        "clientPidsAfterWait": busy,
        "inputUnchanged": input_unchanged,
        "automaticCleanup": auto_cleaned,
        "cleanupStatus": cl_status,
        "scratchCleanup": cl,
        "scratchDir": str(scratch_dir) if not auto_cleaned else None,
        "guestOk": bool(guest_res and guest_res.get("ok") is True),
    }
    (archive_dir / "host.json").write_text(json.dumps(host_rec, indent=2), encoding="utf-8")
    passed = bool(host_rec["guestOk"] and input_unchanged and launcher_zero and auto_cleaned and not timed_out)
    print(json.dumps({"runId": run_id, "passed": passed, "host": host_rec, "guest": guest_res}, indent=2))
    return 0 if passed else 3


def run_selftest() -> int:
    results = []

    def rec(name: str, ok: bool, detail: Any = None):
        results.append({"case": name, "passed": bool(ok), "detail": detail})

    base_cfg = {"runtimeSources": {"expectedDshVersion": PINNED_DSH_VERSION}, "pluginContract": {"enabled": False}}
    ok, reasons, info = validate_r15b_request(base_cfg, authorized=True)
    rec("positive_authorized_pinned_r14_rc5", ok and reasons == [], {"reasons": reasons, "info": info})
    ok, reasons, _ = validate_r15b_request(base_cfg, authorized=False)
    rec("reject_missing_authorization", (not ok) and "r15b-explicit-authorization-required" in reasons, reasons)
    cfg_rc4 = {"runtimeSources": {"expectedDshVersion": "0.3.0-rc.4"}}
    ok, reasons, _ = validate_r15b_request(cfg_rc4, authorized=True)
    rec("reject_rc4_version", (not ok) and any("expected-dsh-version" in r for r in reasons), reasons)
    cfg_override = {"runtimeSources": {"expectedDshVersion": PINNED_DSH_VERSION}, "pluginContract": {"archivePath": "C:\\evil.tgz"}}
    ok, reasons, _ = validate_r15b_request(cfg_override, authorized=True)
    rec("reject_arbitrary_plugin_override", (not ok) and "r15b-arbitrary-plugin-contract-override-forbidden" in reasons, reasons)
    cfg_badsha = {"runtimeSources": {"expectedDshVersion": PINNED_DSH_VERSION}, "pluginContract": {"archiveSha256": "0" * 64}}
    ok, reasons, _ = validate_r15b_request(cfg_badsha, authorized=True)
    rec("reject_wrong_plugin_sha256", (not ok) and "r15b-plugin-sha256-not-pinned-r14" in reasons, reasons)

    with tempfile.TemporaryDirectory(prefix="r15b-st-") as td:
        fake_kit = pathlib.Path(td) / "kit"
        fake_kit.mkdir()
        (fake_kit / "MANIFEST.sha256").write_text("", encoding="utf-8")
        ok, reasons, _ = validate_r15b_request(base_cfg, authorized=True, kit_dir=fake_kit)
        rec("reject_tampered_kit_manifest", not ok, reasons)

    all_ok = all(r["passed"] for r in results)
    print(json.dumps({"schema": "r15b-sandbox-selftest/1", "ok": all_ok, "total": len(results), "failed": sum(not r["passed"] for r in results), "cases": results}, indent=2))
    return 0 if all_ok else 1


def main() -> int:
    parser = argparse.ArgumentParser(prog="r15b-sandbox.py")
    parser.add_argument("--config", type=pathlib.Path, default=None)
    sub = parser.add_subparsers(dest="cmd")
    sub.add_parser("check")
    sub.add_parser("selftest")
    p_run = sub.add_parser("run")
    p_run.add_argument("--archive", type=pathlib.Path, required=True)
    p_run.add_argument("--authorize-r15b", action="store_true", default=False)
    args = parser.parse_args()
    cmd = args.cmd or "check"
    if cmd == "selftest":
        return run_selftest()
    cfg_path = args.config or (DEFAULT_CONFIG if DEFAULT_CONFIG.is_file() else TEMPLATE_CONFIG)
    cfg = json.loads(cfg_path.read_text(encoding="utf-8"))
    if cmd == "check":
        ok, reasons, info = validate_r15b_request(cfg, authorized=True)
        print(json.dumps({"cmd": "check", "ok": ok, "reasons": reasons, "info": info}, indent=2))
        return 0 if ok else 2
    if cmd == "run":
        return run_r15b_session(cfg, args.archive, args.authorize_r15b)
    return 2


if __name__ == "__main__":
    sys.exit(main())
