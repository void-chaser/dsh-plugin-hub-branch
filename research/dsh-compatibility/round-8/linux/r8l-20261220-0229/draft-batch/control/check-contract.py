#!/usr/bin/env python3
"""Offline static contract validator for r8l-20261220-0229 Compose effective JSON & manifest draft."""
import json
import sys
from pathlib import Path

BATCH_ID = "r8l-20261220-0229"
PROJECT = f"dshhub-linux-ci-{BATCH_ID}"
TEST_IMAGE = f"dshhub-linux-ci:{BATCH_ID}"
NET_NAME = f"dshhub-linux-ci-{BATCH_ID}-net"
EXPECTED_MOUNTS = {
    ("/input", True),
    ("/work", False),
    ("/reports", False),
}


def normalize_extra_hosts(val):
    if not val:
        return set()
    if isinstance(val, dict):
        return {f"{k}={v}" for k, v in val.items()}
    if isinstance(val, list):
        return {str(x).replace(":", "=", 1) if "=" not in str(x) else str(x) for x in val}
    raise ValueError(f"unexpected extra_hosts type: {type(val)}")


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
            errors.append(f"{sname}: privileged must not be enabled")
        if "ALL" not in (svc.get("cap_drop") or []):
            errors.append(f"{sname}: cap_drop must include ALL")
        if svc.get("cap_add"):
            errors.append(f"{sname}: cap_add must be empty")
        sec = svc.get("security_opt") or []
        if "no-new-privileges:true" not in sec:
            errors.append(f"{sname}: missing no-new-privileges:true")
        if svc.get("ports"):
            errors.append(f"{sname}: host ports must be empty")
        if svc.get("devices"):
            errors.append(f"{sname}: devices must be empty")
        if svc.get("restart") != "no":
            errors.append(f"{sname}: restart must be 'no'")
        if int(svc.get("pids_limit") or 0) <= 0 or int(svc.get("pids_limit") or 0) > 512:
            errors.append(f"{sname}: pids_limit out of bounds: {svc.get('pids_limit')}")
        cpus = float(svc.get("cpus") or 0)
        if cpus <= 0 or cpus > 2.0:
            errors.append(f"{sname}: cpus out of bounds: {cpus}")
        mem = svc.get("mem_limit")
        if mem in (None, 0, "0") or int(str(mem)) > 3 * 1024 * 1024 * 1024:
            errors.append(f"{sname}: mem_limit exceeds 3GiB or missing: {mem!r}")

        vols = svc.get("volumes") or []
        got_mounts = set()
        for v in vols:
            if isinstance(v, dict):
                src = str(v.get("source") or "")
                tgt = str(v.get("target") or "")
                ro = bool(v.get("read_only", False))
                if "docker.sock" in src or "docker.sock" in tgt:
                    errors.append(f"{sname}: docker socket mount forbidden")
                got_mounts.add((tgt, ro))
            else:
                errors.append(f"{sname}: unexpected volume format {v!r}")
        if got_mounts != EXPECTED_MOUNTS:
            errors.append(f"{sname}: mounts mismatch got={sorted(got_mounts)} expected={sorted(EXPECTED_MOUNTS)}")

        env = svc.get("environment") or {}
        for k in list(env.keys()):
            if "proxy" in k.lower():
                errors.append(f"{sname}: proxy env must not be baked into compose: {k}")

    # Network separation
    prep_nets = set((services["prepare"].get("networks") or {}).keys())
    if prep_nets != {"ci-net"}:
        errors.append(f"prepare: expected networks {{'ci-net'}}, got {prep_nets}")
    if services["prepare"].get("network_mode") == "host":
        errors.append("prepare: host network_mode forbidden")
    if services["runner"].get("network_mode") != "none":
        errors.append(f"runner: network_mode must be 'none', got {services['runner'].get('network_mode')!r}")
    if services["runner"].get("networks"):
        errors.append("runner: must not attach to bridge networks")

    eh = normalize_extra_hosts(services["prepare"].get("extra_hosts"))
    if eh != {"host.docker.internal=host-gateway"}:
        errors.append(f"prepare: unexpected extra_hosts {eh}")

    nets = data.get("networks") or {}
    if set(nets.keys()) != {"ci-net"} or (nets.get("ci-net") or {}).get("name") != NET_NAME:
        errors.append(f"network name mismatch: {nets}")

    return errors


def check_manifest(manifest_path: Path) -> list[str]:
    errors = []
    m = json.loads(manifest_path.read_text(encoding="utf-8"))
    if m.get("batch_id") != BATCH_ID:
        errors.append(f"manifest batch_id mismatch: {m.get('batch_id')!r}")
    if m.get("final_source_tree") != "a62a25398248f554a7e2ac4c03d10fac79745216":
        errors.append("manifest final_source_tree mismatch")
    if len(m.get("patches") or []) != 6:
        errors.append("manifest must list exactly 6 patches")
    if len(m.get("experimental_artifacts") or []) != 5:
        errors.append("manifest must list exactly 5 experimental artifacts")
    return errors


def main() -> int:
    mode = sys.argv[1] if len(sys.argv) > 1 else ""
    target = Path(sys.argv[2]) if len(sys.argv) > 2 else None
    if mode == "--compose-json" and target:
        data = json.loads(target.read_text(encoding="utf-8"))
        errs = check_compose_json(data)
        if errs:
            for e in errs:
                print(f"CONTRACT_FAIL: {e}", file=sys.stderr)
            return 1
        print(f"compose_contract=OK services=prepare,runner user=1000:1001 caps=ALL=drop network=runner:none,prepare:ci-net project={PROJECT}")
        return 0
    if mode == "--manifest" and target:
        errs = check_manifest(target)
        if errs:
            for e in errs:
                print(f"MANIFEST_FAIL: {e}", file=sys.stderr)
            return 1
        print(f"manifest_structure=OK batch={BATCH_ID}")
        return 0
    print("usage: check-contract.py (--compose-json <file> | --manifest <file>)", file=sys.stderr)
    return 64


if __name__ == "__main__":
    raise SystemExit(main())
