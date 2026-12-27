#!/usr/bin/env python3
"""Strict offline validator for r8l-20261220-0229 Compose JSON and frozen manifest.json."""
import hashlib
import json
import os
import sys
from pathlib import Path, PurePosixPath

BATCH_ID = "r8l-20261220-0229"
PROJECT = f"dshhub-linux-ci-{BATCH_ID}"
TEST_IMAGE = f"dshhub-linux-ci:{BATCH_ID}"
NET_NAME = f"dshhub-linux-ci-{BATCH_ID}-net"
FINAL_TREE = "a62a25398248f554a7e2ac4c03d10fac79745216"
EXPECTED_MOUNTS = {("/input", True), ("/work", False), ("/reports", False)}
MANAGED_TOP_DIRS = {"control", "input", "jobs"}
IGNORED_TOP_DIRS = {"work", "reports", "attempts", ".root-state"}


def check_compose_json(data: dict) -> list[str]:
    errors = []
    if data.get("name") != PROJECT:
        errors.append(f"project name mismatch: got {data.get('name')!r}, expected {PROJECT!r}")

    services = data.get("services") or {}
    if set(services.keys()) != {"prepare", "runner"}:
        errors.append(f"unexpected services: {sorted(services.keys())}")
        return errors

    for sname in ("prepare", "runner"):
        svc = services[sname]
        if svc.get("image") != TEST_IMAGE:
            errors.append(f"{sname}: image mismatch {svc.get('image')!r}")
        if svc.get("pull_policy") != "never":
            errors.append(f"{sname}: pull_policy must be 'never', got {svc.get('pull_policy')!r}")
        if svc.get("user") != "1000:1001":
            errors.append(f"{sname}: user must be '1000:1001', got {svc.get('user')!r}")
        if svc.get("read_only") is not True:
            errors.append(f"{sname}: read_only must be true")
        if svc.get("privileged"):
            errors.append(f"{sname}: privileged forbidden")
        if "ALL" not in (svc.get("cap_drop") or []):
            errors.append(f"{sname}: cap_drop must include ALL")
        if svc.get("cap_add"):
            errors.append(f"{sname}: cap_add must be empty")
        if "no-new-privileges:true" not in (svc.get("security_opt") or []):
            errors.append(f"{sname}: missing no-new-privileges:true")
        if svc.get("ports"):
            errors.append(f"{sname}: host ports forbidden")
        if svc.get("devices"):
            errors.append(f"{sname}: devices forbidden")
        if svc.get("restart") != "no":
            errors.append(f"{sname}: restart must be 'no'")
        pids = int(svc.get("pids_limit") or 0)
        if pids <= 0 or pids > 512:
            errors.append(f"{sname}: pids_limit out of bounds: {pids}")
        cpus = float(svc.get("cpus") or 0)
        if cpus <= 0 or cpus > 2.0:
            errors.append(f"{sname}: cpus out of bounds: {cpus}")
        mem = svc.get("mem_limit")
        memswap = svc.get("memswap_limit")
        limit_bytes = 3 * 1024 * 1024 * 1024
        if mem in (None, 0, "0") or int(str(mem)) > limit_bytes:
            errors.append(f"{sname}: mem_limit exceeds 3GiB or missing: {mem!r}")
        if memswap in (None, 0, "0") or int(str(memswap)) > int(str(mem or 0)):
            errors.append(f"{sname}: memswap_limit must not exceed mem_limit (no extra swap): {memswap!r} vs {mem!r}")

        got_mounts = set()
        for v in (svc.get("volumes") or []):
            if not isinstance(v, dict):
                errors.append(f"{sname}: unexpected volume format {v!r}")
                continue
            src = str(v.get("source") or "")
            tgt = str(v.get("target") or "")
            ro = bool(v.get("read_only", False))
            if "docker.sock" in src or "docker.sock" in tgt:
                errors.append(f"{sname}: docker socket mount forbidden")
            got_mounts.add((tgt, ro))
        if got_mounts != EXPECTED_MOUNTS:
            errors.append(f"{sname}: mounts mismatch got={sorted(got_mounts)} expected={sorted(EXPECTED_MOUNTS)}")

        for k in (svc.get("environment") or {}):
            if "proxy" in k.lower():
                errors.append(f"{sname}: proxy env forbidden in compose: {k}")

    prep_nets = set((services["prepare"].get("networks") or {}).keys())
    if prep_nets != {"ci-net"}:
        errors.append(f"prepare: expected networks {{'ci-net'}}, got {prep_nets}")
    if services["prepare"].get("network_mode") == "host":
        errors.append("prepare: host network_mode forbidden")
    if services["runner"].get("network_mode") != "none":
        errors.append(f"runner: network_mode must be 'none', got {services['runner'].get('network_mode')!r}")
    if services["runner"].get("networks"):
        errors.append("runner: must not attach to bridge networks")

    nets = data.get("networks") or {}
    if set(nets.keys()) != {"ci-net"} or (nets.get("ci-net") or {}).get("name") != NET_NAME:
        errors.append(f"network name mismatch: {nets}")

    return errors


def validate_rel_path(rel: str) -> str | None:
    if not isinstance(rel, str) or not rel or "\x00" in rel:
        return f"invalid path value: {rel!r}"
    if "\\" in rel:
        return f"backslash forbidden in manifest path: {rel!r}"
    if rel.startswith("/") or (len(rel) >= 2 and rel[1] == ":"):
        return f"absolute path forbidden: {rel!r}"
    p = PurePosixPath(rel)
    if p.is_absolute() or ".." in p.parts or "." in p.parts:
        return f"path traversal or dot segment forbidden: {rel!r}"
    if str(p) != rel:
        return f"non-normalized path forbidden: {rel!r}"
    if p.parts[0] not in MANAGED_TOP_DIRS:
        return f"path outside managed dirs {sorted(MANAGED_TOP_DIRS)}: {rel!r}"
    if rel == "control/manifest.json" or rel == "control/manifest.sha256":
        return f"manifest must not self-list: {rel!r}"
    return None


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def check_manifest(batch_root: Path, manifest_path: Path, verify_files: bool = True) -> list[str]:
    errors = []
    if manifest_path.is_symlink() or not manifest_path.is_file():
        return [f"manifest missing or symlink: {manifest_path}"]
    try:
        m = json.loads(manifest_path.read_text(encoding="utf-8"))
    except Exception as e:
        return [f"manifest invalid JSON: {e}"]

    if m.get("batch_id") != BATCH_ID:
        errors.append(f"batch_id mismatch: {m.get('batch_id')!r}")
    if m.get("status") != "FROZEN_FOR_L3":
        errors.append(f"status must be 'FROZEN_FOR_L3', got {m.get('status')!r}")
    if m.get("final_source_tree") != FINAL_TREE:
        errors.append(f"final_source_tree mismatch: {m.get('final_source_tree')!r}")

    rt = m.get("selected_runtime") or {}
    req_rt = [
        "base_image_ref",
        "base_image_digest",
        "node_version",
        "node_linux_x64_sha256",
        "pnpm_version",
        "pnpm_tarball_url",
        "pnpm_sha512_sri",
        "rc3_dsh_integrity",
        "rc4_dsh_integrity",
        "cordis_421_integrity",
        "rc3_app_boot_integrity",
        "rc4_app_boot_integrity",
        "rc3_web_app_integrity",
        "rc4_web_app_integrity",
        "rc3_skill_fs_integrity",
        "rc4_skill_fs_integrity",
        "rc3_subprocess_local_integrity",
        "rc4_subprocess_local_integrity",
    ]
    for k in req_rt:
        v = rt.get(k)
        if not v or not isinstance(v, str) or "TBD" in v:
            errors.append(f"missing or unconfirmed selected_runtime.{k}: {v!r}")

    if len(m.get("patches") or []) != 6:
        errors.append("manifest must list exactly 6 patches")
    if len(m.get("experimental_artifacts") or []) != 5:
        errors.append("manifest must list exactly 5 experimental artifacts")

    files = m.get("files")
    if not isinstance(files, list) or len(files) == 0:
        errors.append("manifest.files must be a non-empty list")
        return errors

    seen = set()
    for item in files:
        if not isinstance(item, dict):
            errors.append(f"invalid files[] entry: {item!r}")
            continue
        rel = item.get("path")
        perr = validate_rel_path(rel)
        if perr:
            errors.append(perr)
            continue
        if rel in seen:
            errors.append(f"duplicate manifest path: {rel}")
            continue
        seen.add(rel)
        if not isinstance(item.get("bytes"), int) or item["bytes"] < 0:
            errors.append(f"invalid bytes for {rel}: {item.get('bytes')!r}")
            continue
        exp_sha = item.get("sha256")
        if not isinstance(exp_sha, str) or len(exp_sha) != 64:
            errors.append(f"invalid sha256 for {rel}: {exp_sha!r}")
            continue

        if verify_files:
            fp = batch_root / rel
            if fp.is_symlink():
                errors.append(f"symlink forbidden: {rel}")
                continue
            # Also ensure no parent directory inside batch_root is a symlink
            cur = batch_root
            sym_parent = False
            for part in PurePosixPath(rel).parts[:-1]:
                cur = cur / part
                if cur.is_symlink():
                    errors.append(f"symlink parent dir forbidden: {cur}")
                    sym_parent = True
                    break
            if sym_parent:
                continue
            if not fp.is_file():
                errors.append(f"missing file: {rel}")
                continue
            sz = fp.stat().st_size
            got_sha = sha256_file(fp)
            if sz != item["bytes"]:
                errors.append(f"size mismatch {rel}: got={sz} exp={item['bytes']}")
            if got_sha != exp_sha.lower():
                errors.append(f"sha256 mismatch {rel}: got={got_sha} exp={exp_sha}")

    if verify_files:
        # Detect any extra files or symlinks inside managed dirs
        actual = set()
        for top in sorted(MANAGED_TOP_DIRS):
            td = batch_root / top
            if not td.exists():
                errors.append(f"missing managed dir: {top}")
                continue
            if td.is_symlink():
                errors.append(f"symlink managed dir forbidden: {top}")
                continue
            for dirpath, dirnames, filenames in os.walk(td, followlinks=False):
                dp = Path(dirpath)
                for dn in dirnames:
                    sub = dp / dn
                    if sub.is_symlink():
                        errors.append(f"symlink dir forbidden: {sub.relative_to(batch_root).as_posix()}")
                for fn in filenames:
                    fp = dp / fn
                    rel = fp.relative_to(batch_root).as_posix()
                    if fp.is_symlink():
                        errors.append(f"symlink file forbidden: {rel}")
                        continue
                    if rel in ("control/manifest.json", "control/manifest.sha256"):
                        continue
                    actual.add(rel)
        extras = sorted(actual - seen)
        for ex in extras:
            errors.append(f"extra unlisted file: {ex}")
        # Check unexpected top-level entries
        for entry in batch_root.iterdir():
            if entry.name not in (MANAGED_TOP_DIRS | IGNORED_TOP_DIRS):
                errors.append(f"unexpected top-level entry: {entry.name}")

    return errors


def emit_runtime_env(manifest_path: Path) -> list[str]:
    """Emit KEY=VALUE pairs safely after strict validation; non-zero exit if invalid."""
    m = json.loads(manifest_path.read_text(encoding="utf-8"))
    if m.get("status") != "FROZEN_FOR_L3":
        raise SystemExit(f"manifest status must be FROZEN_FOR_L3, got {m.get('status')!r}")
    rt = m.get("selected_runtime") or {}
    mapping = [
        ("BASE_IMAGE_REF", "base_image_ref"),
        ("BASE_IMAGE_DIGEST", "base_image_digest"),
        ("NODE_VERSION", "node_version"),
        ("NODE_SHA256", "node_linux_x64_sha256"),
        ("PNPM_VERSION", "pnpm_version"),
        ("PNPM_TARBALL_URL", "pnpm_tarball_url"),
        ("PNPM_SHA512_SRI", "pnpm_sha512_sri"),
        ("RC3_DSH_INTEGRITY", "rc3_dsh_integrity"),
        ("RC4_DSH_INTEGRITY", "rc4_dsh_integrity"),
        ("CORDIS_421_INTEGRITY", "cordis_421_integrity"),
        ("RC3_APP_BOOT_INTEGRITY", "rc3_app_boot_integrity"),
        ("RC4_APP_BOOT_INTEGRITY", "rc4_app_boot_integrity"),
        ("RC3_WEB_APP_INTEGRITY", "rc3_web_app_integrity"),
        ("RC4_WEB_APP_INTEGRITY", "rc4_web_app_integrity"),
        ("RC3_SKILL_FS_INTEGRITY", "rc3_skill_fs_integrity"),
        ("RC4_SKILL_FS_INTEGRITY", "rc4_skill_fs_integrity"),
        ("RC3_SUBPROCESS_LOCAL_INTEGRITY", "rc3_subprocess_local_integrity"),
        ("RC4_SUBPROCESS_LOCAL_INTEGRITY", "rc4_subprocess_local_integrity"),
    ]
    lines = []
    for env_k, json_k in mapping:
        v = rt.get(json_k)
        if not v or not isinstance(v, str) or "TBD" in v or any(ch in v for ch in ("\n", "\r", "\x00")):
            raise SystemExit(f"invalid or missing selected_runtime.{json_k}: {v!r}")
        lines.append(f"{env_k}={v}")
    return lines


def main() -> int:
    if len(sys.argv) < 3:
        print("usage: check-contract.py (--compose-json <file> | --manifest <root> <manifest.json> | --emit-runtime <manifest.json>)", file=sys.stderr)
        return 64
    mode = sys.argv[1]
    if mode == "--compose-json":
        data = json.loads(Path(sys.argv[2]).read_text(encoding="utf-8"))
        errs = check_compose_json(data)
        if errs:
            for e in errs:
                print(f"CONTRACT_FAIL: {e}", file=sys.stderr)
            return 1
        print(f"compose_contract=OK services=prepare,runner user=1000:1001 caps=ALL=drop network=runner:none,prepare:ci-net project={PROJECT}")
        return 0
    if mode == "--manifest" and len(sys.argv) == 4:
        errs = check_manifest(Path(sys.argv[2]), Path(sys.argv[3]), verify_files=True)
        if errs:
            for e in errs:
                print(f"MANIFEST_FAIL: {e}", file=sys.stderr)
            return 67
        print(f"manifest_ok=OK batch={BATCH_ID}")
        return 0
    if mode == "--emit-runtime":
        lines = emit_runtime_env(Path(sys.argv[2]))
        print("\n".join(lines))
        return 0
    print(f"unknown mode or wrong args: {sys.argv[1:]}", file=sys.stderr)
    return 64


if __name__ == "__main__":
    raise SystemExit(main())
