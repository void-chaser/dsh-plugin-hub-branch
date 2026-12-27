#!/usr/bin/env python3
"""R15-WSB1 Reusable Windows Sandbox Offline Environment Entrypoint.

Zero third-party dependencies. Compatible with Python 3.10+.
Default command is read-only `check`; never starts Sandbox, browser, or DSH implicitly.
"""
from __future__ import annotations

import argparse
import ctypes
import hashlib
import io
import json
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
    if not isinstance(routes, list) or len(routes) == 0:
        reasons.append("isolation-routes-empty")
    else:
        for rt in routes:
            fam = rt.get("family")
            idx = rt.get("ifIndex")
            expected_idx = loop_v4 if fam == "IPv4" else (loop_v6 if fam == "IPv6" else None)
            if expected_idx is None or idx != expected_idx:
                reasons.append("isolation-route-non-loopback-ifindex")
            if not rt.get("isLoopbackIf") or not rt.get("isLocalNextHop"):
                reasons.append("isolation-route-not-local-loopback")
            if rt.get("prefix") not in ALLOWED_ROUTE_PREFIXES:
                reasons.append("isolation-route-prefix-disallowed")

    dns = snap.get("dns") or {}
    dn_addr = sorted(dns.get("dotnetAddresses") or [])
    sys_addr = sorted(dns.get("systemAddresses") or [])
    if dn_addr != sys_addr or not dns.get("sourcesMatch"):
        reasons.append("isolation-dns-sources-mismatch")
    if dns.get("externalRegistryCount") != 0:
        reasons.append("isolation-external-dns-registry")
    cls = dns.get("classification")
    if cls == "none":
        if dn_addr != []:
            reasons.append("isolation-dns-none-but-nonempty")
    elif cls == "site-local-trio-no-route":
        if dn_addr != SITE_LOCAL_TRIO or dns.get("hasRouteToSiteLocalTrio") is not False:
            reasons.append("isolation-dns-trio-invalid-or-routable")
    else:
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
                arc = f"dsh-desktop/{rel}"
                zf.write(fpath, arcname=arc)
                total_files += 1
                total_bytes += fpath.stat().st_size
        if host_node and host_node.is_file():
            if is_reparse_or_symlink(host_node):
                raise ValueError("host-node-symlink-rejected")
            zf.write(host_node, arcname="host-node/node.exe")
            total_files += 1
            total_bytes += host_node.stat().st_size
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


def verify_output_directory(
    out_dir: pathlib.Path,
    mode: str,
    run_id: str,
    challenge: str,
    expected_blob_bytes: int,
    expected_blob_sha256: str,
    expected_zip_sha256: str | None = None,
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
        rt_summary = {
            "versions": rt.get("versions"),
            "pnpmSyntheticOk": (rt.get("pnpmSyntheticOffline") or {}).get("ok"),
            "edgePureLoopbackOk": (rt.get("edgePureLoopback") or {}).get("ok"),
            "dshFirstOk": (rt.get("dshFirstLaunch") or {}).get("ok"),
            "dshSecondOk": (rt.get("dshSecondLaunch") or {}).get("ok"),
            "dnsClassification": (iso_init.get("dns") or {}).get("classification"),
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
    if mode == "runtime":
        driver_bytes = (GUEST_DIR / "runtime-driver.mjs").read_bytes()
        (in_dir / "runtime-driver.mjs").write_bytes(driver_bytes)
        (archive_dir / "guest-runtime-driver.mjs").write_bytes(driver_bytes)
        hashes["runtimeDriverSha256"] = sha256_bytes(driver_bytes)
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
            out_dir, mode, run_id, challenge, blob_bytes, blob_sha, expected_zip_sha
        )

    # Determine cleanup state
    if not busy_procs and host_rec["launcherExitCode"] in (None, 0) and host_rec["inputUnchanged"]:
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
        and host_rec["launcherExitCode"] in (None, 0)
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


def verify_archived_dir(archive_dir: pathlib.Path) -> int:
    host_path = archive_dir / "host.json"
    meta_path = archive_dir / "run-meta.json"
    wsb_path = archive_dir / "config.xml"
    if not (host_path.is_file() and meta_path.is_file() and wsb_path.is_file()):
        print(json.dumps({"ok": False, "reasons": ["missing-archive-core-files"]}, indent=2))
        return 1
    host = read_safe_json(host_path)
    meta = read_safe_json(meta_path)
    wsb_bytes = wsb_path.read_bytes()
    reasons: list[str] = []
    if sha256_bytes(wsb_bytes) != host.get("configSha256"):
        reasons.append("config-xml-hash-mismatch")
    try:
        validate_wsb_xml(wsb_bytes, expected_memory_mb=host.get("memoryMB"), check_paths_exist=False)
    except Exception as ex:
        reasons.append(f"wsb-xml-invalid:{ex}")
    if host.get("runId") != meta.get("runId") or host.get("challenge") != meta.get("challenge"):
        reasons.append("host-meta-runid-mismatch")
    if not host.get("inputUnchanged"):
        reasons.append("host-input-changed")
    mode = meta.get("mode")
    run_id = meta.get("runId")
    for phase, fname in (("initial", "network-initial.json"), ("final", "network-final.json")):
        fp = archive_dir / fname
        if not fp.is_file():
            reasons.append(f"missing:{fname}")
        else:
            ok, rr = verify_isolation_snapshot(read_safe_json(fp), run_id, phase)
            if not ok:
                reasons.extend([f"{phase}:{x}" for x in rr])
    if mode == "runtime":
        fp = archive_dir / "network-pre-second-launch.json"
        if not fp.is_file():
            reasons.append("missing:network-pre-second-launch.json")
        else:
            ok, rr = verify_isolation_snapshot(read_safe_json(fp), run_id, "pre-second-launch")
            if not ok:
                reasons.extend([f"pre2:{x}" for x in rr])
        rp = archive_dir / "runtime.json"
        if not rp.is_file():
            reasons.append("missing:runtime.json")
        else:
            rt = read_safe_json(rp)
            if not rt.get("ok"):
                reasons.append("runtime-not-ok")
    res_p = archive_dir / "result.json"
    if not res_p.is_file():
        reasons.append("missing:result.json")
    else:
        res = read_safe_json(res_p)
        if not res.get("ok") or res.get("id") != run_id:
            reasons.append("result-invalid-or-not-ok")
    if not (host.get("verify") or {}).get("ok"):
        reasons.append("recorded-host-verify-not-ok")
    ok = len(reasons) == 0
    print(json.dumps({"ok": ok, "archiveDir": str(archive_dir), "mode": mode, "reasons": sorted(set(reasons))}, indent=2))
    return 0 if ok else 1


def make_synthetic_isolation(run_id: str, phase: str, *, dns_mode: str = "trio") -> dict[str, Any]:
    dns_addrs = list(SITE_LOCAL_TRIO) if dns_mode == "trio" else ([] if dns_mode == "none" else ["8.8.8.8"])
    cls = "site-local-trio-no-route" if dns_mode == "trio" else ("none" if dns_mode == "none" else "unknown-or-mismatch")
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
    if cmd == "verify":
        return verify_archived_dir(args.archive)
    if cmd == "cleanup":
        env = build_host_env()
        res = cleanup_scratch(args.scratch, cfg, env, args.run_id)
        print(json.dumps(res, indent=2))
        return 0 if res.get("cleaned") else 2
    parser.error(f"unknown command: {cmd}")
    return 2


if __name__ == "__main__":
    sys.exit(main())
