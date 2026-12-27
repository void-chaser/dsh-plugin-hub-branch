#!/usr/bin/env python3
"""R15-WSB1 Reusable Windows Sandbox Offline Environment Entrypoint.

Zero third-party dependencies. Compatible with Python 3.10+.
Default command is read-only `check`; never starts Sandbox, browser, or DSH implicitly.
"""
from __future__ import annotations

import argparse
import ctypes
import hashlib
import ipaddress
import io
import json
import math
import os
import pathlib
import re
import secrets
import shutil
import stat
import subprocess
import sys
import tarfile
import tempfile
import time
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from typing import Any

HERE = pathlib.Path(__file__).resolve().parent
GUEST_DIR = HERE / "guest"
DEFAULT_CONFIG = HERE / "config.local.json"
TEMPLATE_CONFIG = HERE / "config.template.json"

ALLOWED_WSB_TAGS = {
    "Configuration",
    "Networking",
    "ClipboardRedirection",
    "PrinterRedirection",
    "AudioInput",
    "VideoInput",
    "VGpu",
    "MemoryInMB",
    "MappedFolders",
    "MappedFolder",
    "HostFolder",
    "SandboxFolder",
    "ReadOnly",
    "LogonCommand",
    "Command",
}
DISABLE_TAGS = [
    "Networking",
    "ClipboardRedirection",
    "PrinterRedirection",
    "AudioInput",
    "VideoInput",
    "VGpu",
]
ALLOWED_OUTPUT_SMOKE = {
    "started.json",
    "network-initial.json",
    "network-final.json",
    "echo.bin",
    "result.json",
}
ALLOWED_OUTPUT_RUNTIME = ALLOWED_OUTPUT_SMOKE | {
    "network-pre-second-launch.json",
    "runtime.json",
    "runtime-driver-stdio.json",
}
MAX_JSON_BYTES = 262_144
MAX_RUNTIME_MANIFEST_BYTES = 16 * 1024 * 1024
HEX32_RE = re.compile(r"^[a-f0-9]{32}$")
ALLOWED_ROUTE_PREFIXES = {
    "127.0.0.0/8",
    "127.0.0.1/32",
    "127.255.255.255/32",
    "::1/128",
    "224.0.0.0/4",
    "255.255.255.255/32",
    "ff00::/8",
}
SITE_LOCAL_TRIO = [
    "fec0:0:0:ffff::1",
    "fec0:0:0:ffff::2",
    "fec0:0:0:ffff::3",
]


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def sha256_file(path: pathlib.Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        while True:
            chunk = f.read(1024 * 1024)
            if not chunk:
                break
            h.update(chunk)
    return h.hexdigest()


def is_reparse_or_symlink(path: pathlib.Path) -> bool:
    st = path.lstat()
    attrs = getattr(st, "st_file_attributes", 0)
    return bool(attrs & stat.FILE_ATTRIBUTE_REPARSE_POINT) or stat.S_ISLNK(st.st_mode)


def check_regular_file(path: pathlib.Path, max_bytes: int | None = None) -> int:
    st = path.lstat()
    attrs = getattr(st, "st_file_attributes", 0)
    if attrs & stat.FILE_ATTRIBUTE_REPARSE_POINT:
        raise ValueError(f"reparse-point-rejected:{path.name}")
    if not stat.S_ISREG(st.st_mode):
        raise ValueError(f"not-regular-file:{path.name}")
    if st.st_nlink != 1:
        raise ValueError(f"hardlink-rejected:{path.name}")
    if max_bytes is not None and st.st_size > max_bytes:
        raise ValueError(f"file-too-large:{path.name}:{st.st_size}")
    return st.st_size


RUNTIME_DELIVERY_NAMES = ("runtime-driver.mjs", "runtime-safety.mjs")


def validate_runtime_delivery(
    inbox_dir: pathlib.Path,
    manifest: dict[str, Any],
    expected_manifest_sha256: str | None = None,
    verify_inbox_files: bool = True,
) -> tuple[bool, list[str], list[dict[str, Any]]]:
    reasons: list[str] = []
    verified: list[dict[str, Any]] = []
    if not isinstance(manifest, dict) or manifest.get("schema") != "r15-runtime-delivery/1":
        return False, ["delivery-schema-invalid"], verified
    if expected_manifest_sha256 is not None:
        if not isinstance(expected_manifest_sha256, str) or not re.fullmatch(r"[0-9a-f]{64}", expected_manifest_sha256):
            return False, ["delivery-expected-digest-invalid"], verified
        canonical = (json.dumps(manifest, indent=2) + "\n").encode("utf-8")
        if sha256_bytes(canonical) != expected_manifest_sha256:
            return False, ["delivery-manifest-digest-mismatch"], verified
    entries = manifest.get("files")
    if not isinstance(entries, list) or len(entries) != len(RUNTIME_DELIVERY_NAMES):
        return False, ["delivery-file-count-invalid"], verified
    seen: set[str] = set()
    for entry in entries:
        if not isinstance(entry, dict) or set(entry) != {"path", "bytes", "sha256"}:
            reasons.append("delivery-entry-shape-invalid")
            continue
        rel = entry["path"]
        size = entry["bytes"]
        digest = entry["sha256"]
        if (not isinstance(rel, str) or rel not in RUNTIME_DELIVERY_NAMES or rel in seen or
                pathlib.PurePosixPath(rel).name != rel or "/" in rel or "\\" in rel or ":" in rel):
            reasons.append("delivery-path-not-allowed")
            continue
        seen.add(rel)
        if isinstance(size, bool) or not isinstance(size, int) or size < 0 or size > 4_194_304:
            reasons.append(f"delivery-size-invalid:{rel}")
            continue
        if not isinstance(digest, str) or not re.fullmatch(r"[0-9a-f]{64}", digest):
            reasons.append(f"delivery-digest-invalid:{rel}")
            continue
        if not verify_inbox_files:
            verified.append({"path": rel, "bytes": size, "sha256": digest})
            continue
        fp = inbox_dir / rel
        try:
            if is_reparse_or_symlink(fp):
                reasons.append(f"delivery-reparse-refused:{rel}")
                continue
            actual_size = check_regular_file(fp, 4_194_304)
            if actual_size != size:
                reasons.append(f"delivery-size-mismatch:{rel}")
            actual_digest = sha256_file(fp)
            if actual_digest != digest:
                reasons.append(f"delivery-digest-mismatch:{rel}")
            verified.append({"path": rel, "bytes": actual_size, "sha256": actual_digest})
        except (OSError, ValueError) as exc:
            reasons.append(f"delivery-file-invalid:{rel}:{type(exc).__name__}")
    if seen != set(RUNTIME_DELIVERY_NAMES):
        reasons.append("delivery-files-missing-or-extra")
    if not verify_inbox_files:
        return not reasons, sorted(set(reasons)), sorted(verified, key=lambda x: x["path"])
    try:
        actual_mjs = {p.name for p in inbox_dir.iterdir() if p.name.lower().endswith(".mjs")}
        if actual_mjs != set(RUNTIME_DELIVERY_NAMES):
            reasons.append("delivery-runtime-modules-unexpected")
    except OSError:
        reasons.append("delivery-inbox-unreadable")
    return not reasons, sorted(set(reasons)), sorted(verified, key=lambda x: x["path"])


def write_runtime_delivery(inbox_dir: pathlib.Path) -> tuple[dict[str, Any], str]:
    files: list[dict[str, Any]] = []
    for rel in RUNTIME_DELIVERY_NAMES:
        src = GUEST_DIR / rel
        data = src.read_bytes()
        (inbox_dir / rel).write_bytes(data)
        files.append({"path": rel, "bytes": len(data), "sha256": sha256_bytes(data)})
    manifest = {"schema": "r15-runtime-delivery/1", "files": files}
    raw = (json.dumps(manifest, indent=2) + "\n").encode("utf-8")
    return manifest, sha256_bytes(raw)


def build_host_env() -> dict[str, str]:
    allow = (
        "SystemRoot",
        "WINDIR",
        "TEMP",
        "TMP",
        "LOCALAPPDATA",
        "APPDATA",
        "USERPROFILE",
        "ProgramData",
        "ProgramFiles",
        "ProgramFiles(x86)",
        "SystemDrive",
        "COMSPEC",
    )
    env = {k: os.environ[k] for k in allow if k in os.environ}
    windir = env.get("WINDIR") or env.get("SystemRoot") or r"C:\Windows"
    env["PATH"] = rf"{windir}\system32;{windir};{windir}\System32\WindowsPowerShell\v1.0"
    return env


def list_sandbox_processes(env: dict[str, str]) -> list[dict[str, Any]]:
    ps = (
        "[Console]::OutputEncoding=[Text.Encoding]::UTF8; "
        "$p=@(Get-Process -Name 'WindowsSandbox*' -ErrorAction SilentlyContinue | "
        "ForEach-Object { [ordered]@{pid=[int]$_.Id;name=$_.ProcessName;"
        "startTimeUtc=if($_.StartTime){$_.StartTime.ToUniversalTime().ToString('o')}else{$null}} }); "
        "ConvertTo-Json -InputObject $p -Compress"
    )
    res = subprocess.run(
        [r"C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe", "-NoLogo", "-NoProfile", "-NonInteractive", "-Command", ps],
        env=env,
        capture_output=True,
        encoding="utf-8",
        errors="replace",
        timeout=20,
    )
    if res.returncode != 0:
        raise RuntimeError(f"failed-to-query-sandbox-processes:exit={res.returncode}")
    txt = (res.stdout or "").strip()
    if not txt:
        return []
    data = json.loads(txt)
    return data if isinstance(data, list) else [data]


def load_config(config_path: pathlib.Path | None) -> dict[str, Any]:
    target = config_path or (DEFAULT_CONFIG if DEFAULT_CONFIG.is_file() else TEMPLATE_CONFIG)
    if not target.is_file():
        raise FileNotFoundError(f"config-not-found:{target}")
    cfg = json.loads(target.read_text(encoding="utf-8"))
    if cfg.get("schemaVersion") != 1:
        raise ValueError(f"unsupported-config-schema:{cfg.get('schemaVersion')}")
    return cfg


def ensure_plugin_contract_blocked(cfg: dict[str, Any]) -> None:
    pc = cfg.get("pluginContract") or {}
    if (
        pc.get("enabled")
        or pc.get("authorized")
        or pc.get("archivePath")
        or pc.get("testScript")
        or pc.get("resultDir")
    ):
        raise ValueError("plugin-execution-blocked-in-r15-wsb1")


def is_sensitive_host_path(path: pathlib.Path) -> bool:
    s = str(path.resolve()).rstrip("\\/").lower()
    if len(s) <= 3:  # drive root e.g. c: or d:
        return True
    blocked_exact_or_prefix = [
        r"c:\windows",
        r"c:\program files",
        r"c:\program files (x86)",
        r"c:\users",
        r"d:\apps",
        r"WORKSPACE/dsh-plugin-hub",
    ]
    for b in blocked_exact_or_prefix:
        if s == b or s.startswith(b + "\\"):
            return True
    if "\\.dsh" in s or s.endswith("\\.dsh"):
        return True
    return False


def validate_mapping_path(raw: str, label: str, *, must_exist: bool = False) -> pathlib.Path:
    if not raw or raw.startswith("\\\\") or raw.startswith("//"):
        raise ValueError(f"unc-or-empty-path-rejected:{label}")
    p = pathlib.Path(raw)
    if not p.is_absolute():
        raise ValueError(f"relative-path-rejected:{label}")
    resolved = p.resolve()
    if is_sensitive_host_path(resolved):
        raise ValueError(f"sensitive-host-path-rejected:{label}")
    if must_exist:
        if not p.exists():
            raise ValueError(f"mapping-path-missing:{label}")
        if is_reparse_or_symlink(p):
            raise ValueError(f"reparse-mapping-rejected:{label}")
        if not p.is_dir():
            raise ValueError(f"mapping-not-directory:{label}")
    return resolved


def validate_wsb_xml(
    xml_bytes: bytes,
    expected_input: pathlib.Path | None = None,
    expected_output: pathlib.Path | None = None,
    expected_memory_mb: int | None = None,
    *,
    check_paths_exist: bool = False,
) -> dict[str, Any]:
    root = ET.fromstring(xml_bytes)
    if root.tag != "Configuration":
        raise ValueError(f"wsb-root-invalid:{root.tag}")

    seen_top: dict[str, int] = {}
    for child in list(root):
        if child.tag not in ALLOWED_WSB_TAGS:
            raise ValueError(f"wsb-unexpected-tag:{child.tag}")
        seen_top[child.tag] = seen_top.get(child.tag, 0) + 1
        if seen_top[child.tag] > 1:
            raise ValueError(f"wsb-duplicate-tag:{child.tag}")

    for tag in DISABLE_TAGS:
        val = root.findtext(tag)
        if val != "Disable":
            raise ValueError(f"wsb-security-tag-not-disabled:{tag}={val}")

    mem_text = root.findtext("MemoryInMB")
    if not mem_text or not mem_text.isdigit():
        raise ValueError(f"wsb-memory-invalid:{mem_text}")
    mem_mb = int(mem_text)
    if mem_mb < 2048 or mem_mb > 16384:
        raise ValueError(f"wsb-memory-out-of-range:{mem_mb}")
    if expected_memory_mb is not None and mem_mb != expected_memory_mb:
        raise ValueError(f"wsb-memory-mismatch:{mem_mb}!={expected_memory_mb}")

    mapped = root.find("MappedFolders")
    if mapped is None:
        raise ValueError("wsb-missing-mapped-folders")
    entries = list(mapped)
    if len(entries) != 2:
        raise ValueError(f"wsb-mapped-folder-count-invalid:{len(entries)}")

    found: dict[str, tuple[pathlib.Path, str]] = {}
    for entry in entries:
        if entry.tag != "MappedFolder":
            raise ValueError(f"wsb-invalid-map-child:{entry.tag}")
        child_tags = [c.tag for c in list(entry)]
        if len(child_tags) != len(set(child_tags)):
            raise ValueError("wsb-duplicate-mapped-field")
        if set(child_tags) != {"HostFolder", "SandboxFolder", "ReadOnly"}:
            raise ValueError(f"wsb-invalid-map-fields:{child_tags}")
        hf = entry.findtext("HostFolder") or ""
        sf = entry.findtext("SandboxFolder") or ""
        ro = entry.findtext("ReadOnly") or ""
        if sf not in (r"C:\WSBInput", r"C:\WSBOutput"):
            raise ValueError(f"wsb-unexpected-sandbox-folder:{sf}")
        if sf in found:
            raise ValueError(f"wsb-duplicate-sandbox-folder:{sf}")
        resolved_hf = validate_mapping_path(hf, sf, must_exist=check_paths_exist)
        found[sf] = (resolved_hf, ro)

    if found[r"C:\WSBInput"][1] != "true":
        raise ValueError("wsb-input-must-be-readonly")
    if found[r"C:\WSBOutput"][1] != "false":
        raise ValueError("wsb-output-must-be-writable")

    in_path = found[r"C:\WSBInput"][0]
    out_path = found[r"C:\WSBOutput"][0]
    if in_path == out_path or in_path in out_path.parents or out_path in in_path.parents:
        raise ValueError("wsb-mapped-folders-overlap-or-nested")
    if expected_input is not None and in_path != expected_input.resolve():
        raise ValueError("wsb-input-path-mismatch")
    if expected_output is not None and out_path != expected_output.resolve():
        raise ValueError("wsb-output-path-mismatch")

    cmd_node = root.find("LogonCommand")
    if cmd_node is None or [c.tag for c in list(cmd_node)] != ["Command"]:
        raise ValueError("wsb-invalid-logon-command")
    cmd_text = cmd_node.findtext("Command") or ""
    if r"C:\WSBInput\bootstrap.ps1" not in cmd_text:
        raise ValueError("wsb-logon-command-must-invoke-bootstrap")

    return {
        "memoryMB": mem_mb,
        "inputHostFolder": str(in_path),
        "outputHostFolder": str(out_path),
        "networking": "Disable",
    }


def build_wsb_xml(input_dir: pathlib.Path, output_dir: pathlib.Path, memory_mb: int) -> bytes:
    root = ET.Element("Configuration")
    for tag in DISABLE_TAGS:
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
        '-Command "& ([scriptblock]::Create([IO.File]::ReadAllText(\'C:\\WSBInput\\bootstrap.ps1\',[Text.Encoding]::UTF8)))"'
    )
    ET.indent(root)
    xml_bytes = ET.tostring(root, encoding="utf-8", xml_declaration=False)
    validate_wsb_xml(xml_bytes, input_dir, output_dir, memory_mb, check_paths_exist=True)
    return xml_bytes


def _canonical_dns_address(raw: Any) -> str | None:
    if not isinstance(raw, str):
        return None
    compact = raw.strip().lower().split("%", 1)[0].strip("[]")
    try:
        return ipaddress.ip_address(compact).compressed
    except ValueError:
        return None


def _dns_egress_safety_reasons(
    snap: dict[str, Any],
    dns: dict[str, Any],
    nets: Any,
    routes_all_allowed: bool,
    *,
    expected_classification: str,
) -> list[str]:
    reasons: list[str] = []
    if not routes_all_allowed:
        reasons.append("isolation-dns-route-safety-unproven")
    if (not isinstance(nets, list) or len(nets) != 1 or not isinstance(nets[0], dict) or
            nets[0].get("type") != "Loopback" or nets[0].get("state") != "Up" or
            nets[0].get("nonLoopbackUnicastCount") != 0 or nets[0].get("gatewayCount") != 0):
        reasons.append("isolation-dns-loopback-uniqueness-unproven")
    if (snap.get("tunnels") or {}).get("tunnelInterfaceCount") != 0:
        reasons.append("isolation-dns-tunnel-present")
    for key in ("activeNonLoopbackIps", "nonLoopbackLinks", "adapterUpCount", "forwardingCount"):
        if snap.get(key) != 0:
            reasons.append(f"isolation-dns-egress-counter-nonzero:{key}")
    proxy = snap.get("proxy") or {}
    if (proxy.get("envProxyCount") != 0 or proxy.get("userProxyEnabled") is not False or
            proxy.get("userAutoConfigUrl") is not False or proxy.get("winhttpExitCode") != 0 or
            proxy.get("winhttpDirect") is not True):
        reasons.append("isolation-dns-proxy-or-forwarding-active")
    if dns.get("hasRouteToSiteLocalTrio") is not False:
        reasons.append("isolation-dns-site-local-reachability-not-disproven")
    if dns.get("classification") != expected_classification:
        reasons.append("isolation-dns-classification-mismatch")
    return reasons


def _verify_guest_dns_policy(
    snap: dict[str, Any],
    dns: dict[str, Any],
    nets: Any,
    loop_v4: Any,
    loop_v6: Any,
    routes_all_allowed: bool,
) -> tuple[list[str], bool]:
    reasons: list[str] = []
    for flag in ("dotnetReadOk", "systemReadOk", "registryReadOk"):
        if dns.get(flag) is not True:
            reasons.append("isolation-dns-read-error")
    owners = {idx for idx in (loop_v4, loop_v6) if isinstance(idx, int) and not isinstance(idx, bool) and idx > 0}

    def read_addresses(records: Any, source: str) -> list[str]:
        if not isinstance(records, list):
            reasons.append(f"isolation-dns-{source}-records-missing")
            return []
        found: list[str] = []
        for record in records:
            if (not isinstance(record, dict) or not isinstance(record.get("addresses"), list) or
                    not isinstance(record.get("interfaceIndex"), int) or isinstance(record.get("interfaceIndex"), bool) or
                    record.get("interfaceIndex") not in owners):
                reasons.append(f"isolation-dns-{source}-ownership-unproven")
                continue
            if source == "dotnet" and record.get("interfaceType") != "Loopback":
                reasons.append("isolation-dns-dotnet-record-not-loopback")
            if source == "dotnet" and record.get("state") != "Up":
                reasons.append("isolation-dns-dotnet-record-not-active")
            for raw in record["addresses"]:
                canonical = _canonical_dns_address(raw)
                if canonical is None:
                    reasons.append("isolation-dns-address-unparseable")
                else:
                    found.append(canonical)
        return sorted(set(found))

    dn_addr = read_addresses(dns.get("dotnetRecords"), "dotnet")
    sys_addr = read_addresses(dns.get("systemRecords"), "system")
    allowed = set(SITE_LOCAL_TRIO)
    outside = sorted((set(dn_addr) | set(sys_addr)) - allowed)
    if outside:
        reasons.append("isolation-dns-outside-site-local-trio")
    if dn_addr != sys_addr:
        reasons.append("isolation-dns-sources-disagree")
    reg_records = dns.get("registryRecords")
    registry_values: list[str] = []
    if not isinstance(reg_records, list):
        reasons.append("isolation-dns-registry-records-missing")
        reg_records = []
    for record in reg_records:
        if (not isinstance(record, dict) or record.get("source") not in ("manual", "dhcp") or
                not isinstance(record.get("addresses"), list)):
            reasons.append("isolation-dns-registry-record-invalid")
            continue
        for raw in record["addresses"]:
            canonical = _canonical_dns_address(raw)
            if canonical not in allowed:
                reasons.append("isolation-external-dns-registry")
            else:
                registry_values.append(canonical)
    if dn_addr != sys_addr or outside or reasons:
        return sorted(set(reasons)), False
    raw_set = set(dn_addr)
    declared_lists = [
        dns.get("dotnetAddresses"),
        dns.get("systemAddresses"),
        ((nets[0] if isinstance(nets, list) and len(nets) == 1 and isinstance(nets[0], dict) else {}).get("dns")),
    ]
    for declared in declared_lists:
        if not isinstance(declared, list):
            reasons.append("isolation-dns-declared-summary-missing-or-invalid")
            continue
        normalized = [_canonical_dns_address(value) for value in declared]
        if any(value is None for value in normalized) or set(normalized) != raw_set or len(normalized) != len(raw_set):
            reasons.append("isolation-dns-raw-summary-contradiction")
    if dns.get("sourcesMatch") is not True or dns.get("externalRegistryCount") != 0:
        reasons.append("isolation-dns-declared-summary-contradiction")
    if reasons:
        return sorted(set(reasons)), False
    if dn_addr == []:
        if reg_records or registry_values:
            reasons.append("isolation-dns-registry-present-with-empty-sources")
        # Empty DNS records are only acceptable when this same snapshot independently proves
        # that only loopback exists, both stacks route locally, and no other egress exists.
        reasons.extend(_dns_egress_safety_reasons(
            snap, dns, nets, routes_all_allowed, expected_classification="none"
        ))
        return sorted(set(reasons)), not reasons
    if dn_addr != sorted(SITE_LOCAL_TRIO):
        reasons.append("isolation-dns-not-exact-site-local-trio")
    reasons.extend(_dns_egress_safety_reasons(
        snap, dns, nets, routes_all_allowed, expected_classification="site-local-trio-no-route"
    ))
    if dns.get("sourcesMatch") is not True or dns.get("externalRegistryCount") != 0:
        reasons.append("isolation-dns-declared-summary-contradiction")
    return sorted(set(reasons)), not reasons


def verify_isolation_snapshot(snap: dict[str, Any], expected_run_id: str, expected_phase: str) -> tuple[bool, list[str]]:
    reasons: list[str] = []
    if not isinstance(snap, dict):
        return False, ["isolation-not-object"]
    if snap.get("schema") != "r15wsb1-isolation/1":
        reasons.append("isolation-schema-invalid")
    if snap.get("id") != expected_run_id:
        reasons.append("isolation-runid-mismatch")
    if snap.get("phase") != expected_phase:
        reasons.append("isolation-phase-mismatch")
    if snap.get("errors"):
        reasons.append("isolation-errors-present")
    if snap.get("reasons"):
        reasons.append("isolation-guest-reasons-present")
    if not snap.get("ok"):
        reasons.append("isolation-not-ok")

    gi = snap.get("guestIdentity") or {}
    if not gi.get("isWdag") or not gi.get("profileIsWdag"):
        reasons.append("isolation-not-wdag-guest")

    nets = snap.get("net")
    if not isinstance(nets, list) or len(nets) != 1:
        reasons.append("isolation-net-count-not-1")
        loop_v4 = loop_v6 = None
    else:
        n0 = nets[0]
        if not isinstance(n0, dict):
            reasons.append("isolation-net-entry-not-object")
            n0 = {}
        if n0.get("type") != "Loopback":
            reasons.append("isolation-nic-not-loopback")
        if n0.get("nonLoopbackUnicastCount") != 0:
            reasons.append("isolation-non-loopback-unicast")
        if n0.get("gatewayCount") != 0:
            reasons.append("isolation-gateway-present")
        loop_v4 = n0.get("v4Index")
        loop_v6 = n0.get("v6Index")
        if not isinstance(loop_v4, int) or loop_v4 <= 0 or not isinstance(loop_v6, int) or loop_v6 <= 0:
            reasons.append("isolation-missing-dynamic-ifindex")

    routes = snap.get("routes")
    routes_all_allowed = isinstance(routes, list) and len(routes) > 0
    if not isinstance(routes, list) or len(routes) == 0:
        reasons.append("isolation-routes-empty")
    else:
        for rt in routes:
            if not isinstance(rt, dict):
                reasons.append("isolation-route-entry-not-object")
                routes_all_allowed = False
                continue
            fam = rt.get("family")
            idx = rt.get("ifIndex")
            expected_idx = loop_v4 if fam == "IPv4" else (loop_v6 if fam == "IPv6" else None)
            if expected_idx is None or idx != expected_idx:
                reasons.append("isolation-route-non-loopback-ifindex")
                routes_all_allowed = False
            if not rt.get("isLoopbackIf") or not rt.get("isLocalNextHop"):
                reasons.append("isolation-route-not-local-loopback")
                routes_all_allowed = False
            if rt.get("prefix") not in ALLOWED_ROUTE_PREFIXES:
                reasons.append("isolation-route-prefix-disallowed")
                routes_all_allowed = False

    dns = snap.get("dns")
    if not isinstance(dns, dict):
        reasons.append("isolation-dns-summary-missing-or-invalid")
        dns = {}
    dns_reasons, dns_accepted = _verify_guest_dns_policy(
        snap, dns, nets, loop_v4, loop_v6, routes_all_allowed
    )
    reasons.extend(dns_reasons)
    if dns_accepted and dns.get("classification") not in ("none", "site-local-trio-no-route"):
        reasons.append("isolation-dns-classification-disallowed")

    for k in ("activeNonLoopbackIps", "nonLoopbackLinks", "adapterUpCount", "forwardingCount"):
        if snap.get(k) != 0:
            reasons.append(f"isolation-{k}-nonzero")

    proxy = snap.get("proxy") or {}
    if proxy.get("envProxyCount") != 0 or proxy.get("userProxyEnabled") is not False or proxy.get("userAutoConfigUrl") is not False:
        reasons.append("isolation-proxy-active")
    if proxy.get("winhttpExitCode") != 0 or proxy.get("winhttpDirect") is not True:
        reasons.append("isolation-winhttp-not-direct")

    tunnels = snap.get("tunnels") or {}
    if tunnels.get("tunnelInterfaceCount") != 0:
        reasons.append("isolation-tunnel-present")

    return len(reasons) == 0, sorted(set(reasons))


def build_synthetic_tgz(dest: pathlib.Path) -> str:
    pkg_json = json.dumps(
        {
            "name": "wsb-synthetic-pkg",
            "version": "0.0.0",
            "private": True,
            "main": "index.js",
            "description": "R15-WSB1 zero-dependency zero-script synthetic offline pnpm test package",
        },
        indent=2,
    ).encode("utf-8")
    index_js = b"module.exports = 'WSB_SYNTHETIC_OK';\n"
    buf = io.BytesIO()
    with tarfile.open(fileobj=buf, mode="w:gz") as tf:
        for name, data in (("package/package.json", pkg_json), ("package/index.js", index_js)):
            info = tarfile.TarInfo(name=name)
            info.size = len(data)
            info.mode = 0o644
            info.mtime = 1700000000
            tf.addfile(info, io.BytesIO(data))
    raw = buf.getvalue()
    dest.write_bytes(raw)
    return sha256_bytes(raw)


def stage_runtime_zip(cfg: dict[str, Any], zip_path: pathlib.Path, synth_path: pathlib.Path) -> dict[str, Any]:
    import zipfile

    rs = cfg["runtimeSources"]
    dsh_dir_raw = rs.get("dshDesktopDir", "")
    if "<REPLACE_WITH" in dsh_dir_raw:
        raise ValueError("runtime-config-contains-placeholder")
    dsh_dir = pathlib.Path(dsh_dir_raw).resolve()
    if not dsh_dir.is_dir():
        raise FileNotFoundError(f"dsh-desktop-dir-missing:{dsh_dir}")
    excludes = {p.replace("\\", "/").strip("/").lower() for p in (rs.get("excludeRelativePaths") or [])}
    host_node_raw = rs.get("hostNodeExe") or ""
    host_node = pathlib.Path(host_node_raw).resolve() if host_node_raw and "<" not in host_node_raw else None

    key_rel_map = {
        "dsh-desktop/DeepSeek Harness.exe": dsh_dir / "DeepSeek Harness.exe",
        "dsh-desktop/resources/app.asar": dsh_dir / "resources" / "app.asar",
        "dsh-desktop/resources/runtime/primary-runtime/dependencies/node/bin/node.exe": dsh_dir / "resources" / "runtime" / "primary-runtime" / "dependencies" / "node" / "bin" / "node.exe",
        "dsh-desktop/resources/runtime/primary-runtime/dependencies/pnpm/bin/pnpm.mjs": dsh_dir / "resources" / "runtime" / "primary-runtime" / "dependencies" / "pnpm" / "bin" / "pnpm.mjs",
    }
    key_hashes: dict[str, str] = {}
    for arc_name, src in key_rel_map.items():
        if not src.is_file():
            raise FileNotFoundError(f"required-runtime-binary-missing:{src}")
        key_hashes[arc_name] = sha256_file(src)
    if host_node and host_node.is_file():
        key_hashes["host-node/node.exe"] = sha256_file(host_node)

    synth_sha = build_synthetic_tgz(synth_path)

    t0 = time.monotonic()
    total_files = 0
    total_bytes = 0
    file_manifest: list[dict[str, Any]] = []

    def record_member(source: pathlib.Path, arc: str) -> None:
        nonlocal total_files, total_bytes
        size = source.stat().st_size
        zf.write(source, arcname=arc)
        file_manifest.append({"path": arc, "bytes": size, "sha256": sha256_file(source)})
        total_files += 1
        total_bytes += size

    # ZIP_STORED avoids CPU overhead on NVMe SSD while creating one clean transfer artifact.
    with zipfile.ZipFile(zip_path, mode="w", compression=zipfile.ZIP_STORED, allowZip64=True) as zf:
        for root, dirs, files in os.walk(dsh_dir, followlinks=False):
            root_p = pathlib.Path(root)
            rel_root = root_p.relative_to(dsh_dir).as_posix()
            if rel_root != "." and rel_root.lower() in excludes:
                dirs[:] = []
                continue
            dirs[:] = [
                d
                for d in sorted(dirs)
                if not is_reparse_or_symlink(root_p / d)
                and (f"{rel_root}/{d}" if rel_root != "." else d).lower() not in excludes
            ]
            for fname in sorted(files):
                fpath = root_p / fname
                if is_reparse_or_symlink(fpath):
                    raise ValueError(f"runtime-source-symlink-rejected:{fpath}")
                rel = fpath.relative_to(dsh_dir).as_posix()
                if rel.lower() in excludes:
                    continue
                record_member(fpath, f"dsh-desktop/{rel}")
        if host_node and host_node.is_file():
            if is_reparse_or_symlink(host_node):
                raise ValueError("host-node-symlink-rejected")
            record_member(host_node, "host-node/node.exe")
    pack_ms = round((time.monotonic() - t0) * 1000)
    zip_sha = sha256_file(zip_path)
    zip_size = zip_path.stat().st_size
    return {
        "schema": "r15wsb1-runtime-manifest/1",
        "createdUtc": utc_now(),
        "zipSha256": zip_sha,
        "zipBytes": zip_size,
        "totalFiles": total_files,
        "totalBytes": total_bytes,
        "fileManifest": file_manifest,
        "packMs": pack_ms,
        "excludedPaths": sorted(excludes),
        "syntheticPkgSha256": synth_sha,
        "keyBinarySha256": key_hashes,
        "expectedVersions": {
            "dsh": rs.get("expectedDshVersion"),
            "node": rs.get("expectedNodeVersion"),
            "pnpm": rs.get("expectedPnpmVersion"),
            "hostNode": rs.get("expectedHostNodeVersion") if host_node and host_node.is_file() else None,
        },
    }


def query_host_status(cfg: dict[str, Any], env: dict[str, str]) -> dict[str, Any]:
    ps = r"""
[Console]::OutputEncoding=[Text.Encoding]::UTF8
$os = Get-CimInstance Win32_OperatingSystem
$cs = Get-CimInstance Win32_ComputerSystem
$feat = Get-CimInstance Win32_OptionalFeature -Filter "Name='Containers-DisposableClientVM'"
$disk = Get-PSDrive D -ErrorAction SilentlyContinue
[ordered]@{
  osCaption = $os.Caption
  osVersion = $os.Version
  buildNumber = $os.BuildNumber
  ubr = (Get-ItemProperty -LiteralPath 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion').UBR
  hypervisorPresent = [bool]$cs.HypervisorPresent
  totalMemGB = [math]::Round($cs.TotalPhysicalMemory / 1GB, 2)
  freeMemGB = [math]::Round($os.FreePhysicalMemory / 1MB, 2)
  diskDFreeGB = if ($disk) { [math]::Round($disk.Free / 1GB, 2) } else { $null }
  wsbInstallState = if ($feat) { [int]$feat.InstallState } else { -1 }
  cbsRebootPending = [bool](Test-Path 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Component Based Servicing\RebootPending')
  wuRebootRequired = [bool](Test-Path 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\WindowsUpdate\Auto Update\RebootRequired')
} | ConvertTo-Json -Compress
"""
    res = subprocess.run(
        [r"C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe", "-NoLogo", "-NoProfile", "-NonInteractive", "-Command", ps],
        env=env,
        capture_output=True,
        encoding="utf-8",
        errors="replace",
        timeout=25,
    )
    if res.returncode != 0:
        raise RuntimeError(f"host-preflight-query-failed:{res.returncode}")
    info = json.loads(res.stdout.strip())
    launcher = pathlib.Path(cfg["launcherPath"])
    info["launcherPath"] = str(launcher)
    info["launcherExists"] = launcher.is_file()
    busy_procs = list_sandbox_processes(env)
    info["wsbProcCount"] = len(busy_procs)
    info["wsbProcs"] = busy_procs

    # Runtime source existence check (read-only)
    rs = cfg["runtimeSources"]
    dsh_dir_raw = rs.get("dshDesktopDir", "")
    dsh_exists = False
    dsh_layout = {}
    if dsh_dir_raw and "<REPLACE_WITH" not in dsh_dir_raw:
        dd = pathlib.Path(dsh_dir_raw)
        dsh_exists = dd.is_dir()
        if dsh_exists:
            dsh_layout = {
                "electronExe": (dd / "DeepSeek Harness.exe").is_file(),
                "appAsar": (dd / "resources" / "app.asar").is_file(),
                "bundledNode": (dd / "resources" / "runtime" / "primary-runtime" / "dependencies" / "node" / "bin" / "node.exe").is_file(),
                "bundledPnpm": (dd / "resources" / "runtime" / "primary-runtime" / "dependencies" / "pnpm" / "bin" / "pnpm.mjs").is_file(),
            }
    info["runtimeSources"] = {
        "dshDesktopDirExists": dsh_exists,
        "layout": dsh_layout,
        "hostNodeExists": bool(rs.get("hostNodeExe") and "<" not in rs.get("hostNodeExe", "") and pathlib.Path(rs["hostNodeExe"]).is_file()),
    }

    blockers = []
    if info["wsbInstallState"] != 1:
        blockers.append("wsb-feature-not-enabled")
    if not info["hypervisorPresent"]:
        blockers.append("hypervisor-not-present")
    if info["cbsRebootPending"] or info["wuRebootRequired"]:
        blockers.append("reboot-pending")
    if not info["launcherExists"]:
        blockers.append("launcher-missing")
    if info["wsbProcCount"] > 0:
        blockers.append("existing-sandbox-instance-running")
    if (info["freeMemGB"] or 0) < 4.5:
        blockers.append("low-free-memory")
    if (info["diskDFreeGB"] or 0) < 5.0:
        blockers.append("low-disk-free")
    info["blockers"] = blockers
    info["readyForSmoke"] = len(blockers) == 0
    info["readyForRuntime"] = len(blockers) == 0 and dsh_exists and all(dsh_layout.values()) and (info["freeMemGB"] or 0) >= 8.5
    return info


def read_safe_json(path: pathlib.Path, max_bytes: int = MAX_JSON_BYTES) -> dict[str, Any]:
    check_regular_file(path, max_bytes)
    return json.loads(path.read_text(encoding="utf-8"))


_OFFICIAL_RELEASE_SCHEMA = "r15-official-dispose/2"
_RUNPROFILE_RELEASE_SCHEMA = "r15-official-runprofile-dispose/1"
_RUNPROFILE_OBSERVER_VERSION = "0.3.0-rc.4"
_RUNPROFILE_OK_REASON = "official-runprofile-shutdown-resolved-before-exit"
_STOP_RECEIPT_SCHEMA = "r15wsb2-stop/3"
_STOP_OK_REASON = "official-dispose-resolved-before-exit"


def _finite_number(value: Any) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)


def _whole_number(value: Any) -> bool:
    return isinstance(value, int) and not isinstance(value, bool)


def _runtime_release_reasons(stop: Any, expected_label: str) -> list[str]:
    p = f"release:{expected_label}"
    if not isinstance(stop, dict) or stop.get("schema") != _STOP_RECEIPT_SCHEMA:
        return [f"{p}:missing-or-unknown-receipt"]
    reasons: list[str] = []
    if stop.get("label") != expected_label:
        reasons.append(f"{p}:label-mismatch")
    pid = stop.get("pid")
    if not _whole_number(pid) or pid <= 0:
        return reasons + [f"{p}:pid-unobserved"]
    requested = stop.get("requestedAtMs")
    finished = stop.get("finishedAtMs")
    exit_at = stop.get("exitObservedAtMs")
    if not _finite_number(requested) or not _finite_number(finished) or requested < 0 or finished < requested:
        reasons.append(f"{p}:request-window-invalid")
    if not isinstance(stop.get("attempts"), list):
        reasons.append(f"{p}:attempt-log-invalid")
    if stop.get("exitObserved") is not True:
        reasons.append(f"{p}:exit-not-observed")
    if stop.get("aliveAfter") is not False:
        reasons.append(f"{p}:process-still-alive")
    if stop.get("forceKilled") is not False:
        reasons.append(f"{p}:force-kill-used")
    if stop.get("signalCode") is not None:
        reasons.append(f"{p}:terminated-by-signal")
    exit_code = stop.get("exitCode")
    if not _whole_number(exit_code) or exit_code == 130 or exit_code != 0:
        reasons.append(f"{p}:exit-not-clean-zero")
    if (not _finite_number(exit_at) or not _finite_number(requested) or not _finite_number(finished) or
            exit_at < requested or exit_at > finished):
        reasons.append(f"{p}:exit-timing-unobserved")
    ev = stop.get("completionEvidence")
    if not isinstance(ev, dict):
        return reasons + [f"{p}:official-dispose-completion-unobserved"]
    if ev.get("schema") == _RUNPROFILE_RELEASE_SCHEMA:
        if (ev.get("kind") != "official-runprofile-shutdown-await-resolved" or
                ev.get("source") != "official-runprofile-returned-shutdown-handle" or
                ev.get("desktopVersion") != _RUNPROFILE_OBSERVER_VERSION):
            reasons.append(f"{p}:official-evidence-identity-invalid")
        nonce = ev.get("nonce")
        if not isinstance(nonce, str) or re.fullmatch(r"[0-9a-f]{32}", nonce) is None:
            reasons.append(f"{p}:official-runprofile-nonce-invalid")
        if not _whole_number(ev.get("pid")) or ev.get("pid") != pid:
            reasons.append(f"{p}:official-evidence-pid-mismatch")
        timing = ("startedAtMs", "requestSeenAtMs", "observedAtMs", "receiptWrittenAtMs")
        if not all(_finite_number(ev.get(k)) for k in timing):
            reasons.append(f"{p}:official-callback-timeline-invalid")
        elif (ev["startedAtMs"] > requested or ev["requestSeenAtMs"] < requested or
                ev["requestSeenAtMs"] > ev["observedAtMs"] or ev["observedAtMs"] > exit_at or
                ev["receiptWrittenAtMs"] < ev["observedAtMs"] or ev["receiptWrittenAtMs"] > exit_at):
            reasons.append(f"{p}:official-callback-timeline-invalid")
        if (ev.get("outcome") != "resolved" or ev.get("shutdownCode") != 0 or
                ev.get("disposeRejected") is not False or ev.get("forcedExit") is not False):
            reasons.append(f"{p}:official-dispose-not-cleanly-resolved")
        return reasons
    if (ev.get("schema") != _OFFICIAL_RELEASE_SCHEMA or ev.get("kind") != "official-dispose-resolved" or
            ev.get("source") != "official-runtime-dispose-callback"):
        reasons.append(f"{p}:official-evidence-identity-invalid")
    if not _whole_number(ev.get("pid")) or ev.get("pid") != pid:
        reasons.append(f"{p}:official-evidence-pid-mismatch")
    seq = ev.get("callbackSequence")
    subscribed = ev.get("subscribedAtMs")
    observed = ev.get("observedAtMs")
    if not _whole_number(seq) or seq <= 0:
        reasons.append(f"{p}:official-callback-sequence-invalid")
    if (not _finite_number(subscribed) or not _finite_number(observed) or not _finite_number(requested) or
            not _finite_number(exit_at) or subscribed > requested or observed < requested or observed > exit_at):
        reasons.append(f"{p}:official-callback-timeline-invalid")
    if ev.get("outcome") != "resolved" or ev.get("disposeRejected") is not False or ev.get("forcedExit") is not False:
        reasons.append(f"{p}:official-dispose-not-cleanly-resolved")
    return reasons


def _runtime_launch_reasons(launch: Any, which: str) -> list[str]:
    p = f"dsh-{which}"
    if not isinstance(launch, dict):
        return [f"{p}:launch-record-missing"]
    reasons: list[str] = []
    stop = launch.get("stopInfo")
    stop_reasons = _runtime_release_reasons(stop, f"dsh-{which}-launch")
    reasons.extend(stop_reasons)
    if launch.get("ok") is not True:
        reasons.append(f"{p}:launch-not-ok")
    if launch.get("label") != which or launch.get("ready") is not True or launch.get("tokenUrlObserved") is not True:
        reasons.append(f"{p}:start-record-incomplete")
    if not _finite_number(launch.get("readyMs")) or launch.get("readyMs") < 0:
        reasons.append(f"{p}:ready-time-unobserved")
    if launch.get("httpRootStatus") != 401:
        reasons.append(f"{p}:unauthenticated-root-not-401")
    listeners = launch.get("listeners")
    pid = (stop or {}).get("pid") if isinstance(stop, dict) else None
    if (not isinstance(listeners, list) or not listeners or
            any(not isinstance(l, dict) or l.get("localAddress") not in ("127.0.0.1", "::1") or
                l.get("owningProcess") != pid for l in listeners)):
        reasons.append(f"{p}:listener-ownership-or-loopback-invalid")
    if launch.get("onlyLoopbackListen") is not True or launch.get("portFreed") is not True:
        reasons.append(f"{p}:port-not-loopback-or-not-freed")
    if launch.get("error") is not None or launch.get("attemptedExternalHosts") != []:
        reasons.append(f"{p}:launch-error-or-external-host-attempt")
    ec = launch.get("edgeCheck")
    if not isinstance(ec, dict):
        reasons.append(f"{p}:edge-check-missing")
    else:
        raw_cdp = ec.get("cdpListeners")
        if ec.get("ok") is not True or ec.get("browserSandboxPreserved") is not True:
            reasons.append(f"{p}:edge-check-failed-or-sandbox-disabled")
        if (ec.get("onlyLoopbackCdp") is not True or ec.get("cdpHost") != "127.0.0.1" or
                not isinstance(raw_cdp, list) or not raw_cdp or
                any(not isinstance(l, dict) or l.get("localAddress") not in ("127.0.0.1", "::1") for l in raw_cdp) or
                ec.get("nonLoopbackRequests") != []):
            reasons.append(f"{p}:edge-cdp-or-requests-not-loopback-only")
        if ec.get("cdpPortFreed") is not True:
            reasons.append(f"{p}:edge-cdp-port-not-freed")
        detail = ec.get("detail")
        if not isinstance(detail, dict):
            reasons.append(f"{p}:edge-dom-detail-missing")
        else:
            if detail.get("hasDshBoot") is not True or detail.get("html200") is not True:
                reasons.append(f"{p}:real-dsh-boot-or-html-unobserved")
            if (not _whole_number(detail.get("js200Count")) or detail.get("js200Count", 0) <= 0 or
                    not _whole_number(detail.get("textLen")) or detail.get("textLen", 0) <= 0 or
                    not _whole_number(detail.get("rootChildren")) or detail.get("rootChildren", 0) <= 0 or
                    not _whole_number(detail.get("scriptCount")) or detail.get("scriptCount", 0) <= 0):
                reasons.append(f"{p}:edge-dom-observation-insufficient")
    rc = launch.get("releaseCheck")
    evidence = stop.get("completionEvidence") if isinstance(stop, dict) else None
    expected_reason = (_RUNPROFILE_OK_REASON if isinstance(evidence, dict) and
                       evidence.get("schema") == _RUNPROFILE_RELEASE_SCHEMA else _STOP_OK_REASON)
    if not isinstance(rc, dict) or rc.get("proven") is not True or rc.get("reason") != expected_reason:
        reasons.append(f"{p}:recorded-release-check-not-proven")
    return reasons


_RUNTIME_MAX_ENTRIES = 100_000
_RUNTIME_MAX_MEMBER_BYTES = 256 * 1024 * 1024
_RUNTIME_MAX_TOTAL_BYTES = 4 * 1024 * 1024 * 1024


def _node_version_equal(expected: str, actual: str) -> bool:
    # node -v prints one leading lowercase "v"; only the Node toolchain accepts that optional prefix.
    # Versions are complete semver strings without surrounding whitespace.
    if not isinstance(expected, str) or not isinstance(actual, str):
        return False

    def normalize(value: str) -> str | None:
        if value != value.strip():
            return None
        if value.startswith("v"):
            value = value[1:]
        return value if re.fullmatch(r"(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?", value) else None

    left = normalize(expected)
    right = normalize(actual)
    return left is not None and right is not None and left == right


def _runtime_report_reasons(
    rt: Any, run_id: str, challenge: str, manifest: Any, expected_zip_sha256: str | None
) -> list[str]:
    if not isinstance(rt, dict):
        return ["runtime-report-not-object"]
    reasons: list[str] = []
    if rt.get("schema") != "r15wsb2-runtime/2" or rt.get("id") != run_id or rt.get("challenge") != challenge:
        reasons.append("runtime-batch-identity-or-schema-invalid")
    if rt.get("ok") is not True or rt.get("error") is not None or rt.get("residualProcesses") != []:
        reasons.append("runtime-overall-not-ok-or-residual-or-error")
    if not isinstance(manifest, dict):
        return reasons + ["runtime-manifest-missing-or-invalid"]
    zip_sha = rt.get("zipSha256")
    if (not isinstance(zip_sha, str) or len(zip_sha) != 64 or any(c not in "0123456789abcdef" for c in zip_sha) or
            zip_sha != manifest.get("zipSha256") or (expected_zip_sha256 is not None and zip_sha != expected_zip_sha256)):
        reasons.append("runtime-zip-digest-unbound")
    if (manifest.get("totalFiles") != rt.get("extractedFiles") or manifest.get("totalBytes") != rt.get("extractedBytes") or
            not _whole_number(rt.get("extractedFiles")) or rt.get("extractedFiles", 0) <= 0):
        reasons.append("runtime-extraction-count-mismatch")
    file_manifest = manifest.get("fileManifest")
    file_check = rt.get("fileManifestCheck")
    manifest_valid = isinstance(file_manifest, list) and bool(file_manifest)
    seen_members: set[str] = set()
    member_bytes = 0
    member_limit_exceeded = False
    if manifest_valid and _whole_number(manifest.get("totalFiles")) and manifest.get("totalFiles") > _RUNTIME_MAX_ENTRIES:
        member_limit_exceeded = True
    if manifest_valid:
        for member in file_manifest:
            if not isinstance(member, dict):
                manifest_valid = False
                break
            rel = member.get("path")
            size = member.get("bytes")
            digest = member.get("sha256")
            segments = rel.split("/") if isinstance(rel, str) else []
            if (not rel or rel.startswith("/") or "\\" in rel or ":" in rel or
                    any(not segment or segment in (".", "..") for segment in segments) or
                    rel.casefold() in seen_members or not _whole_number(size) or size < 0 or
                    not isinstance(digest, str) or len(digest) != 64 or any(c not in "0123456789abcdef" for c in digest)):
                manifest_valid = False
                break
            if size > _RUNTIME_MAX_MEMBER_BYTES or member_bytes + size > _RUNTIME_MAX_TOTAL_BYTES:
                member_limit_exceeded = True
                break
            seen_members.add(rel.casefold())
            member_bytes += size
    totals = manifest.get("totalFiles") if _whole_number(manifest.get("totalFiles")) else None
    total_bytes = manifest.get("totalBytes") if _whole_number(manifest.get("totalBytes")) else None
    if (not manifest_valid or totals is None or total_bytes is None or totals != len(file_manifest) or total_bytes != member_bytes or
            not isinstance(file_check, dict) or file_check.get("ok") is not True or file_check.get("exactMemberSet") is not True or
            file_check.get("checkedFiles") != totals or file_check.get("checkedBytes") != total_bytes):
        reasons.append("runtime-file-manifest-check-missing-or-mismatch")
    if member_limit_exceeded:
        reasons.append("runtime-file-manifest-limits-exceeded")
    expected_keys = manifest.get("keyBinarySha256")
    checks = rt.get("keyBinaryChecks")
    if not isinstance(expected_keys, dict) or not expected_keys or not isinstance(checks, dict):
        reasons.append("runtime-key-binary-record-missing")
    else:
        for rel, expected in expected_keys.items():
            got = checks.get(rel)
            if (not isinstance(got, dict) or got.get("exists") is not True or got.get("match") is not True or
                    got.get("sha256") != expected):
                reasons.append(f"runtime-key-binary-mismatch:{rel}")
    expected_versions = manifest.get("expectedVersions")
    actual_versions = rt.get("versions")
    version_map = {"dsh": "dshCli", "node": "bundledNode", "pnpm": "bundledPnpm", "hostNode": "hostNode"}
    if not isinstance(expected_versions, dict) or not isinstance(actual_versions, dict):
        reasons.append("runtime-version-records-missing")
    else:
        for exp_key, rt_key in version_map.items():
            expected = expected_versions.get(exp_key)
            if exp_key == "hostNode" and expected is None:
                continue
            actual = actual_versions.get(rt_key)
            actual_version = actual.get("version") if isinstance(actual, dict) else None
            if (not isinstance(actual, dict) or not isinstance(expected, str) or not expected.strip() or
                    not _whole_number(actual.get("exitCode")) or actual.get("exitCode") != 0 or
                    not isinstance(actual_version, str) or not actual_version.strip()):
                reasons.append(f"runtime-version-mismatch:{rt_key}")
            elif rt_key in ("bundledNode", "hostNode"):
                if not _node_version_equal(expected, actual_version):
                    reasons.append(f"runtime-version-mismatch:{rt_key}")
            elif actual_version != expected:
                reasons.append(f"runtime-version-mismatch:{rt_key}")
    pnpm = rt.get("pnpmSyntheticOffline")
    if (not isinstance(pnpm, dict) or pnpm.get("ok") is not True or pnpm.get("exitCode") != 0 or pnpm.get("installedOk") is not True or
            manifest.get("syntheticPkgSha256") is None):
        reasons.append("runtime-pnpm-synthetic-evidence-invalid")
    edge = rt.get("edgePureLoopback")
    if not isinstance(edge, dict) or edge.get("ok") is not True:
        reasons.append("runtime-edge-control-not-ok")
    else:
        raw_cdp = edge.get("cdpListeners")
        detail = edge.get("detail")
        if (edge.get("browserSandboxPreserved") is not True or edge.get("onlyLoopbackCdp") is not True or
                edge.get("cdpHost") != "127.0.0.1" or not isinstance(raw_cdp, list) or not raw_cdp or
                any(not isinstance(l, dict) or l.get("localAddress") not in ("127.0.0.1", "::1") for l in raw_cdp) or
                edge.get("nonLoopbackRequests") != [] or edge.get("cdpPortFreed") is not True):
            reasons.append("runtime-edge-control-not-confined-or-clean")
        if (not isinstance(detail, dict) or detail.get("pageNonceMatched") is not True or
                detail.get("replyNonceMatched") is not True or detail.get("serverPingHits") != 1):
            reasons.append("runtime-edge-click-not-independently-matched")
    reasons.extend(_runtime_launch_reasons(rt.get("dshFirstLaunch"), "first"))
    reasons.extend(_runtime_launch_reasons(rt.get("dshSecondLaunch"), "second"))
    gate = rt.get("secondLaunchDecision")
    recheck = rt.get("isolationBeforeSecondLaunch")
    if (not isinstance(gate, dict) or gate.get("allowed") is not True or not _whole_number(gate.get("actualInvocations")) or
            gate.get("actualInvocations") != 1 or gate.get("reason") != "first-release-proven-and-isolation-ok"):
        reasons.append("runtime-second-launch-gate-not-satisfied")
    if rt.get("launchInvocations") != ["first", "second"]:
        reasons.append("runtime-launch-invocations-not-observed")
    if (not isinstance(recheck, dict) or recheck.get("ok") is not True or recheck.get("exitCode") != 0 or
            recheck.get("reportFile") != "network-pre-second-launch.json"):
        reasons.append("runtime-isolation-recheck-not-observed")
    return reasons


def verify_output_directory(
    out_dir: pathlib.Path,
    mode: str,
    run_id: str,
    challenge: str,
    expected_blob_bytes: int,
    expected_blob_sha256: str,
    expected_zip_sha256: str | None = None,
    expected_runtime_manifest: dict[str, Any] | None = None,
    expected_delivery_sha256: str | None = None,
) -> dict[str, Any]:
    reasons: list[str] = []
    if not out_dir.is_dir() or is_reparse_or_symlink(out_dir):
        return {"ok": False, "reasons": ["output-dir-missing-or-reparse"], "files": []}

    allowed = ALLOWED_OUTPUT_RUNTIME if mode == "runtime" else ALLOWED_OUTPUT_SMOKE
    entries = list(out_dir.iterdir())
    names = sorted(e.name for e in entries)
    for e in entries:
        if e.name not in allowed:
            reasons.append(f"unexpected-output-entry:{e.name}")
            continue
        if is_reparse_or_symlink(e) or not e.is_file():
            reasons.append(f"unsafe-output-entry:{e.name}")
            continue
        if e.name == "echo.bin":
            try:
                sz = check_regular_file(e, expected_blob_bytes)
                if sz != expected_blob_bytes:
                    reasons.append(f"echo-size-mismatch:{sz}!={expected_blob_bytes}")
            except Exception as ex:
                reasons.append(f"echo-check-error:{ex}")
        else:
            try:
                check_regular_file(e, MAX_JSON_BYTES)
            except Exception as ex:
                reasons.append(f"json-check-error:{e.name}:{ex}")

    required = set(allowed)
    missing = sorted(required - set(names))
    for m in missing:
        reasons.append(f"missing-output:{m}")

    if any(r.startswith(("unexpected-", "unsafe-", "missing-")) for r in reasons):
        return {"ok": False, "reasons": sorted(set(reasons)), "files": names}

    # Check started.json
    started = read_safe_json(out_dir / "started.json")
    if started.get("id") != run_id or started.get("challenge") != challenge or started.get("mode") != mode:
        reasons.append("started-meta-mismatch")

    # Check initial & final isolation snapshots independently
    iso_init = read_safe_json(out_dir / "network-initial.json")
    ok_init, r_init = verify_isolation_snapshot(iso_init, run_id, "initial")
    if not ok_init:
        reasons.extend([f"init:{x}" for x in r_init])

    iso_final = read_safe_json(out_dir / "network-final.json")
    ok_final, r_final = verify_isolation_snapshot(iso_final, run_id, "final")
    if not ok_final:
        reasons.extend([f"final:{x}" for x in r_final])

    # Check echo.bin hash independently
    echo_sha = sha256_file(out_dir / "echo.bin")
    if echo_sha != expected_blob_sha256:
        reasons.append("echo-sha256-mismatch")

    # Check result.json
    res = read_safe_json(out_dir / "result.json")
    if res.get("id") != run_id or res.get("challenge") != challenge or res.get("mode") != mode:
        reasons.append("result-meta-mismatch")
    if not res.get("ok"):
        reasons.append("result-not-ok")
    if not res.get("readonlyInput", {}).get("writeDenied"):
        reasons.append("input-readonly-not-denied")
    if not res.get("loopbackEcho", {}).get("ipv4", {}).get("ok"):
        reasons.append("ipv4-loopback-failed")
    if not res.get("loopbackEcho", {}).get("ipv6", {}).get("ok"):
        reasons.append("ipv6-loopback-failed")
    if (res.get("transfer") or {}).get("blobSha256") != expected_blob_sha256:
        reasons.append("result-blob-sha-mismatch")

    rt_summary = None
    if mode == "runtime":
        if not isinstance(expected_delivery_sha256, str) or not re.fullmatch(r"[0-9a-f]{64}", expected_delivery_sha256):
            reasons.append("runtime-delivery-expected-digest-missing")
        iso_mid = read_safe_json(out_dir / "network-pre-second-launch.json")
        ok_mid, r_mid = verify_isolation_snapshot(iso_mid, run_id, "pre-second-launch")
        if not ok_mid:
            reasons.extend([f"pre2:{x}" for x in r_mid])
        rt = read_safe_json(out_dir / "runtime.json")
        if rt.get("id") != run_id or rt.get("challenge") != challenge:
            reasons.append("runtime-meta-mismatch")
        if expected_zip_sha256 and rt.get("zipSha256") != expected_zip_sha256:
            reasons.append("runtime-zip-sha-mismatch")
        if not rt.get("ok"):
            reasons.append("runtime-not-ok")
        if not (rt.get("pnpmSyntheticOffline") or {}).get("ok"):
            reasons.append("pnpm-synthetic-failed")
        if not (rt.get("edgePureLoopback") or {}).get("ok"):
            reasons.append("edge-pure-loopback-failed")
        if not (rt.get("edgePureLoopback") or {}).get("browserSandboxPreserved"):
            reasons.append("edge-sandbox-disabled")
        if not (rt.get("dshFirstLaunch") or {}).get("ok"):
            reasons.append("dsh-first-launch-failed")
        if not (rt.get("dshSecondLaunch") or {}).get("ok"):
            reasons.append("dsh-second-launch-failed")
        if rt.get("residualProcesses"):
            reasons.append("guest-residual-processes")
        for label in ("dshFirstLaunch", "dshSecondLaunch"):
            d = rt.get(label) or {}
            if not d.get("onlyLoopbackListen"):
                reasons.append(f"{label}-non-loopback-listen")
            if not d.get("portFreed"):
                reasons.append(f"{label}-port-not-freed")
            ec = d.get("edgeCheck") or {}
            if ec.get("nonLoopbackRequests"):
                reasons.append(f"{label}-edge-non-loopback-requests")
            if ec.get("browserSandboxPreserved") is not True:
                reasons.append(f"{label}-edge-sandbox-not-preserved")
        reasons.extend(_runtime_report_reasons(rt, run_id, challenge, expected_runtime_manifest, expected_zip_sha256))
        rt_summary = {
            "versions": rt.get("versions"),
            "pnpmSyntheticOk": (rt.get("pnpmSyntheticOffline") or {}).get("ok"),
            "edgePureLoopbackOk": (rt.get("edgePureLoopback") or {}).get("ok"),
            "dshFirstOk": (rt.get("dshFirstLaunch") or {}).get("ok"),
            "dshSecondOk": (rt.get("dshSecondLaunch") or {}).get("ok"),
            "dnsClassification": (iso_init.get("dns") or {}).get("classification"),
            "runtimeDeliverySummary": {
                "manifestSha256": expected_delivery_sha256,
                "manifestVerifiedBeforeZipStaging": True,
            },
        }

    return {
        "ok": len(reasons) == 0,
        "reasons": sorted(set(reasons)),
        "files": names,
        "echoSha256": echo_sha,
        "dnsClassification": (iso_init.get("dns") or {}).get("classification"),
        "legacyR15a4Compatible": (iso_init.get("dns") or {}).get("legacyR15a4Compatible"),
        "previousSentinelAbsent": (res.get("sentinel") or {}).get("previousAbsent"),
        "runtimeSummary": rt_summary,
    }


def cleanup_scratch(scratch_dir: pathlib.Path, cfg: dict[str, Any], env: dict[str, str], expected_run_id: str | None = None) -> dict[str, Any]:
    parent_cfg = pathlib.Path(cfg["scratchParent"]).resolve()
    prefix = cfg["scratchPrefix"]
    report: dict[str, Any] = {
        "scratch": str(scratch_dir),
        "cleaned": False,
        "reason": None,
    }
    if not scratch_dir.exists():
        report["reason"] = "already-absent"
        report["cleaned"] = True
        return report
    if is_reparse_or_symlink(scratch_dir):
        report["reason"] = "reparse-point-refused"
        return report
    resolved = scratch_dir.resolve()
    if resolved.parent != parent_cfg or not resolved.name.startswith(prefix):
        report["reason"] = "outside-authorized-scratch-parent-or-prefix"
        return report

    busy = list_sandbox_processes(env)
    if busy:
        report["reason"] = "sandbox-process-still-running"
        report["busyProcs"] = busy
        return report

    owner_file = resolved / "owner.json"
    if not owner_file.is_file() or is_reparse_or_symlink(owner_file):
        report["reason"] = "missing-owner-metadata"
        return report
    owner = json.loads(owner_file.read_text(encoding="utf-8"))
    if owner.get("schema") != "r15wsb1-owner/1":
        report["reason"] = "invalid-owner-schema"
        return report
    if expected_run_id and owner.get("runId") != expected_run_id:
        report["reason"] = "owner-runid-mismatch"
        return report

    # Pre-check no reparse points or non-regular files exist anywhere in scratch tree
    for root, dirs, files in os.walk(resolved, topdown=True, followlinks=False):
        rp = pathlib.Path(root)
        for d in dirs:
            dp = rp / d
            if is_reparse_or_symlink(dp):
                report["reason"] = f"reparse-subdir-refused:{dp.name}"
                return report
        for f in files:
            fp = rp / f
            if is_reparse_or_symlink(fp) or not fp.is_file():
                report["reason"] = f"non-regular-file-refused:{fp.name}"
                return report

    # Walk bottom-up deleting verified regular files & empty subdirs.
    for root, _dirs, files in os.walk(resolved, topdown=False, followlinks=False):
        rp = pathlib.Path(root)
        for f in files:
            (rp / f).unlink()
        if rp != resolved:
            rp.rmdir()
    resolved.rmdir()
    report["cleaned"] = not resolved.exists()
    report["reason"] = "ok" if report["cleaned"] else "rmdir-failed"
    return report


def run_sandbox_session(
    cfg: dict[str, Any],
    mode: str,
    archive_dir: pathlib.Path,
    previous_sentinel_id: str | None = None,
) -> int:
    ensure_plugin_contract_blocked(cfg)
    env = build_host_env()
    preflight = query_host_status(cfg, env)
    if mode == "smoke" and not preflight["readyForSmoke"]:
        print(json.dumps({"ok": False, "stage": "preflight", "blockers": preflight["blockers"]}, indent=2))
        return 2
    if mode == "runtime" and not preflight["readyForRuntime"]:
        print(json.dumps({"ok": False, "stage": "preflight", "blockers": preflight["blockers"], "runtimeSources": preflight["runtimeSources"]}, indent=2))
        return 2

    archive_dir.mkdir(parents=True, exist_ok=False)
    run_id = secrets.token_hex(16)
    challenge = secrets.token_hex(16)
    mem_mb = int(cfg["memoryMB"][mode])
    scratch_parent = pathlib.Path(cfg["scratchParent"]).resolve()
    scratch_dir = pathlib.Path(tempfile.mkdtemp(prefix=cfg["scratchPrefix"], dir=str(scratch_parent)))
    in_dir = scratch_dir / "in"
    out_dir = scratch_dir / "out"
    in_dir.mkdir()
    out_dir.mkdir()

    # Record ownership metadata in scratch root (outside mapped folders!)
    owner_meta = {
        "schema": "r15wsb1-owner/1",
        "runId": run_id,
        "mode": mode,
        "createdUtc": utc_now(),
        "archiveDir": str(archive_dir.resolve()),
    }
    (scratch_dir / "owner.json").write_text(json.dumps(owner_meta, indent=2), encoding="utf-8")

    # Stage guest scripts
    probe_lib_bytes = (GUEST_DIR / "probe-lib.ps1").read_bytes()
    bootstrap_bytes = (GUEST_DIR / "bootstrap.ps1").read_bytes()
    (in_dir / "probe-lib.ps1").write_bytes(probe_lib_bytes)
    (in_dir / "bootstrap.ps1").write_bytes(bootstrap_bytes)
    (archive_dir / "guest-probe-lib.ps1").write_bytes(probe_lib_bytes)
    (archive_dir / "guest-bootstrap.ps1").write_bytes(bootstrap_bytes)

    hashes: dict[str, str] = {
        "probeLibSha256": sha256_bytes(probe_lib_bytes),
        "bootstrapSha256": sha256_bytes(bootstrap_bytes),
    }

    blob_bytes = int(cfg["payload"]["randomBlobBytes"])
    blob = os.urandom(blob_bytes)
    (in_dir / "payload.bin").write_bytes(blob)
    blob_sha = sha256_bytes(blob)
    hashes["payloadBlobSha256"] = blob_sha

    runtime_manifest = None
    expected_zip_sha = None
    delivery_sha = None
    if mode == "runtime":
        runtime_manifest, delivery_sha = write_runtime_delivery(in_dir)
        (in_dir / "runtime-delivery.json").write_bytes(
            (json.dumps(runtime_manifest, indent=2) + "\n").encode("utf-8")
        )
        (archive_dir / "runtime-delivery.json").write_bytes((in_dir / "runtime-delivery.json").read_bytes())
        delivery_ok, delivery_reasons, delivery_files = validate_runtime_delivery(in_dir, runtime_manifest, delivery_sha)
        if not delivery_ok:
            raise ValueError("runtime-delivery-invalid:" + ",".join(delivery_reasons))
        for item in delivery_files:
            hashes["runtimeDriverSha256" if item["path"] == "runtime-driver.mjs" else "runtimeSafetySha256"] = item["sha256"]
            archive_name = "guest-runtime-driver.mjs" if item["path"] == "runtime-driver.mjs" else "guest-runtime-safety.mjs"
            (archive_dir / archive_name).write_bytes((in_dir / item["path"]).read_bytes())
        hashes["runtimeDeliverySha256"] = delivery_sha
        runtime_manifest = stage_runtime_zip(cfg, in_dir / "dsh-runtime.zip", in_dir / "synthetic-pkg.tgz")
        expected_zip_sha = runtime_manifest["zipSha256"]
        (in_dir / "runtime-manifest.json").write_text(json.dumps(runtime_manifest, indent=2), encoding="utf-8")
        (archive_dir / "runtime-manifest.json").write_text(json.dumps(runtime_manifest, indent=2), encoding="utf-8")

    run_meta = {
        "schema": "r15wsb1-run-meta/1",
        "runId": run_id,
        "challenge": challenge,
        "mode": mode,
        "createdUtc": utc_now(),
        "previousSentinelRunId": previous_sentinel_id,
        "hashes": hashes,
    }
    (in_dir / "run-meta.json").write_text(json.dumps(run_meta, indent=2), encoding="utf-8")
    (archive_dir / "run-meta.json").write_text(json.dumps(run_meta, indent=2), encoding="utf-8")

    # Build & validate .wsb XML
    xml_bytes = build_wsb_xml(in_dir, out_dir, mem_mb)
    wsb_file = scratch_dir / "sandbox.wsb"
    wsb_file.write_bytes(xml_bytes)
    (archive_dir / "config.xml").write_bytes(xml_bytes)

    expected_input_snapshot = {
        p.name: sha256_file(p) for p in sorted(in_dir.iterdir()) if p.is_file()
    }

    launcher = pathlib.Path(cfg["launcherPath"])
    host_rec: dict[str, Any] = {
        "schema": "r15wsb1-host/1",
        "runId": run_id,
        "challenge": challenge,
        "mode": mode,
        "scratchName": scratch_dir.name,
        "memoryMB": mem_mb,
        "configSha256": sha256_bytes(xml_bytes),
        "blobBytes": blob_bytes,
        "blobSha256": blob_sha,
        "runtimeZipSha256": expected_zip_sha,
        "startedUtc": utc_now(),
        "hostPreflight": preflight,
        "launcherPid": None,
        "launcherExitCode": None,
        "bootSeconds": None,
        "elapsedToResultSeconds": None,
        "elapsedTotalSeconds": None,
        "clientPidsAfterWait": [],
        "automaticCleanup": False,
        "cleanupStatus": "pending",
        "inputUnchanged": False,
        "verify": None,
        "scratchCleanup": None,
        "lateResultObserved": False,
    }

    t_start = time.monotonic()
    boot_timeout = float(cfg["timeoutsSeconds"]["boot"])
    result_timeout = float(cfg["timeoutsSeconds"]["runtimeResult" if mode == "runtime" else "smokeResult"])
    shutdown_wait = float(cfg["timeoutsSeconds"]["shutdownWait"])

    proc = subprocess.Popen(
        [str(launcher), str(wsb_file)],
        env=env,
        cwd=str(scratch_dir),
        stdin=subprocess.DEVNULL,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    host_rec["launcherPid"] = proc.pid

    booted = False
    timed_out = False
    while True:
        elapsed = time.monotonic() - t_start
        if (out_dir / "started.json").is_file() and not booted:
            booted = True
            host_rec["bootSeconds"] = round(elapsed, 2)
        if (out_dir / "result.json").is_file():
            host_rec["elapsedToResultSeconds"] = round(elapsed, 2)
            break
        if not booted and elapsed > boot_timeout:
            timed_out = True
            break
        if booted and (elapsed - (host_rec["bootSeconds"] or 0.0)) > result_timeout:
            timed_out = True
            break
        if proc.poll() is not None and elapsed > 12.0 and not list_sandbox_processes(env):
            break
        time.sleep(0.35)

    # Wait boundedly for launcher and client exit
    try:
        proc.wait(timeout=min(24.0, shutdown_wait))
    except subprocess.TimeoutExpired:
        pass
    host_rec["launcherExitCode"] = proc.poll()

    wait_end = time.monotonic() + shutdown_wait
    busy_procs = list_sandbox_processes(env)
    while busy_procs and time.monotonic() < wait_end:
        time.sleep(0.5)
        busy_procs = list_sandbox_processes(env)
    host_rec["clientPidsAfterWait"] = busy_procs

    # Archive allowed JSON outputs strictly as untrusted data (never copy echo.bin or large files)
    allowed_names = ALLOWED_OUTPUT_RUNTIME if mode == "runtime" else ALLOWED_OUTPUT_SMOKE
    for fname in sorted(allowed_names):
        if fname == "echo.bin":
            continue
        fp = out_dir / fname
        if fp.exists() and not is_reparse_or_symlink(fp) and fp.is_file():
            if fp.stat().st_size <= MAX_JSON_BYTES:
                (archive_dir / fname).write_bytes(fp.read_bytes())

    # Verify input unchanged
    actual_input_snapshot = {
        p.name: sha256_file(p) for p in sorted(in_dir.iterdir()) if p.is_file() and not is_reparse_or_symlink(p)
    }
    host_rec["inputUnchanged"] = (actual_input_snapshot == expected_input_snapshot)

    # Independently re-verify output directory
    if timed_out and not (out_dir / "result.json").is_file():
        host_rec["verify"] = {"ok": False, "reasons": ["timed-out-before-result"]}
    else:
        host_rec["verify"] = verify_output_directory(
            out_dir, mode, run_id, challenge, blob_bytes, blob_sha, expected_zip_sha, runtime_manifest,
            expected_delivery_sha256=delivery_sha,
        )

    # A launcher that is still running or exited non-zero must never be auto-cleaned or accepted.
    launcher_exited_zero = _whole_number(host_rec["launcherExitCode"]) and host_rec["launcherExitCode"] == 0

    # Determine cleanup state
    if not busy_procs and launcher_exited_zero and host_rec["inputUnchanged"]:
        cl = cleanup_scratch(scratch_dir, cfg, env, expected_run_id=run_id)
        host_rec["scratchCleanup"] = cl
        host_rec["automaticCleanup"] = bool(cl.get("cleaned"))
        host_rec["cleanupStatus"] = "auto-cleaned" if cl.get("cleaned") else "cleanup-failed"
    elif busy_procs:
        host_rec["cleanupStatus"] = "needs-confirmation-client-running"
        host_rec["automaticCleanup"] = False
    else:
        host_rec["cleanupStatus"] = "blocked-not-cleaned"
        host_rec["automaticCleanup"] = False

    host_rec["elapsedTotalSeconds"] = round(time.monotonic() - t_start, 2)
    host_rec["endedUtc"] = utc_now()
    (archive_dir / "host.json").write_text(json.dumps(host_rec, indent=2), encoding="utf-8")

    # Summary print
    passed = bool(
        host_rec["verify"]
        and host_rec["verify"].get("ok")
        and host_rec["inputUnchanged"]
        and host_rec["automaticCleanup"]
        and _whole_number(host_rec["launcherExitCode"])
        and host_rec["launcherExitCode"] == 0
    )
    print(json.dumps({
        "runId": run_id,
        "mode": mode,
        "archiveDir": str(archive_dir),
        "scratchDir": str(scratch_dir),
        "passed": passed,
        "cleanupStatus": host_rec["cleanupStatus"],
        "bootSeconds": host_rec["bootSeconds"],
        "elapsedToResultSeconds": host_rec["elapsedToResultSeconds"],
        "elapsedTotalSeconds": host_rec["elapsedTotalSeconds"],
        "verify": host_rec["verify"],
        "clientPidsAfterWait": busy_procs,
    }, indent=2))
    return 0 if passed else 3


def _runtime_lifecycle_summary(rt: dict[str, Any], host: dict[str, Any]) -> dict[str, Any]:
    first = rt.get("dshFirstLaunch") if isinstance(rt.get("dshFirstLaunch"), dict) else {}
    second = rt.get("dshSecondLaunch") if isinstance(rt.get("dshSecondLaunch"), dict) else {}
    gate = rt.get("secondLaunchDecision") if isinstance(rt.get("secondLaunchDecision"), dict) else {}
    scratch = host.get("scratchCleanup") if isinstance(host.get("scratchCleanup"), dict) else {}
    exit_code = host.get("launcherExitCode")
    return {
        "firstLaunch": {"observed": bool(first), "ok": first.get("ok")},
        "normalRelease": {
            "first": {"proven": (first.get("releaseCheck") or {}).get("proven"), "reason": (first.get("releaseCheck") or {}).get("reason")},
            "second": {"proven": (second.get("releaseCheck") or {}).get("proven"), "reason": (second.get("releaseCheck") or {}).get("reason")},
        },
        "secondLaunchAuthorization": {
            "allowed": gate.get("allowed"), "actualInvocations": gate.get("actualInvocations"), "reason": gate.get("reason"),
        },
        "sandboxClientExit": {
            "launcherPid": host.get("launcherPid"), "launcherExitCode": exit_code,
            "exitedZero": _whole_number(exit_code) and exit_code == 0,
            "clientPidsAfterWait": host.get("clientPidsAfterWait"),
        },
        "cleanup": {
            "automatic": host.get("automaticCleanup"), "status": host.get("cleanupStatus"),
            "scratchCleaned": scratch.get("cleaned"), "scratchReason": scratch.get("reason"),
        },
    }


def verify_archived_dir(archive_dir: pathlib.Path) -> int:
    reasons: list[str] = []

    def load(name: str) -> Any:
        try:
            return read_safe_json(archive_dir / name)
        except Exception as ex:
            reasons.append(f"archive-unreadable:{name}:{type(ex).__name__}")
            return None

    try:
        host = load("host.json")
        meta = load("run-meta.json")
        if not isinstance(host, dict) or not isinstance(meta, dict):
            raise ValueError("archive-core-metadata-missing")
        try:
            check_regular_file(archive_dir / "config.xml", MAX_JSON_BYTES)
            wsb_bytes = (archive_dir / "config.xml").read_bytes()
            if sha256_bytes(wsb_bytes) != host.get("configSha256"):
                reasons.append("config-xml-hash-mismatch")
            validate_wsb_xml(wsb_bytes, expected_memory_mb=host.get("memoryMB"), check_paths_exist=False)
        except Exception as ex:
            reasons.append(f"wsb-xml-or-hash-invalid:{type(ex).__name__}")
        mode = meta.get("mode")
        run_id = meta.get("runId")
        challenge = meta.get("challenge")
        if mode not in ("smoke", "runtime"):
            reasons.append("batch-mode-invalid")
        if not isinstance(run_id, str) or not HEX32_RE.fullmatch(run_id):
            reasons.append("batch-run-id-invalid")
        if not isinstance(challenge, str) or not HEX32_RE.fullmatch(challenge):
            reasons.append("batch-challenge-invalid")
        if (host.get("runId") != run_id or host.get("challenge") != challenge or host.get("mode") != mode):
            reasons.append("host-meta-batch-identity-mismatch")
        if host.get("schema") != "r15wsb1-host/1" or meta.get("schema") != "r15wsb1-run-meta/1":
            reasons.append("host-or-meta-schema-invalid")
        if host.get("inputUnchanged") is not True:
            reasons.append("host-input-changed")
        if not (isinstance(host.get("verify"), dict) and host["verify"].get("ok") is True):
            reasons.append("recorded-host-verify-not-ok")
        if not _whole_number(host.get("launcherPid")) or host.get("launcherPid") <= 0:
            reasons.append("host-launcher-pid-missing")
        if not _whole_number(host.get("launcherExitCode")) or host.get("launcherExitCode") != 0:
            reasons.append("host-launcher-did-not-exit-zero")
        if host.get("automaticCleanup") is not True or host.get("cleanupStatus") != "auto-cleaned":
            reasons.append("host-automatic-cleanup-not-verified")
        scratch_cleanup = host.get("scratchCleanup")
        if (not isinstance(scratch_cleanup, dict) or scratch_cleanup.get("cleaned") is not True or
                scratch_cleanup.get("reason") != "ok"):
            reasons.append("host-scratch-cleanup-evidence-invalid")
        if host.get("clientPidsAfterWait") != []:
            reasons.append("host-client-processes-still-running")
        if host.get("lateResultObserved") is True:
            reasons.append("host-late-result-observed")
        hashes = meta.get("hashes")
        if not isinstance(hashes, dict):
            hashes = {}
        delivery_digest = hashes.get("runtimeDeliverySha256")
        if mode == "runtime":
            if not isinstance(delivery_digest, str) or not re.fullmatch(r"[0-9a-f]{64}", delivery_digest):
                reasons.append("meta-runtime-delivery-digest-missing")
            else:
                host_verify = host.get("verify") if isinstance(host.get("verify"), dict) else {}
                runtime_summary = host_verify.get("runtimeSummary")
                rt_sum = runtime_summary.get("runtimeDeliverySummary") if isinstance(runtime_summary, dict) else None
                if (not isinstance(rt_sum, dict) or rt_sum.get("manifestSha256") != delivery_digest or
                        rt_sum.get("manifestVerifiedBeforeZipStaging") is not True):
                    reasons.append("host-runtime-delivery-evidence-missing")
                try:
                    check_regular_file(archive_dir / "runtime-delivery.json", MAX_JSON_BYTES)
                    raw_delivery = (archive_dir / "runtime-delivery.json").read_bytes()
                    if sha256_bytes(raw_delivery) != delivery_digest:
                        reasons.append("runtime-delivery-archive-digest-mismatch")
                    else:
                        archived_delivery = json.loads(raw_delivery.decode("utf-8"))
                        delivery_ok, delivery_reasons, archived_files = validate_runtime_delivery(
                            archive_dir, archived_delivery, delivery_digest, verify_inbox_files=False
                        )
                        if not delivery_ok:
                            reasons.extend(f"delivery:{x}" for x in delivery_reasons)
                        by_path = {item["path"]: item for item in archived_files}
                        for rel, hkey, archive_name in (
                            ("runtime-driver.mjs", "runtimeDriverSha256", "guest-runtime-driver.mjs"),
                            ("runtime-safety.mjs", "runtimeSafetySha256", "guest-runtime-safety.mjs"),
                        ):
                            item = by_path.get(rel)
                            try:
                                check_regular_file(archive_dir / archive_name, 4_194_304)
                                archived_sha = sha256_file(archive_dir / archive_name)
                            except Exception:
                                archived_sha = None
                            if item is None or hashes.get(hkey) != item["sha256"] or archived_sha != item["sha256"]:
                                reasons.append(f"runtime-delivery-module-binding-mismatch:{rel}")
                            elif item["bytes"] != (archive_dir / archive_name).stat().st_size:
                                reasons.append(f"runtime-delivery-module-size-mismatch:{rel}")
                except Exception as ex:
                    reasons.append(f"runtime-delivery-archive-invalid:{type(ex).__name__}")
        elif "runtimeDeliverySha256" in hashes or "runtimeDriverSha256" in hashes or "runtimeSafetySha256" in hashes:
            reasons.append("smoke-runtime-delivery-digest-unexpected")
        blob_bytes = host.get("blobBytes")
        blob_sha = host.get("blobSha256")
        if not _whole_number(blob_bytes) or blob_bytes <= 0 or not isinstance(blob_sha, str) or not re.fullmatch(r"[0-9a-f]{64}", blob_sha):
            reasons.append("host-transfer-binding-invalid")

        snapshots: dict[str, Any] = {}
        for phase, fname in (("initial", "network-initial.json"), ("final", "network-final.json")):
            snap = load(fname)
            snapshots[phase] = snap
            if snap is not None:
                snap_ok, rr = verify_isolation_snapshot(snap, run_id, phase)
                if not snap_ok:
                    reasons.extend([f"{phase}:{x}" for x in rr])

        started = load("started.json")
        if not isinstance(started, dict) or (
                started.get("schema") != "r15wsb1-started/1" or started.get("id") != run_id or
                started.get("challenge") != challenge or started.get("mode") != mode or
                started.get("guestUser") != "WDAGUtilityAccount" or not isinstance(started.get("startedUtc"), str) or
                not started.get("startedUtc")):
            reasons.append("guest-start-record-invalid-or-unbound")
        res = load("result.json")
        if not isinstance(res, dict):
            reasons.append("guest-result-missing-or-invalid")
            res = {}
        if (res.get("schema") != "r15wsb1-guest-result/1" or res.get("id") != run_id or
                res.get("challenge") != challenge or res.get("mode") != mode or res.get("ok") is not True or
                res.get("stage") != "done" or any(res.get(k) is not None for k in ("errorType", "errorLine", "errorCode", "errorDetail"))):
            reasons.append("guest-result-batch-or-success-invalid")
        ro = res.get("readonlyInput")
        if not isinstance(ro, dict) or ro.get("writeDenied") is not True or not _whole_number(ro.get("hResult")) or ro.get("hResult") == 0:
            reasons.append("guest-readonly-denial-invalid")
        sentinel = res.get("sentinel")
        if (not isinstance(sentinel, dict) or sentinel.get("previousAbsent") is not True or sentinel.get("wroteCurrent") is not True or
                sentinel.get("previousExpectedId") != meta.get("previousSentinelRunId") or
                not isinstance(sentinel.get("path"), str) or not sentinel.get("path").lower().endswith("\\r15wsb1-sentinel.txt")):
            reasons.append("guest-sentinel-evidence-invalid")
        echo = res.get("loopbackEcho")
        if (not isinstance(echo, dict) or not isinstance(echo.get("ipv4"), dict) or echo["ipv4"].get("ok") is not True or
                not isinstance(echo.get("ipv6"), dict) or echo["ipv6"].get("ok") is not True):
            reasons.append("guest-loopback-echo-evidence-invalid")
        transfer = res.get("transfer")
        if (not isinstance(transfer, dict) or transfer.get("blobSha256") != blob_sha or transfer.get("blobBytes") != blob_bytes or
                res.get("isolationInitialOk") is not True or res.get("isolationFinalOk") is not True):
            reasons.append("guest-transfer-or-isolation-evidence-invalid")

        if mode == "runtime":
            pre2 = load("network-pre-second-launch.json")
            if pre2 is not None:
                snap_ok, rr = verify_isolation_snapshot(pre2, run_id, "pre-second-launch")
                if not snap_ok:
                    reasons.extend([f"pre2:{x}" for x in rr])
            try:
                check_regular_file(archive_dir / "runtime-manifest.json", MAX_RUNTIME_MANIFEST_BYTES)
                manifest = json.loads((archive_dir / "runtime-manifest.json").read_text(encoding="utf-8"))
            except Exception as ex:
                reasons.append(f"archive-unreadable:runtime-manifest.json:{type(ex).__name__}")
                manifest = None
            rt = load("runtime.json")
            stdio = load("runtime-driver-stdio.json")
            if not isinstance(manifest, dict) or manifest.get("schema") != "r15wsb1-runtime-manifest/1":
                reasons.append("runtime-manifest-invalid")
                manifest = {}
            elif manifest.get("zipSha256") != host.get("runtimeZipSha256"):
                reasons.append("runtime-manifest-host-zip-mismatch")
            if not isinstance(stdio, dict) or (
                    stdio.get("schema") != "r15wsb1-driver-stdio/1" or stdio.get("id") != run_id or
                    stdio.get("exitCode") != 0 or not isinstance(stdio.get("stdoutTail"), str) or not isinstance(stdio.get("stderrTail"), str)):
                reasons.append("runtime-driver-exit-or-batch-invalid")
            if isinstance(rt, dict):
                reasons.extend(f"runtime:{x}" for x in _runtime_report_reasons(
                    rt, run_id, challenge, manifest, host.get("runtimeZipSha256")
                ))
            else:
                reasons.append("runtime-report-missing-or-invalid")
                rt = {}
            guest_rt = res.get("runtime")
            if (not isinstance(guest_rt, dict) or guest_rt.get("driverExitCode") != 0 or guest_rt.get("ok") is not True or
                    guest_rt.get("extractedFiles") != rt.get("extractedFiles") or guest_rt.get("extractedBytes") != rt.get("extractedBytes")):
                reasons.append("guest-result-runtime-driver-binding-invalid")
    except Exception as ex:
        reasons.append(f"archive-verification-failed-closed:{type(ex).__name__}")
    ok = len(reasons) == 0
    mode_out = meta.get("mode") if isinstance(meta, dict) else None
    summary: dict[str, Any] = {"ok": ok, "archiveDir": str(archive_dir), "mode": mode_out, "reasons": sorted(set(reasons))}
    rt_view = locals().get("rt")
    if mode_out == "runtime" and isinstance(host, dict) and isinstance(rt_view, dict):
        summary["lifecycle"] = _runtime_lifecycle_summary(rt_view, host)
    print(json.dumps(summary, indent=2))
    return 0 if ok else 1


def make_synthetic_isolation(run_id: str, phase: str, *, dns_mode: str = "trio") -> dict[str, Any]:
    dns_addrs = list(SITE_LOCAL_TRIO) if dns_mode == "trio" else ([] if dns_mode == "none" else ["8.8.8.8"])
    cls = "site-local-trio-no-route" if dns_mode == "trio" else ("none" if dns_mode == "none" else "unknown-or-mismatch")
    dotnet_records = [{"interfaceIndex": 200, "interfaceType": "Loopback", "state": "Up", "addresses": dns_addrs}]
    system_records = [{"interfaceIndex": 200, "addresses": dns_addrs}]
    registry_records = ([] if dns_mode != "trio" else
                        [{"source": "manual", "addresses": [a.upper() for a in dns_addrs]}])
    if dns_mode == "other":
        registry_records = [{"source": "dhcp", "addresses": ["8.8.8.8"]}]
    return {
        "schema": "r15wsb1-isolation/1",
        "id": run_id,
        "phase": phase,
        "ok": True,
        "reasons": [],
        "errors": [],
        "guestIdentity": {"isWdag": True, "profileIsWdag": True},
        "net": [{"type": "Loopback", "state": "Up", "v4Index": 200, "v6Index": 200, "nonLoopbackUnicastCount": 0, "gatewayCount": 0, "dns": dns_addrs}],
        "routes": [
            {"family": "IPv4", "ifIndex": 200, "isLoopbackIf": True, "isLocalNextHop": True, "prefix": "127.0.0.0/8"},
            {"family": "IPv6", "ifIndex": 200, "isLoopbackIf": True, "isLocalNextHop": True, "prefix": "::1/128"},
        ],
        "dns": {
            "dotnetAddresses": dns_addrs,
            "systemAddresses": dns_addrs,
            "dotnetRecords": dotnet_records,
            "systemRecords": system_records,
            "registryRecords": registry_records,
            "dotnetReadOk": True,
            "systemReadOk": True,
            "registryReadOk": True,
            "sourcesMatch": True,
            "classification": cls,
            "hasRouteToSiteLocalTrio": False,
            "externalRegistryCount": 0,
            "legacyR15a4Compatible": dns_mode == "none",
        },
        "activeNonLoopbackIps": 0,
        "nonLoopbackLinks": 0,
        "adapterUpCount": 0,
        "forwardingCount": 0,
        "proxy": {"envProxyCount": 0, "userProxyEnabled": False, "userAutoConfigUrl": False, "winhttpExitCode": 0, "winhttpDirect": True},
        "tunnels": {"tunnelInterfaceCount": 0},
    }


def run_selftest() -> int:
    """Pure-data negative gate tests (zero sandbox launch, zero network, zero subprocess)."""
    results: list[dict[str, Any]] = []

    def check_case(name: str, expected_reject: bool, fn) -> None:
        try:
            ok, detail = fn()
        except Exception as ex:
            ok, detail = False, f"exc:{ex}"
        passed = (not ok) if expected_reject else ok
        results.append({"case": name, "expectedReject": expected_reject, "gotOk": ok, "passed": passed, "detail": detail})

    rid = "a" * 32
    chal = "b" * 32

    def write_valid_out(root: pathlib.Path, blob: bytes) -> str:
        blob_sha = sha256_bytes(blob)
        (root / "started.json").write_text(json.dumps({"id": rid, "challenge": chal, "mode": "smoke"}), encoding="utf-8")
        (root / "network-initial.json").write_text(json.dumps(make_synthetic_isolation(rid, "initial")), encoding="utf-8")
        (root / "network-final.json").write_text(json.dumps(make_synthetic_isolation(rid, "final")), encoding="utf-8")
        (root / "echo.bin").write_bytes(blob)
        (root / "result.json").write_text(json.dumps({
            "id": rid, "challenge": chal, "mode": "smoke", "ok": True,
            "readonlyInput": {"writeDenied": True},
            "loopbackEcho": {"ipv4": {"ok": True}, "ipv6": {"ok": True}},
            "transfer": {"blobSha256": blob_sha},
            "sentinel": {"previousAbsent": True},
        }), encoding="utf-8")
        return blob_sha

    with tempfile.TemporaryDirectory(prefix="wsb1-selftest-") as td:
        base = pathlib.Path(td)
        blob = b"synthetic-test-payload-1234"
        # 1. Positive control: valid smoke output passes
        d_ok = base / "ok"
        d_ok.mkdir()
        bsha = write_valid_out(d_ok, blob)
        check_case("positive_valid_smoke_output", False, lambda: ((r := verify_output_directory(d_ok, "smoke", rid, chal, len(blob), bsha))["ok"], r["reasons"]))

        # 2. Wrong hash rejected
        d_hash = base / "bad_hash"
        d_hash.mkdir()
        write_valid_out(d_hash, blob)
        (d_hash / "echo.bin").write_bytes(b"corrupted-payload-123456789")
        check_case("reject_wrong_echo_hash", True, lambda: ((r := verify_output_directory(d_hash, "smoke", rid, chal, len(blob), bsha))["ok"], r["reasons"]))

        # 3. Missing isolation evidence rejected
        d_noiso = base / "no_iso"
        d_noiso.mkdir()
        write_valid_out(d_noiso, blob)
        (d_noiso / "network-initial.json").unlink()
        check_case("reject_missing_isolation", True, lambda: ((r := verify_output_directory(d_noiso, "smoke", rid, chal, len(blob), bsha))["ok"], r["reasons"]))

        # 4. Networking=Enable rejected
        bad_net_xml = (
            b"<Configuration><Networking>Enable</Networking><ClipboardRedirection>Disable</ClipboardRedirection>"
            b"<PrinterRedirection>Disable</PrinterRedirection><AudioInput>Disable</AudioInput><VideoInput>Disable</VideoInput>"
            b"<VGpu>Disable</VGpu><MemoryInMB>4096</MemoryInMB><MappedFolders>"
            b"<MappedFolder><HostFolder>WORKSPACE/R15WSB1-a\\in</HostFolder><SandboxFolder>C:\\WSBInput</SandboxFolder><ReadOnly>true</ReadOnly></MappedFolder>"
            b"<MappedFolder><HostFolder>WORKSPACE/R15WSB1-a\\out</HostFolder><SandboxFolder>C:\\WSBOutput</SandboxFolder><ReadOnly>false</ReadOnly></MappedFolder>"
            b"</MappedFolders><LogonCommand><Command>C:\\WSBInput\\bootstrap.ps1</Command></LogonCommand></Configuration>"
        )
        check_case("reject_networking_enable", True, lambda: (bool(validate_wsb_xml(bad_net_xml)), "validated"))

        # 5. Writable C:\WSBInput rejected
        bad_ro_xml = bad_net_xml.replace(b"<Networking>Enable</Networking>", b"<Networking>Disable</Networking>").replace(b"<ReadOnly>true</ReadOnly>", b"<ReadOnly>false</ReadOnly>")
        check_case("reject_writable_wsb_input", True, lambda: (bool(validate_wsb_xml(bad_ro_xml)), "validated"))

        # 6. Nested parent/child mapped folders rejected
        bad_nest_xml = (
            bad_net_xml
            .replace(b"<Networking>Enable</Networking>", b"<Networking>Disable</Networking>")
            .replace(b"WORKSPACE/R15WSB1-a\\out", b"WORKSPACE/R15WSB1-a\\in\\sub")
        )
        check_case("reject_nested_mapped_folders", True, lambda: (bool(validate_wsb_xml(bad_nest_xml)), "validated"))

        # 7. Stale/mismatched runId replay rejected
        d_stale = base / "stale"
        d_stale.mkdir()
        write_valid_out(d_stale, blob)
        check_case("reject_stale_run_id", True, lambda: ((r := verify_output_directory(d_stale, "smoke", "c" * 32, chal, len(blob), bsha))["ok"], r["reasons"]))

        # 8. Unexpected file in output rejected
        d_extra = base / "extra"
        d_extra.mkdir()
        write_valid_out(d_extra, blob)
        (d_extra / "evil.cmd").write_text("@echo nope", encoding="utf-8")
        check_case("reject_unexpected_output_file", True, lambda: ((r := verify_output_directory(d_extra, "smoke", rid, chal, len(blob), bsha))["ok"], r["reasons"]))

        # 9. Non-trio external DNS rejected
        bad_dns = make_synthetic_isolation(rid, "initial", dns_mode="other")
        check_case("reject_external_dns", True, lambda: verify_isolation_snapshot(bad_dns, rid, "initial"))

        # 10. Unauthorized pluginContract rejected
        check_case("reject_unauthorized_plugin_contract", True, lambda: (ensure_plugin_contract_blocked({"pluginContract": {"enabled": True}}) is None or True, "allowed"))

        # 11. Sensitive host path rejected
        check_case("reject_sensitive_repo_path", True, lambda: (bool(validate_mapping_path(r"WORKSPACE/dsh-plugin-hub\main", "test")), "allowed"))

        # 12. Valid WSB XML passes (positive control)
        good_xml = bad_net_xml.replace(b"<Networking>Enable</Networking>", b"<Networking>Disable</Networking>")
        check_case("positive_valid_wsb_xml", False, lambda: (bool(validate_wsb_xml(good_xml)), "ok"))

        # 13. Busy client blocks cleanup
        busy_scratch = base / "R15WSB1-busy"
        busy_scratch.mkdir()
        (busy_scratch / "owner.json").write_text(json.dumps({"schema": "r15wsb1-owner/1", "runId": rid}), encoding="utf-8")
        orig_list = globals()["list_sandbox_processes"]
        try:
            globals()["list_sandbox_processes"] = lambda _env: [{"pid": 99999, "name": "WindowsSandboxClient"}]
            cl_res = cleanup_scratch(busy_scratch, {"scratchParent": str(base), "scratchPrefix": "R15WSB1-"}, {}, rid)
            check_case("reject_cleanup_when_client_busy", True, lambda: (bool(cl_res.get("cleaned")), cl_res.get("reason")))
            still_exists = busy_scratch.exists()
            check_case("busy_scratch_preserved_on_refusal", False, lambda: (still_exists, f"exists={still_exists}"))
        finally:
            globals()["list_sandbox_processes"] = orig_list

        # 14. Config placeholder rejected by stage_runtime_zip
        check_case("reject_runtime_config_placeholder", True, lambda: (bool(stage_runtime_zip({"runtimeSources": {"dshDesktopDir": "<REPLACE_WITH_DIR>"}}, base / "x.zip", base / "s.tgz")), "allowed"))

    all_passed = all(c["passed"] for c in results)
    print(json.dumps({
        "schema": "r15wsb1-selftest/1",
        "ok": all_passed,
        "total": len(results),
        "passed": sum(1 for c in results if c["passed"]),
        "failed": sum(1 for c in results if not c["passed"]),
        "cases": results,
    }, indent=2))
    return 0 if all_passed else 1


def main() -> int:
    parser = argparse.ArgumentParser(
        prog="wsb-env.py",
        description="R15-WSB1 reusable Windows Sandbox offline test environment entrypoint (default: read-only check).",
    )
    parser.add_argument("--config", type=pathlib.Path, default=None, help="Path to JSON config file (default: config.local.json)")
    sub = parser.add_subparsers(dest="cmd")

    sub.add_parser("check", help="Read-only host preflight and runtime source inventory (default; does not launch Sandbox)")
    sub.add_parser("selftest", help="Pure-data negative gate self-tests (zero Sandbox launch, zero network)")

    p_smoke = sub.add_parser("smoke", help="Launch isolated Sandbox for network/loopback/RO-input/32MiB transfer smoke")
    p_smoke.add_argument("--archive", type=pathlib.Path, required=True, help="New archive directory for run evidence")
    p_smoke.add_argument("--prev-sentinel-id", type=str, default=None, help="Previous runId to prove fresh guest reset")

    p_rt = sub.add_parser("runtime", help="Launch isolated Sandbox with offline DSH rc.4 + Node/pnpm + real Edge empty-Web double-launch")
    p_rt.add_argument("--archive", type=pathlib.Path, required=True, help="New archive directory for run evidence")
    p_rt.add_argument("--prev-sentinel-id", type=str, default=None, help="Previous runId to prove fresh guest reset")

    p_ver = sub.add_parser("verify", help="Re-verify an archived run directory purely from raw evidence data")
    p_ver.add_argument("archive", type=pathlib.Path, help="Archived run directory containing host.json/run-meta.json/config.xml")

    p_cl = sub.add_parser("cleanup", help="Clean up a verified run-owned scratch directory when no Sandbox instance is running")
    p_cl.add_argument("scratch", type=pathlib.Path, help="Path to R15WSB1-* scratch directory")
    p_cl.add_argument("--run-id", type=str, default=None, help="Expected runId from owner.json")

    args = parser.parse_args()
    cmd = args.cmd or "check"

    if cmd == "selftest":
        return run_selftest()
    if cmd == "verify":
        return verify_archived_dir(args.archive)

    cfg = load_config(args.config)
    if cmd == "check":
        env = build_host_env()
        info = query_host_status(cfg, env)
        print(json.dumps({"cmd": "check", "note": "read-only preflight; does not prove guest execution", "host": info}, indent=2))
        return 0 if info["readyForSmoke"] else 2
    if cmd == "smoke":
        return run_sandbox_session(cfg, "smoke", args.archive, args.prev_sentinel_id)
    if cmd == "runtime":
        return run_sandbox_session(cfg, "runtime", args.archive, args.prev_sentinel_id)
    if cmd == "cleanup":
        env = build_host_env()
        res = cleanup_scratch(args.scratch, cfg, env, args.run_id)
        print(json.dumps(res, indent=2))
        return 0 if res.get("cleaned") else 2
    parser.error(f"unknown command: {cmd}")
    return 2


if __name__ == "__main__":
    sys.exit(main())
