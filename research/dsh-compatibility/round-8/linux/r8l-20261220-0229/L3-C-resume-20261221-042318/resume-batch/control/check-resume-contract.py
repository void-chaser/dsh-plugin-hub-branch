#!/usr/bin/env python3
"""Strict offline validator for L3-C resume Compose JSON and resume-manifest.json."""
import hashlib
import json
import os
import sys
from pathlib import Path, PurePosixPath

BATCH_ID = "r8l-20261220-0229"
RESUME_ID = "resume-20261221-042318"
PROJECT = f"dshhub-linux-ci-{BATCH_ID}-resume"
TEST_IMAGE = f"dshhub-linux-ci:{BATCH_ID}"
CONTAINER_NAME = f"dshhub-linux-ci-{BATCH_ID}-runner-{RESUME_ID}"
EXPECTED_MOUNTS = {
    ("/input", True),
    ("/input/artifacts", True),
    ("/input/first-round-reports", True),
    ("/work", False),
    ("/work/prepare.ok", True),
    ("/work/hosts", True),
    ("/work/trees", True),
    ("/reports", False),
}
MANAGED_TOP_DIRS = {"control", "input", "jobs"}
IGNORED_TOP_DIRS = {"work", "reports"}
EMPTY_STUB_DIRS = {"input/artifacts", "input/first-round-reports"}


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def check_compose_json(data: dict, strict_remote_root: str | None = None) -> list[str]:
    errors = []
    if data.get("name") != PROJECT:
        errors.append(f"project mismatch: {data.get('name')!r} != {PROJECT!r}")
    services = data.get("services") or {}
    if set(services.keys()) != {"runner-resume"}:
        errors.append(f"unexpected services: {sorted(services.keys())}")
        return errors
    svc = services["runner-resume"]
    if svc.get("image") != TEST_IMAGE:
        errors.append(f"image mismatch: {svc.get('image')!r}")
    if svc.get("container_name") != CONTAINER_NAME:
        errors.append(f"container_name mismatch: {svc.get('container_name')!r}")
    if svc.get("pull_policy") != "never":
        errors.append(f"pull_policy must be 'never': {svc.get('pull_policy')!r}")
    if svc.get("user") != "1000:1001":
        errors.append(f"user must be '1000:1001': {svc.get('user')!r}")
    if svc.get("read_only") is not True:
        errors.append("read_only must be true")
    if svc.get("privileged"):
        errors.append("privileged forbidden")
    if "ALL" not in (svc.get("cap_drop") or []):
        errors.append("cap_drop must include ALL")
    if svc.get("cap_add"):
        errors.append("cap_add forbidden")
    if "no-new-privileges:true" not in (svc.get("security_opt") or []):
        errors.append("missing no-new-privileges:true")
    if svc.get("network_mode") != "none":
        errors.append(f"network_mode must be 'none': {svc.get('network_mode')!r}")
    if svc.get("networks"):
        errors.append("networks forbidden on offline runner")
    if svc.get("ports") or svc.get("devices"):
        errors.append("ports/devices forbidden")
    if svc.get("restart") != "no":
        errors.append("restart must be 'no'")
    if int(svc.get("pids_limit") or 0) != 512:
        errors.append(f"pids_limit mismatch: {svc.get('pids_limit')!r}")
    if float(svc.get("cpus") or 0) != 2.0:
        errors.append(f"cpus mismatch: {svc.get('cpus')!r}")
    limit_bytes = 3 * 1024 * 1024 * 1024
    if int(str(svc.get("mem_limit") or 0)) != limit_bytes:
        errors.append(f"mem_limit mismatch: {svc.get('mem_limit')!r}")
    if int(str(svc.get("memswap_limit") or 0)) != limit_bytes:
        errors.append(f"memswap_limit mismatch: {svc.get('memswap_limit')!r}")
    if strict_remote_root:
        base_parent = strict_remote_root.rstrip("/")
        expected_srcs = {
            "/input": f"{base_parent}/{RESUME_ID}/input",
            "/input/artifacts": f"{base_parent}/input/artifacts",
            "/input/first-round-reports": f"{base_parent}/reports",
            "/work": f"{base_parent}/{RESUME_ID}/work",
            "/work/prepare.ok": f"{base_parent}/work/prepare.ok",
            "/work/hosts": f"{base_parent}/work/hosts",
            "/work/trees": f"{base_parent}/work/trees",
            "/reports": f"{base_parent}/{RESUME_ID}/reports",
        }
    else:
        expected_srcs = None
    expected_src_suffixes = {
        "/input": "/input",
        "/input/artifacts": "/input/artifacts",
        "/input/first-round-reports": "/reports",
        "/work": "/work",
        "/work/prepare.ok": "/work/prepare.ok",
        "/work/hosts": "/work/hosts",
        "/work/trees": "/work/trees",
        "/reports": "/reports",
    }
    got_mounts = set()
    for v in (svc.get("volumes") or []):
        if not isinstance(v, dict):
            errors.append(f"unexpected volume format: {v!r}")
            continue
        src = str(v.get("source") or "").replace("\\", "/")
        tgt = str(v.get("target") or "")
        ro = bool(v.get("read_only", False))
        if "docker.sock" in src or "docker.sock" in tgt:
            errors.append("docker.sock mount forbidden")
        if expected_srcs and tgt in expected_srcs and src != expected_srcs[tgt]:
            errors.append(f"remote mount source mismatch for {tgt}: got={src!r} expected={expected_srcs[tgt]!r}")
        elif tgt in expected_src_suffixes and not src.endswith(expected_src_suffixes[tgt]):
            errors.append(f"mount source suffix mismatch for {tgt}: got={src!r} expected suffix={expected_src_suffixes[tgt]!r}")
        got_mounts.add((tgt, ro))
    if got_mounts != EXPECTED_MOUNTS:
        errors.append(f"mounts mismatch got={sorted(got_mounts)} exp={sorted(EXPECTED_MOUNTS)}")
    for k in (svc.get("environment") or {}):
        if "proxy" in k.lower():
            errors.append(f"proxy env forbidden: {k}")
    if svc.get("command") != ["/bin/bash", "/opt/ci/runner.sh"]:
        errors.append(f"unexpected command: {svc.get('command')!r}")
    return errors


def validate_rel(rel: str) -> str | None:
    if not isinstance(rel, str) or not rel or "\x00" in rel or "\\" in rel:
        return f"invalid path: {rel!r}"
    if rel.startswith("/") or (len(rel) >= 2 and rel[1] == ":"):
        return f"absolute path forbidden: {rel!r}"
    p = PurePosixPath(rel)
    if p.is_absolute() or ".." in p.parts or "." in p.parts or str(p) != rel:
        return f"non-normalized path: {rel!r}"
    if p.parts[0] not in MANAGED_TOP_DIRS:
        return f"path outside managed dirs: {rel!r}"
    if rel in ("control/resume-manifest.json", "control/resume-manifest.sha256"):
        return f"manifest self-list forbidden: {rel!r}"
    return None


def check_manifest(root: Path, mpath: Path) -> list[str]:
    errors = []
    if mpath.is_symlink() or not mpath.is_file():
        return [f"manifest missing or symlink: {mpath}"]
    m = json.loads(mpath.read_text(encoding="utf-8"))
    if m.get("batch_id") != BATCH_ID or m.get("resume_id") != RESUME_ID:
        errors.append("batch_id/resume_id mismatch")
    if m.get("status") != "FROZEN_FOR_L3C_RESUME":
        errors.append(f"bad status: {m.get('status')!r}")
    files = m.get("files")
    if not isinstance(files, list) or not files:
        return errors + ["files[] must be non-empty"]
    seen = set()
    for item in files:
        rel = item.get("path")
        perr = validate_rel(rel)
        if perr:
            errors.append(perr)
            continue
        if rel in seen:
            errors.append(f"duplicate path: {rel}")
            continue
        seen.add(rel)
        fp = root / rel
        if fp.is_symlink() or not fp.is_file():
            errors.append(f"missing or symlink: {rel}")
            continue
        if fp.stat().st_size != item.get("bytes"):
            errors.append(f"bytes mismatch: {rel}")
        if sha256_file(fp) != str(item.get("sha256") or "").lower():
            errors.append(f"sha256 mismatch: {rel}")
    actual = set()
    for top in sorted(MANAGED_TOP_DIRS):
        td = root / top
        if not td.is_dir() or td.is_symlink():
            errors.append(f"bad managed dir: {top}")
            continue
        for dp, dns, fns in os.walk(td, followlinks=False):
            p = Path(dp)
            for dn in dns:
                if (p / dn).is_symlink():
                    errors.append(f"symlink dir: {(p/dn).relative_to(root).as_posix()}")
            for fn in fns:
                fp = p / fn
                rel = fp.relative_to(root).as_posix()
                if fp.is_symlink():
                    errors.append(f"symlink file: {rel}")
                    continue
                if rel in ("control/resume-manifest.json", "control/resume-manifest.sha256"):
                    continue
                actual.add(rel)
    for ex in sorted(actual - seen):
        errors.append(f"extra unlisted file: {ex}")
    for entry in root.iterdir():
        if entry.name not in (MANAGED_TOP_DIRS | IGNORED_TOP_DIRS):
            errors.append(f"unexpected top-level entry: {entry.name}")
    return errors


def main() -> int:
    if len(sys.argv) < 3:
        return 64
    mode = sys.argv[1]
    if mode == "--compose-json":
        strict_root = sys.argv[4] if len(sys.argv) >= 5 and sys.argv[3] == "--strict-remote" else None
        errs = check_compose_json(json.loads(Path(sys.argv[2]).read_text(encoding="utf-8")), strict_remote_root=strict_root)
        if errs:
            for e in errs:
                print(f"CONTRACT_FAIL: {e}", file=sys.stderr)
            return 1
        print(f"resume_compose_contract=OK project={PROJECT} container={CONTAINER_NAME} strict_remote={strict_root is not None}")
        return 0
    if mode == "--manifest" and len(sys.argv) == 4:
        errs = check_manifest(Path(sys.argv[2]), Path(sys.argv[3]))
        if errs:
            for e in errs:
                print(f"MANIFEST_FAIL: {e}", file=sys.stderr)
            return 67
        print(f"resume_manifest_ok=OK resume={RESUME_ID}")
        return 0
    return 64


if __name__ == "__main__":
    raise SystemExit(main())
