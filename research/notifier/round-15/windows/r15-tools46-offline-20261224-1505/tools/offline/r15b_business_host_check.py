#!/usr/bin/env python3
"""Physical-host, read-only review of the original R15B archive.

This module never changes a producer, bridge, kit, or archive.  It separates
observed contradictions (errors) from evidence the original producer did not
emit (gaps).  Missing trusted provenance is never promoted to a PASS.
"""
from __future__ import annotations

import argparse
import datetime as _dt
import hashlib
import json
import os
import pathlib
import re
import shutil
import stat
import subprocess
import sys
import tempfile
import xml.etree.ElementTree as ET
import zipfile
from typing import Any, Callable

HERE = pathlib.Path(__file__).resolve().parent
TOOLS_DIR = HERE.parent
DEFAULT_KIT_DIR = TOOLS_DIR / "notifier" / "kit"
PINNED_DSH_VERSION = "0.3.0-rc.5"
PINNED_TGZ_SHA256 = "d4a0357c120c01e4447478aafc4dc4ab0ae731baf4b5500db3c7b30e27460e87"
PINNED_CLIENT_JS_SHA256 = "c7f0e845b4ddc13e62775554625a5017aac6d78e6710f429e0e4c279348c7e0f"
PINNED_INDEX_JS_SHA256 = "39ebc3b8a37924f895c83a55dd318db5a3d56a04aa539d91be48284c0b1ff0e4"
HEX64 = re.compile(r"^[0-9a-f]{64}$")
HEX32 = re.compile(r"^[0-9a-f]{32}$")
SAFE_ZIP_NAME = re.compile(r"^[A-Za-z0-9._-]+(?:/[A-Za-z0-9._-]+)*$")
MAX_RESULTS_ZIP_BYTES = 64 * 1024 * 1024
MAX_ZIP_MEMBERS = 512
MAX_MEMBER_BYTES = 16 * 1024 * 1024
MAX_UNCOMPRESSED_BYTES = 80 * 1024 * 1024
MAX_LOG_BYTES = 8 * 1024 * 1024

TOP_FILES = {"meta.json", "samples.json", "results-summary.json", "matrix.tsv", "STATUS.md", "REPORT.md", "SHA256SUMS.txt"}
EVIDENCE_FILES = {
    "blocked-non-loopback.json", "cleanup.json", "commands-and-exit-codes.json",
    "host-h1.log", "host-h2.log", "install-audit.json", "install.log",
    "isolation-pre-restart.json", "isolation-pre-start.json", "observations.json",
    "outer-isolation-evidence.json", "profile-diff.json",
    "runtime-load-host-h1.log.json", "runtime-load-host-h2.log.json", "screenshot-captures.json",
}
SCREENSHOTS = {
    "screenshots/HIST-01-auto.png", "screenshots/HIST-02-auto.png", "screenshots/HIST-03-auto.png",
    "screenshots/HIST-04-auto.png", "screenshots/B3-01-auto.png", "screenshots/B3-02-auto.png",
    "screenshots/B3-03a-auto.png", "screenshots/B3-03b-auto.png", "screenshots/MULTI-02-b-continued.png",
}
ALLOWED_ZIP_MEMBERS = TOP_FILES | {f"evidence/{x}" for x in EVIDENCE_FILES} | SCREENSHOTS
DISABLE_TAGS = ("Networking", "ClipboardRedirection", "PrinterRedirection", "AudioInput", "VideoInput", "VGpu")
GRACEFUL_MECHANISMS = {"ctrl-break-graceful", "ipc-shutdown", "stdin-eof-graceful", "official-runprofile-shutdown"}


def _parse_batch_id_utc_ms(batch: Any) -> float | None:
    if not isinstance(batch, str):
        return None
    m = re.fullmatch(r"r15b-(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})", batch)
    if not m:
        return None
    try:
        y, mo, d, h, mi, s = (int(x) for x in m.groups())
        dt = _dt.datetime(y, mo, d, h, mi, s, tzinfo=_dt.timezone.utc)
        return dt.timestamp() * 1000.0
    except ValueError:
        return None
ROUTE_PREFIXES = {"127.0.0.0/8", "127.0.0.1/32", "127.255.255.255/32", "::1/128", "224.0.0.0/4", "255.255.255.255/32", "ff00::/8"}
TRIO = {"fec0:0:0:ffff::1", "fec0:0:0:ffff::2", "fec0:0:0:ffff::3"}

GAP_ORIGINAL_ARCHIVE = "r15b-host/2-or-original-runtime-kit-archive-missing-legacy-format-not-sufficient"
GAP_RELEASE_EVIDENCE = "physical-kit-release-evidence-missing-or-incomplete"


def _hash_large_regular(path: pathlib.Path, limit: int) -> tuple[int | None, str | None, list[str]]:
    try:
        before = os.lstat(path)
        if not stat.S_ISREG(before.st_mode) or stat.S_ISLNK(before.st_mode) or _reparse(before) or before.st_nlink != 1 or before.st_size < 0 or before.st_size > limit:
            return None, None, [f"not-single-regular-within-limit:{path.name}"]
        digest = hashlib.sha256()
        total = 0
        with open(path, "rb") as handle:
            while True:
                chunk = handle.read(1024 * 1024)
                if not chunk:
                    break
                total += len(chunk)
                if total > limit:
                    return None, None, [f"stream-size-limit:{path.name}"]
                digest.update(chunk)
        after = os.lstat(path)
        if total != before.st_size or (after.st_size, after.st_mtime_ns, after.st_ino) != (before.st_size, before.st_mtime_ns, before.st_ino):
            return None, None, [f"changed-while-hashing:{path.name}"]
        return total, digest.hexdigest(), []
    except OSError as exc:
        return None, None, [f"hash-read-failed:{path.name}:{type(exc).__name__}"]


def _sha(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _is_int(value: Any) -> bool:
    return type(value) is int


def _number(value: Any) -> bool:
    return type(value) in (int, float) and value == value


def _iso_ms(value: Any) -> float | None:
    if not isinstance(value, str) or not value:
        return None
    try:
        parsed = _dt.datetime.fromisoformat(value.replace("Z", "+00:00"))
        return parsed.timestamp() * 1000.0 if parsed.tzinfo is not None else None
    except ValueError:
        return None


def _reparse(st: os.stat_result) -> bool:
    return bool(getattr(st, "st_file_attributes", 0) & getattr(stat, "FILE_ATTRIBUTE_REPARSE_POINT", 0x400))


def _read_regular(path: pathlib.Path, limit: int) -> tuple[bytes | None, list[str]]:
    try:
        st = os.lstat(path)
    except OSError as exc:
        return None, [f"not-regular-or-missing:{path.name}:{type(exc).__name__}"]
    if not stat.S_ISREG(st.st_mode) or stat.S_ISLNK(st.st_mode) or _reparse(st):
        return None, [f"not-regular:{path.name}"]
    errors: list[str] = []
    if st.st_nlink != 1:
        errors.append(f"hardlink-count:{path.name}:{st.st_nlink}")
    if st.st_size < 0 or st.st_size > limit:
        return None, errors + [f"size-invalid:{path.name}:{st.st_size}"]
    try:
        with open(path, "rb") as handle:
            raw = handle.read(limit + 1)
    except OSError as exc:
        return None, errors + [f"read-failed:{path.name}:{type(exc).__name__}"]
    if len(raw) != st.st_size or len(raw) > limit:
        return None, errors + [f"changed-while-reading:{path.name}"]
    return raw, errors


def _load_json(raw: bytes | None) -> Any:
    if raw is None:
        return None
    try:
        return json.loads(raw.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError):
        return None


def strict_extract_results_zip(zip_path: pathlib.Path, dest: pathlib.Path, *, expected_sha256: str | None = None, expected_size: int | None = None) -> dict[str, Any]:
    """Validate all untrusted members in memory before writing any of them."""
    errors: list[str] = []
    raw, read_errors = _read_regular(zip_path, MAX_RESULTS_ZIP_BYTES)
    errors.extend(read_errors)
    if raw is None:
        return {"ok": False, "errors": errors, "members": [], "extracted": False}
    actual_sha = _sha(raw)
    if expected_size is not None and len(raw) != expected_size:
        errors.append(f"results-zip-size-vs-trusted-capture-mismatch:{len(raw)}!={expected_size}")
    if expected_sha256 is not None and actual_sha != expected_sha256:
        errors.append("results-zip-sha256-vs-trusted-capture-mismatch")
    members: list[dict[str, Any]] = []
    payloads: dict[str, bytes] = {}
    seen_lower: set[str] = set()
    total = 0
    try:
        with zipfile.ZipFile(zip_path, "r") as zf:
            infos = zf.infolist()
            if not infos or len(infos) > MAX_ZIP_MEMBERS:
                errors.append(f"zip-member-count-invalid:{len(infos)}")
            for info in infos:
                name = info.filename
                if not isinstance(name, str) or "\\" in name or "\x00" in name or not SAFE_ZIP_NAME.fullmatch(name):
                    errors.append(f"zip-member-path-not-canonical:{name[:100]!r}")
                    continue
                if name.lower() in seen_lower:
                    errors.append(f"zip-member-duplicate-casefold:{name}")
                    continue
                seen_lower.add(name.lower())
                if info.is_dir() or name.endswith("/") or name.endswith("."):
                    errors.append(f"zip-member-directory-or-dot-name:{name}")
                    continue
                if name not in ALLOWED_ZIP_MEMBERS:
                    errors.append(f"zip-member-not-whitelisted:{name}")
                    continue
                if info.flag_bits & 0x1:
                    errors.append(f"zip-member-encrypted:{name}")
                    continue
                if info.compress_type not in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED):
                    errors.append(f"zip-member-compression-disallowed:{name}")
                    continue
                unix_type = (info.external_attr >> 16) & 0xF000
                if unix_type not in (0, stat.S_IFREG):
                    errors.append(f"zip-member-not-regular-file:{name}:mode={oct(unix_type)}")
                    continue
                if not _is_int(info.file_size) or info.file_size < 0 or info.file_size > MAX_MEMBER_BYTES:
                    errors.append(f"zip-member-size-invalid:{name}:{info.file_size}")
                    continue
                total += info.file_size
                if total > MAX_UNCOMPRESSED_BYTES:
                    errors.append(f"zip-uncompressed-total-exceeds-limit:{total}")
                    continue
                try:
                    with zf.open(info, "r") as member:
                        chunks: list[bytes] = []
                        remaining = MAX_MEMBER_BYTES - info.file_size
                        while True:
                            chunk = member.read(1024 * 1024)
                            if not chunk:
                                break
                            chunks.append(chunk)
                            remaining -= len(chunk)
                            if remaining < 0:
                                raise ValueError("member-expanded-beyond-declared-size")
                        data = b"".join(chunks)
                except (zipfile.BadZipFile, RuntimeError, ValueError, NotImplementedError, EOFError, OSError) as exc:
                    errors.append(f"zip-member-read-or-crc-failed:{name}:{type(exc).__name__}")
                    continue
                if len(data) != info.file_size:
                    errors.append(f"zip-member-length-mismatch:{name}")
                    continue
                payloads[name] = data
                members.append({"name": name, "bytes": len(data), "sha256": _sha(data)})
    except (zipfile.BadZipFile, OSError, ValueError, EOFError) as exc:
        errors.append(f"zip-unreadable:{type(exc).__name__}")
    if len(payloads) != len(members):
        errors.append("zip-payload-set-mismatch")
    if not errors:
        try:
            dest.mkdir(parents=True, exist_ok=False)
            root = dest.resolve()
            for name in sorted(payloads):
                target = (dest / pathlib.Path(*name.split("/"))).resolve()
                if root not in target.parents:
                    raise ValueError(f"zip-extraction-path-escape:{name}")
                target.parent.mkdir(parents=True, exist_ok=True)
                with open(target, "xb") as out:
                    out.write(payloads[name])
        except (OSError, ValueError) as exc:
            errors.append(f"zip-safe-extraction-failed:{type(exc).__name__}")
    return {
        "ok": not errors, "errors": errors, "members": sorted(members, key=lambda x: x["name"]),
        "memberCount": len(members), "uncompressedBytes": total, "zipSha256": actual_sha,
        "zipBytes": len(raw), "extracted": not errors,
    }


def _host_archive_context(archive_dir: pathlib.Path, gaps: list[str]) -> tuple[dict[str, Any], list[str]]:
    errors: list[str] = []
    artifacts: dict[str, tuple[bytes, Any]] = {}
    for name, limit in (("host.json", 2 * 1024 * 1024), ("run-meta.json", 2 * 1024 * 1024), ("config.xml", 2 * 1024 * 1024), ("outer-isolation-evidence.json", 4 * 1024 * 1024), ("runtime-manifest.json", 64 * 1024 * 1024)):
        raw, errs = _read_regular(archive_dir / name, limit)
        errors.extend(errs)
        if raw is not None:
            artifacts[name] = (raw, _load_json(raw) if name.endswith(".json") else raw)
    if errors:
        return {"errors": errors}, errors
    host, meta, outer = (artifacts[n][1] for n in ("host.json", "run-meta.json", "outer-isolation-evidence.json"))
    manifest = artifacts["runtime-manifest.json"][1]
    xml = artifacts["config.xml"][0]
    if not all(isinstance(x, dict) for x in (host, meta, outer, manifest)):
        errors.append("host-meta-outer-or-runtime-manifest-not-object")
        return {"errors": errors}, errors
    if host.get("schema") != "r15b-host/2" or host.get("schemaMetaRun") != "r15b-run-meta/1" or meta.get("schema") != "r15b-run-meta/1":
        errors.append("host-or-meta-schema-not-trusted-r15b-host-2")
    run_id, challenge = host.get("runId"), host.get("challenge")
    if not isinstance(run_id, str) or not HEX32.fullmatch(run_id) or meta.get("runId") != run_id or host.get("mode") != "r15b-notifier" or meta.get("mode") != "r15b-notifier":
        errors.append("runId-or-mode-host-meta-mismatch")
    if not isinstance(challenge, str) or not HEX32.fullmatch(challenge) or meta.get("challenge") != challenge:
        errors.append("challenge-host-meta-mismatch")
    if host.get("expectedDshVersion") != PINNED_DSH_VERSION or meta.get("expectedDshVersion") != PINNED_DSH_VERSION or outer.get("expectedDshVersion") != PINNED_DSH_VERSION:
        errors.append("pinned-dsh-version-mismatch")
    if host.get("pinnedTgzSha256") != PINNED_TGZ_SHA256 or outer.get("pinnedTgzSha256") != PINNED_TGZ_SHA256 or meta.get("hashes", {}).get("pinnedTgzSha256") != PINNED_TGZ_SHA256:
        errors.append("pinned-r14-tgz-digest-mismatch")
    config_sha, outer_sha, manifest_sha = _sha(xml), _sha(artifacts["outer-isolation-evidence.json"][0]), _sha(artifacts["runtime-manifest.json"][0])
    hashes = meta.get("hashes") if isinstance(meta.get("hashes"), dict) else {}
    for label, actual, recorded in (
        ("host.config", config_sha, host.get("configSha256")), ("meta.config", config_sha, hashes.get("configXmlSha256")),
        ("outer.config", config_sha, outer.get("configSha256")), ("meta.outer", outer_sha, hashes.get("outerEvidenceSha256")), ("host.outer", outer_sha, host.get("outerEvidenceSha256")),
    ):
        if not isinstance(recorded, str) or not HEX64.fullmatch(recorded) or actual != recorded:
            errors.append(f"sha-binding-mismatch:{label}")
    if host.get("outerCaptureSha256") != outer_sha:
        errors.append("host-outer-capture-digest-mismatch")
    if outer.get("schema") != "r15-outer-wsb/2" or outer.get("environmentId") != run_id or outer.get("runId") != run_id or outer.get("challenge") != challenge or outer.get("mode") != "r15b-notifier":
        errors.append("outer-schema-or-runId-challenge-mode-binding-mismatch")
    if outer.get("phase") != "pre-launch-physical-host" or not isinstance(outer.get("source"), str) or not outer.get("source"):
        errors.append("outer-physical-phase-or-source-missing")
    if outer.get("capturedAt") != meta.get("createdUtc") or outer.get("capturedAt") != host.get("startedUtc") or _iso_ms(outer.get("capturedAt")) is None or not _is_int(outer.get("observedAtMs")) or abs(_iso_ms(outer["capturedAt"]) - outer["observedAtMs"]) > 2000:
        errors.append("outer-capture-time-not-correlated-to-meta-host-or-epoch")
    # The top-level compatibility fields keep the untouched kit's required shape;
    # they are not usable as host measurements and must explicitly say so.
    if outer.get("configuredNetworking") != "Disable" or outer.get("attachedNicCount") != 0 or outer.get("hostOnlyOrSharedNatEnabled") is not False or outer.get("hostToGuestNetworkDisabled") is not True or outer.get("topLevelPolicyFieldsAreConfiguredAssertionsNotMeasured") is not True or outer.get("actualGuestNetworkObservedByPhysicalHost") is not False:
        errors.append("outer-must-derive-kit-compatible-policy-from-xml-and-label-it-configured-not-measured")
    facts = outer.get("rawFacts") if isinstance(outer.get("rawFacts"), dict) else {}
    xml_facts = facts.get("wsbXml") if isinstance(facts.get("wsbXml"), dict) else {}
    reread = xml_facts.get("rereadUtf8")
    try:
        reread_bytes = reread.encode("utf-8") if isinstance(reread, str) else b""
    except UnicodeEncodeError:
        reread_bytes = b""
    if xml_facts.get("sha256") != config_sha or xml_facts.get("bytes") != len(xml) or xml_facts.get("rereadSha256") != config_sha or reread_bytes != xml or xml_facts.get("source") != "physical-host:re-read-staged-sandbox.wsb-and-archive-copy" or xml_facts.get("networking") != "Disable" or not isinstance(facts.get("derivation"), str):
        errors.append("outer-raw-xml-reread-facts-not-byte-identical-to-actual-archived-config")
    scope = facts.get("observationScope") if isinstance(facts.get("observationScope"), dict) else {}
    if scope.get("configuredFromActualXml") != ["Networking", "MappedFolders", "LogonCommand", "MemoryInMB"] or scope.get("actualHostObserved") != ["processSnapshot", "launcher"] or not isinstance(scope.get("guestNetworkMeasurement"), str):
        errors.append("outer-observation-scope-does-not-distinguish-configured-and-observed-facts")
    launcher = facts.get("launcher") if isinstance(facts.get("launcher"), dict) else {}
    if launcher.get("exists") is not True or not isinstance(launcher.get("path"), str) or not re.search(r"(?i)(^|[\\/])WindowsSandbox\.exe$", launcher["path"]) or not isinstance(launcher.get("sha256"), str) or not HEX64.fullmatch(launcher["sha256"]):
        errors.append("outer-actual-launcher-fact-missing-or-invalid")
    proc = facts.get("processSnapshot") if isinstance(facts.get("processSnapshot"), dict) else {}
    if proc.get("source") != "physical-host:CIM-Win32_Process" or proc.get("exitCode") != 0 or not isinstance(proc.get("entries"), list) or not proc["entries"]:
        errors.append("outer-actual-process-snapshot-unavailable-or-empty")
    elif any(not isinstance(e, dict) or not _is_int(e.get("pid")) or e.get("pid", 0) <= 0 or not isinstance(e.get("name"), str) for e in proc["entries"]):
        errors.append("outer-actual-process-snapshot-malformed")
    elif any(e.get("pid") == host.get("launcherPid") for e in proc["entries"]):
        errors.append("outer-pre-launch-process-snapshot-already-contained-launcher")
    if "GUEST_OS_NETWORK" in facts:
        errors.append("outer-raw-facts-must-not-claim-direct-guest-os-network-observation")
    try:
        root = ET.fromstring(xml)
        if root.tag != "Configuration" or any(root.findtext(tag) != "Disable" for tag in DISABLE_TAGS):
            errors.append("actual-config-xml-security-flags-invalid")
        if not _is_int(int(root.findtext("MemoryInMB") or "")) or int(root.findtext("MemoryInMB") or "0") <= 0:
            errors.append("actual-config-xml-memory-invalid")
        maps = root.find("MappedFolders")
        mapped = {m.findtext("SandboxFolder"): (m.findtext("ReadOnly"), m.findtext("HostFolder")) for m in list(maps)} if maps is not None else {}
        if len(list(maps) if maps is not None else []) != 2 or set(mapped) != {r"C:\WSBInput", r"C:\WSBOutput"}:
            errors.append("actual-config-xml-mapped-folders-invalid")
        elif mapped[r"C:\WSBInput"][0] != "true" or mapped[r"C:\WSBOutput"][0] != "false" or not all(isinstance(v[1], str) and v[1] for v in mapped.values()):
            errors.append("actual-config-xml-mapped-folder-mode-or-source-invalid")
        expected_maps = [{"hostFolder": m.findtext("HostFolder"), "sandboxFolder": m.findtext("SandboxFolder"), "readOnly": m.findtext("ReadOnly")} for m in list(maps) if m is not None] if maps is not None else []
        if xml_facts.get("configuredMappedFolders") != expected_maps:
            errors.append("outer-raw-xml-mapped-folders-differ-from-independent-parse-of-archived-config")
        host_expected_pid_check = host.get("launcherPid")
        cmd = root.findtext("LogonCommand/Command") or ""
        if r"C:\WSBInput\r15b-bootstrap.ps1" not in cmd or "[scriptblock]::Create" not in cmd:
            errors.append("actual-config-xml-logon-command-not-r15b-inline-bootstrap")
    except (ET.ParseError, ValueError):
        errors.append("actual-config-xml-parse-failed")
    if manifest.get("zipSha256") != hashes.get("runtimeZipSha256") or not isinstance(manifest.get("zipSha256"), str) or not HEX64.fullmatch(manifest["zipSha256"]):
        errors.append("runtime-manifest-digest-vs-meta-input-digest-mismatch")
    if manifest.get("schema") != "r15wsb1-runtime-manifest/2" or (manifest.get("expectedVersions") or {}).get("dsh") != PINNED_DSH_VERSION or not _is_int(manifest.get("zipBytes")) or manifest["zipBytes"] <= 0:
        errors.append("runtime-manifest-schema-version-or-size-invalid")
    if not isinstance(hashes.get("runtimeZipSha256"), str) or not HEX64.fullmatch(hashes["runtimeZipSha256"]) or not isinstance(hashes.get("kitZipSha256"), str) or not HEX64.fullmatch(hashes["kitZipSha256"]) or not isinstance(hashes.get("probeLibSha256"), str) or not isinstance(hashes.get("bootstrapSha256"), str) or not isinstance(hashes.get("isolationEvidenceSha256"), str) or hashes.get("outerEvidenceSha256") != outer_sha:
        errors.append("meta-input-digest-set-malformed")
    for name, key in (("probe-lib.ps1", "probeLibSha256"), ("r15b-bootstrap.ps1", "bootstrapSha256")):
        local = TOOLS_DIR / "guest" / name
        raw, _ = _read_regular(local, 4 * 1024 * 1024)
        if raw is None or _sha(raw) != hashes.get(key) or host.get(key) != hashes.get(key):
            errors.append(f"meta-or-host-{key}-does-not-match-unmodified-local-guest-script")
    if hashes.get("runtimeManifestSha256") != manifest_sha or host.get("runtimeManifestSha256") != manifest_sha or hashes.get("configXmlSha256") != config_sha:
        errors.append("host-or-meta-runtime-manifest-or-config-file-hash-mismatch")
    actual_rt_bytes, actual_rt_sha, rt_errs = _hash_large_regular(archive_dir / "original-runtime.zip", 2 * 1024 * 1024 * 1024)
    errors.extend(rt_errs)
    if actual_rt_sha != hashes.get("runtimeZipSha256") or actual_rt_sha != host.get("runtimeZipSha256") or actual_rt_bytes != manifest.get("zipBytes") or actual_rt_bytes != hashes.get("runtimeZipBytes") or actual_rt_bytes != host.get("runtimeZipBytes"):
        errors.append("original-runtime-zip-bytes-do-not-match-manifest-meta-host-digests")
    kit_manifest_raw, errs = _read_regular(archive_dir / "original-kit-MANIFEST.sha256", 1024 * 1024)
    errors.extend(errs)
    kit_manifest_sha = _sha(kit_manifest_raw) if kit_manifest_raw is not None else None
    tgz_line = PINNED_TGZ_SHA256 + " *artifacts/wingsky-1-dsh-notifier-0.2.13.tgz"
    if kit_manifest_raw is None or kit_manifest_sha != hashes.get("kitManifestSha256") or kit_manifest_sha != host.get("kitManifestSha256") or tgz_line not in kit_manifest_raw.decode("utf-8", "replace").splitlines():
        errors.append("original-kit-manifest-not-byte-bound-or-does-not-pin-r14")
    if host.get("unexpectedOutboxEntries") not in (None, []):
        errors.append("host-reported-unexpected-outbox-entries")
    kit_zip_raw, errs = _read_regular(archive_dir / "original-r15-kit.zip", MAX_RESULTS_ZIP_BYTES)
    errors.extend(errs)
    if kit_zip_raw is None or _sha(kit_zip_raw) != hashes.get("kitZipSha256") or _sha(kit_zip_raw) != host.get("kitZipSha256"):
        errors.append("original-staged-kit-zip-bytes-do-not-match-meta-host")
    elif kit_manifest_raw is not None:
        # Cross-verify actual staged kit ZIP members against original-kit-MANIFEST.sha256 when it is a real ZIP
        if kit_zip_raw.startswith(b"PK"):
            try:
                expected_kit: dict[str, str] = {}
                for raw_ln in kit_manifest_raw.decode("utf-8", "strict").splitlines():
                    ln = raw_ln.strip()
                    if not ln:
                        continue
                    mm = re.fullmatch(r"([0-9a-f]{64}) \*([A-Za-z0-9./_-]+)", ln)
                    if not mm:
                        errors.append("original-kit-manifest-line-invalid")
                        continue
                    expected_kit[mm.group(2)] = mm.group(1)
                with zipfile.ZipFile(archive_dir / "original-r15-kit.zip", "r") as kzf:
                    k_members: dict[str, bytes] = {}
                    for ki in kzf.infolist():
                        kn = ki.filename
                        if kn in k_members or "\\" in kn or kn.startswith("/") or ".." in kn.split("/"):
                            errors.append(f"original-kit-zip-unsafe-or-dup:{kn}")
                            continue
                        k_members[kn] = kzf.read(ki)
                    if set(k_members) != set(expected_kit) | {"MANIFEST.sha256"}:
                        errors.append("original-kit-zip-member-set-mismatch-manifest")
                    else:
                        if k_members.get("MANIFEST.sha256") != kit_manifest_raw:
                            errors.append("original-kit-zip-manifest-bytes-mismatch")
                        for rel, exp_sha in expected_kit.items():
                            if _sha(k_members[rel]) != exp_sha:
                                errors.append(f"original-kit-zip-member-hash-mismatch:{rel}")
            except (zipfile.BadZipFile, UnicodeDecodeError, OSError) as exc:
                errors.append(f"original-kit-zip-unreadable:{type(exc).__name__}")
    if host.get("memoryMB") != int(ET.fromstring(xml).findtext("MemoryInMB") or "-1"):
        errors.append("host-memory-does-not-match-archived-config-xml")
    return {"errors": errors, "host": host, "meta": meta, "outer": outer, "outerRaw": artifacts["outer-isolation-evidence.json"][0], "runtimeManifest": manifest, "configSha256": config_sha, "outerSha256": outer_sha, "runtimeManifestSha256": manifest_sha}, errors


def verify_result_zip_provenance(archive_dir: pathlib.Path, extract_dir: pathlib.Path, *, expected_run_id: str | None = None, expected_challenge: str | None = None, gaps: list[str] | None = None) -> dict[str, Any]:
    gaps = gaps if gaps is not None else []
    ctx, errors = _host_archive_context(archive_dir, gaps)
    if errors or "host" not in ctx:
        return {"ok": False, "errors": errors, "gaps": sorted(set(gaps)), "stage": "host-archive-binding"}
    host, meta = ctx["host"], ctx["meta"]
    if expected_run_id is not None and host["runId"] != expected_run_id:
        errors.append("outer-expected-runId-mismatch")
    if expected_challenge is not None and host["challenge"] != expected_challenge:
        errors.append("outer-expected-challenge-mismatch")
    captured = host.get("resultsZip") if isinstance(host.get("resultsZip"), dict) else {}
    captured_sha, captured_bytes = captured.get("sha256"), captured.get("bytes")
    trusted_capture = captured.get("file") == "r15b-results.zip" and captured.get("observedBy") == "physical-host:post-pickup-rehash" and isinstance(captured_sha, str) and bool(HEX64.fullmatch(captured_sha)) and _is_int(captured_bytes) and captured_bytes > 0
    if not trusted_capture:
        errors.append("host-did-not-record-trusted-post-pickup-original-results-zip-sha-and-size")
    zres = strict_extract_results_zip(archive_dir / "r15b-results.zip", extract_dir, expected_sha256=captured_sha if trusted_capture else None, expected_size=captured_bytes if trusted_capture else None)
    errors.extend(zres["errors"])
    output_ledger = host.get("guestOutputHashes") if isinstance(host.get("guestOutputHashes"), dict) else {}
    for fname, rec in output_ledger.items():
        if fname not in {"started.json", "result.json", "network-initial.json", "network-final.json", "r15b-results.zip", "r15b-check.stdout.json", "r15b-check.stderr.txt", "r15b-run.stdout.json", "r15b-run.stderr.txt", "r15b-verify-results.stdout.json", "r15b-verify-results.stderr.txt"} or not isinstance(rec, dict) or rec.get("observedBy") != "physical-host:post-pickup-rehash" or not isinstance(rec.get("sha256"), str) or not HEX64.fullmatch(rec["sha256"]) or not _is_int(rec.get("bytes")):
            errors.append(f"host-guest-output-ledger-malformed:{fname}")
            continue
        raw, errs = _read_regular(archive_dir / fname, MAX_RESULTS_ZIP_BYTES if fname.endswith(".zip") else 8 * 1024 * 1024)
        errors.extend(errs)
        if raw is None or _sha(raw) != rec["sha256"] or len(raw) != rec["bytes"]:
            errors.append(f"archived-guest-output-no-longer-matches-host-pickup-digest:{fname}")
    for required in ("started.json", "result.json", "r15b-results.zip"):
        if required not in output_ledger:
            errors.append(f"trusted-host-pickup-ledger-lacks:{required}")
    if trusted_capture and output_ledger.get("r15b-results.zip", {}).get("sha256") != captured_sha:
        errors.append("host-resultsZip-capture-not-identical-to-output-ledger")
    if not zres["extracted"]:
        return {"ok": False, "errors": errors, "gaps": sorted(set(gaps)), "stage": "strict-zip-extract", "zip": zres}
    ex = extract_dir
    started_raw, errs = _read_regular(archive_dir / "started.json", 8 * 1024 * 1024)
    errors.extend(errs)
    result_raw, errs2 = _read_regular(archive_dir / "result.json", 8 * 1024 * 1024)
    errors.extend(errs2)
    started, guest_result = _load_json(started_raw), _load_json(result_raw)
    if not isinstance(started, dict) or started.get("schema") != "r15b-started/1" or started.get("id") != host["runId"] or started.get("challenge") != host["challenge"] or started.get("mode") != "r15b-notifier" or started.get("guestUser") != "WDAGUtilityAccount" or _iso_ms(started.get("startedUtc")) is None:
        errors.append("started-identity-challenge-or-time-mismatch")
    if not isinstance(guest_result, dict) or guest_result.get("schema") != "r15b-guest-result/1" or guest_result.get("id") != host["runId"] or guest_result.get("challenge") != host["challenge"] or guest_result.get("mode") != "r15b-notifier":
        errors.append("guest-result-identity-or-challenge-mismatch")
    if isinstance(guest_result, dict):
        if guest_result.get("resultsZipSha256") != zres["zipSha256"] or guest_result.get("resultsZipBytes") != zres["zipBytes"]:
            errors.append("guest-zip-claim-does-not-match-actual-archived-bytes")
        if guest_result.get("outerEvidenceSha256") is not None and guest_result.get("outerEvidenceSha256") != ctx["outerSha256"]:
            errors.append("guest-outer-evidence-claim-mismatch")
        ended = _iso_ms(guest_result.get("endedUtc"))
        begun = _iso_ms(started.get("startedUtc")) if isinstance(started, dict) else None
        if ended is None or begun is None or ended < begun:
            errors.append("guest-result-endedUtc-invalid")
    try:
        embedded_outer = (ex / "evidence" / "outer-isolation-evidence.json").read_bytes()
        if embedded_outer != ctx["outerRaw"]:
            errors.append("embedded-outer-evidence-not-byte-identical-to-host-original")
    except OSError:
        errors.append("embedded-outer-evidence-unreadable")
    return {"ok": not errors, "errors": errors, "gaps": sorted(set(gaps)), "stage": "provenance", "zip": zres, "host": host, "guestResult": guest_result, "context": ctx}


def _check_snapshot(snap: Any, phase: str, run_id: str, challenge: str, errors: list[str], gaps: list[str]) -> dict[str, Any]:
    p = f"{phase}:"
    if not isinstance(snap, dict):
        errors.append(p + "snapshot-not-object")
        return {}
    if snap.get("schema") != "r15wsb1-isolation/1" or snap.get("id") != run_id or snap.get("phase") != phase:
        errors.append(p + "schema-id-or-phase-mismatch")
    if snap.get("challenge") != challenge:
        errors.append(p + "actual-live-probe-did-not-echo-host-injected-run-challenge")
    ts = _iso_ms(snap.get("capturedAtUtc"))
    if ts is None:
        errors.append(p + "capturedAtUtc-invalid")
    if snap.get("ok") is not True:
        errors.append(p + "live-probe-did-not-report-ok")
    reasons, errs = snap.get("reasons"), snap.get("errors")
    if not isinstance(reasons, list) or reasons or not isinstance(errs, list) or errs:
        errors.append(p + "live-probe-has-reasons-or-read-errors")
    ident = snap.get("guestIdentity") if isinstance(snap.get("guestIdentity"), dict) else {}
    for k in ("isWdag", "profileIsWdag", "tokenMatchesWdag"):
        if ident.get(k) is not True:
            errors.append(p + f"guestIdentity-{k}-not-true")
    if not isinstance(ident.get("osVersion"), str) or not ident["osVersion"].startswith("10.") or not _is_int(ident.get("osRevision")) or ident["osRevision"] <= 0:
        errors.append(p + "guest-identity-os-facts-missing")
    net = snap.get("net")
    if not isinstance(net, list) or len(net) != 1 or not isinstance(net[0], dict):
        errors.append(p + "net-must-contain-actual-single-interface")
        return {"capturedAtMs": ts}
    nic = net[0]
    v4, v6 = nic.get("v4Index"), nic.get("v6Index")
    if nic.get("type") != "Loopback" or nic.get("state") != "Up" or not _is_int(v4) or not _is_int(v6) or v4 <= 0 or v6 <= 0 or nic.get("nonLoopbackUnicastCount") != 0 or nic.get("gatewayCount") != 0:
        errors.append(p + "single-up-loopback-facts-invalid")
    if not isinstance(nic.get("dns"), list) or any(v not in ({"loopback"} | {x.lower() for x in TRIO}) for v in nic["dns"]):
        errors.append(p + "dotnet-interface-dns-not-loopback-or-site-local-trio")
    routes = snap.get("routes")
    if not isinstance(routes, list) or not routes:
        errors.append(p + "active-routes-empty-or-unreadable")
        routes = []
    for i, rt in enumerate(routes):
        if not isinstance(rt, dict) or rt.get("family") not in ("IPv4", "IPv6") or rt.get("prefix") not in ROUTE_PREFIXES or rt.get("isLoopbackIf") is not True or rt.get("isLocalNextHop") is not True:
            errors.append(p + f"route-{i}-not-loopback-local-allowed-prefix")
            continue
        if not _is_int(rt.get("ifIndex")) or rt["ifIndex"] != (v4 if rt["family"] == "IPv4" else v6):
            errors.append(p + f"route-{i}-ifIndex-does-not-match-dynamic-interface")
    dns = snap.get("dns") if isinstance(snap.get("dns"), dict) else {}
    for k in ("dotnetReadOk", "systemReadOk", "registryReadOk", "sourcesMatch"):
        if dns.get(k) is not True:
            errors.append(p + f"dns-{k}-not-true")
    da, sa = dns.get("dotnetAddresses"), dns.get("systemAddresses")
    if not isinstance(da, list) or not isinstance(sa, list) or da != sa or da not in ([], sorted(TRIO)):
        errors.append(p + "dual-source-dns-not-empty-or-exact-site-local-trio")
    if not _is_int(dns.get("externalRegistryCount")) or dns["externalRegistryCount"] != 0 or dns.get("hasRouteToSiteLocalTrio") is not False or dns.get("classification") != ("none" if da == [] else "site-local-trio-no-route"):
        errors.append(p + "dns-registry-or-classification-not-safe")
    for key in ("dotnetRecords", "systemRecords", "registryRecords"):
        recs = dns.get(key)
        if not isinstance(recs, list):
            errors.append(p + f"dns-{key}-missing")
            continue
        if key != "registryRecords" and not recs:
            errors.append(p + f"dns-{key}-empty")
        for j, rec in enumerate(recs):
            if not isinstance(rec, dict) or not isinstance(rec.get("addresses"), list):
                errors.append(p + f"dns-{key}-{j}-malformed")
                continue
            for addr in rec["addresses"]:
                norm = addr.split("%", 1)[0].lower() if isinstance(addr, str) else None
                is_loop = norm in ("loopback", "::1") or (isinstance(norm, str) and norm.startswith("127."))
                if key == "registryRecords":
                    if norm not in TRIO:
                        errors.append(p + f"dns-registry-{j}-has-non-trio-address")
                elif not is_loop and norm not in TRIO:
                    errors.append(p + f"dns-{key}-{j}-has-external-address")
    dr = dns.get("dotnetRecords") if isinstance(dns.get("dotnetRecords"), list) else []
    if not any(isinstance(r, dict) and r.get("interfaceType") == "Loopback" and r.get("state") == "Up" for r in dr):
        errors.append(p + "dotnet-dns-lacks-up-loopback-record")
    for k in ("activeNonLoopbackIps", "nonLoopbackLinks", "adapterUpCount", "forwardingCount"):
        if not _is_int(snap.get(k)) or snap[k] != 0:
            errors.append(p + f"{k}-not-integer-zero")
    proxy = snap.get("proxy") if isinstance(snap.get("proxy"), dict) else {}
    if not _is_int(proxy.get("envProxyCount")) or proxy["envProxyCount"] != 0 or proxy.get("userProxyEnabled") is not False or proxy.get("userAutoConfigUrl") is not False or not _is_int(proxy.get("winhttpExitCode")) or proxy.get("winhttpExitCode") != 0 or proxy.get("winhttpDirect") is not True:
        errors.append(p + "proxy-pac-or-winhttp-not-disabled-direct")
    tunnels = snap.get("tunnels") if isinstance(snap.get("tunnels"), dict) else {}
    if not _is_int(tunnels.get("tunnelInterfaceCount")) or tunnels["tunnelInterfaceCount"] != 0:
        errors.append(p + "tunnel-interface-count-not-zero")
    return {"capturedAtMs": ts, "loopbackIndices": [v4, v6], "routeCount": len(routes), "dnsClassification": dns.get("classification")}


def verify_environment_archive(archive_dir: pathlib.Path) -> dict[str, Any]:
    errors: list[str] = []
    gaps: list[str] = []
    ctx, errors = _host_archive_context(archive_dir, gaps)
    if errors or "host" not in ctx:
        return {"schema": "r15b-host-environment-verdict/1", "ok": False, "verdict": "FAIL", "errors": sorted(set(errors)), "gaps": sorted(set(gaps))}
    host, meta = ctx["host"], ctx["meta"]
    run_id, challenge = host["runId"], host["challenge"]
    snapshots: dict[str, dict[str, Any]] = {}
    for phase, name in (("initial", "network-initial.json"), ("final", "network-final.json")):
        raw, errs = _read_regular(archive_dir / name, 8 * 1024 * 1024)
        errors.extend(errs)
        if raw is not None:
            snapshots[phase] = _check_snapshot(_load_json(raw), phase, run_id, challenge, errors, gaps)
    started = _load_json(_read_regular(archive_dir / "started.json", 1024 * 1024)[0])
    result = _load_json(_read_regular(archive_dir / "result.json", 4 * 1024 * 1024)[0])
    ts0 = _iso_ms(started.get("startedUtc")) if isinstance(started, dict) else None
    te = _iso_ms(result.get("endedUtc")) if isinstance(result, dict) else None
    ti, tf = snapshots.get("initial", {}).get("capturedAtMs"), snapshots.get("final", {}).get("capturedAtMs")
    if ts0 is None or te is None or ti is None or tf is None or not (ts0 <= ti <= tf <= te):
        errors.append("observation-time-order-invalid:guest-started<=initial<=final<=ended")
    if host.get("launcherExitCode") != 0 or host.get("timedOut") is not False or host.get("lateResultObserved") is not False:
        errors.append("physical-launch-timeout-or-exit-not-clean")
    if not _is_int(host.get("launcherPid")) or host["launcherPid"] <= 0 or host.get("clientPidsAfterWait") != []:
        errors.append("launcher-pid-or-post-wait-process-list-invalid")
    if not _number(host.get("bootSeconds")) or not _number(host.get("elapsedToResultSeconds")) or not _number(host.get("elapsedTotalSeconds")) or host["bootSeconds"] < 0 or host["elapsedToResultSeconds"] < host["bootSeconds"] or host["elapsedTotalSeconds"] < host["elapsedToResultSeconds"]:
        errors.append("physical-launch-observed-timing-inconsistent")
    if host.get("inputUnchanged") is not True or host.get("automaticCleanup") is not True or host.get("cleanupStatus") != "auto-cleaned" or not isinstance(host.get("scratchCleanup"), dict) or host["scratchCleanup"].get("cleaned") is not True or host["scratchCleanup"].get("reason") != "ok":
        errors.append("host-input-unchanged-or-automatic-scratch-cleanup-not-verified")
    if gaps:
        gaps.append(GAP_ORIGINAL_ARCHIVE)
    return {
        "schema": "r15b-host-environment-verdict/1", "ok": not errors and not gaps, "verdict": "PASS" if not errors and not gaps else ("FAIL" if errors else "INCOMPLETE"),
        "errors": sorted(set(errors)), "gaps": sorted(set(gaps)), "runId": run_id, "challenge": challenge,
        "phases": snapshots, "source": "physical-host-read-only-recompute-of-original-r15b-archive",
        "coverage": "actual r15b host/meta bind config/outer/runtime-manifest; original guest snapshots checked for live isolation and ordering; outer XML policy recomputed",
        "limitations": "outer XML policy and path mappings are configured facts read from actual bytes; host pre-launch process snapshot is actual host observation; guest network isolation is actual guest probe output echoing host-issued challenge, not an independent host NIC measurement",
        "configSha256": ctx["configSha256"], "outerEvidenceSha256": ctx["outerSha256"], "runtimeManifestSha256": ctx["runtimeManifestSha256"],
    }


def validate_business_release(extract_dir: pathlib.Path) -> dict[str, Any]:
    errors: list[str] = []
    gaps: list[str] = []
    facts: dict[str, Any] = {}
    raw_logs: dict[str, Any] = {}

    def read_json(rel: str, limit: int = MAX_MEMBER_BYTES) -> dict[str, Any] | None:
        target = extract_dir / pathlib.Path(*rel.split("/"))
        if not os.path.lexists(target):
            return None
        raw, errs = _read_regular(target, limit)
        errors.extend(errs)
        obj = _load_json(raw)
        if raw is not None and not isinstance(obj, dict):
            errors.append(f"{rel}:not-object-or-invalid-json")
            return None
        return obj

    meta = read_json("meta.json")
    obs = read_json("evidence/observations.json")
    cleanup = read_json("evidence/cleanup.json")
    summary = read_json("results-summary.json")
    if meta is None or obs is None or cleanup is None or summary is None:
        gaps.append(GAP_RELEASE_EVIDENCE + ":missing-report-or-observation-file")
        return {"ok": False, "errors": sorted(set(errors)), "gaps": sorted(set(gaps)), "facts": facts}
    batch = meta.get("batchId")
    batch_ms = _parse_batch_id_utc_ms(batch)
    if batch_ms is None or meta.get("synthetic") is not False or meta.get("runKind") != "real-host-r15b":
        errors.append("meta-batch-or-real-run-kind-invalid")
    for label, obj in (("cleanup", cleanup), ("results-summary", summary)):
        if obj.get("batchId") != batch:
            errors.append(f"release-batch-contamination:{label}")
    if obs.get("_batchId") is not None and obs.get("_batchId") != batch:
        errors.append("release-batch-contamination:observations")
    if meta.get("abortedStage") is not None or meta.get("abortedReason") is not None or cleanup.get("abortedStage") is not None:
        errors.append("run-was-aborted-no-normal-release-claim")
    if cleanup.get("runtimeRemoved") is not True or cleanup.get("cleanupErrorsCount") != 0 or cleanup.get("cleanupErrors") != []:
        errors.append("cleanup-did-not-complete-cleanly")
    registered, stopped = cleanup.get("registeredProcs"), cleanup.get("procsStopped")
    if not isinstance(registered, list) or not isinstance(stopped, list):
        gaps.append(GAP_RELEASE_EVIDENCE + ":cleanup-process-ledgers-absent")
        return {"ok": False, "errors": sorted(set(errors)), "gaps": sorted(set(gaps)), "facts": facts}
    rst_raw = obs.get("RST-01")
    rst = rst_raw if isinstance(rst_raw, dict) else {}
    if rst_raw is None:
        gaps.append(GAP_RELEASE_EVIDENCE + ":RST-01-missing")
    elif not isinstance(rst_raw, dict):
        errors.append("RST-01-malformed")
    if rst and rst.get("restartCount") != 1:
        errors.append("restart-count-not-exactly-one")
    for k in ("gracefulShutdownBeforeRestart", "preRestartIsolationOk", "samePackageVerifiedAfterRestart", "loadedClientResourceVerifiedAfterRestart", "systemChannelStillDisabled", "browserObserverAliveAfterRestart", "configReadbackMatches", "historyAllFieldsAndOrderMatch", "auditCompletedBeforePostRestartSend", "behaviorConsistentAfterRestart"):
        if rst and k not in rst:
            gaps.append(f"{GAP_RELEASE_EVIDENCE}:RST-01-{k}-missing")
        elif rst and rst.get(k) is not True:
            errors.append(f"RST-01-{k}-not-true")

    def valid_stop(obj: Any, label: str, where: str) -> dict[str, Any] | None:
        if not isinstance(obj, dict):
            gaps.append(f"{GAP_RELEASE_EVIDENCE}:{where}:stop-record-missing")
            return None
        if obj.get("label") != label or obj.get("mechanism") not in GRACEFUL_MECHANISMS or obj.get("forcedKill") is not False or obj.get("graceful") is not True or not _is_int(obj.get("exitCode")) or obj["exitCode"] != 0 or obj.get("aliveAfter") is not False or obj.get("stopped") is not True:
            errors.append(f"{where}:not-observed-graceful-zero-exit-stopped-and-aliveAfter-false")
        if obj.get("mechanism") == "official-runprofile-shutdown":
            attempts = obj.get("attempts")
            ce = obj.get("completionEvidence")
            nonce = obj.get("expectedNonce")
            if not isinstance(attempts, list) or len(attempts) == 0:
                errors.append(f"{where}:official-shutdown-attempts-empty")
            if not isinstance(nonce, str) or not HEX32.fullmatch(nonce):
                errors.append(f"{where}:official-shutdown-expected-nonce-invalid")
            if (not isinstance(ce, dict) or ce.get("schema") != "r15-official-runprofile-dispose/1" or
                    ce.get("outcome") != "resolved" or ce.get("disposeRejected") is not False or
                    ce.get("forcedExit") is not False or not _is_int(ce.get("shutdownCode")) or ce["shutdownCode"] != 0 or
                    ce.get("nonce") != nonce or not _is_int(ce.get("pid")) or ce["pid"] <= 0 or
                    (obj.get("pid") is not None and ce["pid"] != obj.get("pid")) or
                    ce.get("desktopVersion") != PINNED_DSH_VERSION or
                    not _is_int(ce.get("launchSequence")) or ce["launchSequence"] <= 0):
                errors.append(f"{where}:official-shutdown-completion-receipt-invalid")
            else:
                ts_vals = [ce.get("startedAtMs"), ce.get("requestSeenAtMs"), ce.get("observedAtMs"), ce.get("receiptWrittenAtMs"), obj.get("requestedAtMs"), obj.get("exitObservedAtMs")]
                if not all(_number(v) for v in ts_vals) or not (ts_vals[0] <= ts_vals[4] <= ts_vals[1] <= ts_vals[2] <= ts_vals[3] <= ts_vals[5]):
                    errors.append(f"{where}:official-shutdown-receipt-timing-invalid")
        return obj

    by_label: dict[str, list[Any]] = {}
    for item in stopped:
        if isinstance(item, dict):
            by_label.setdefault(str(item.get("label")), []).append(item)
    stops: dict[str, dict[str, Any]] = {}
    for label in ("host-h1.log", "host-h2.log"):
        entries = by_label.get(label, [])
        if len(entries) == 0:
            gaps.append(f"{GAP_RELEASE_EVIDENCE}:cleanup-procsStopped:{label}:missing")
            continue
        if len(entries) != 1:
            errors.append(f"cleanup-procsStopped:{label}:expected-exactly-one:got-{len(entries)}")
            continue
        if label not in registered:
            errors.append(f"cleanup-registeredProcs-missing:{label}")
        stp = valid_stop(entries[0], label, f"cleanup-procsStopped:{label}")
        if stp is not None:
            stops[label] = stp
    h1, sd = stops.get("host-h1.log"), rst.get("shutdownEvidence")
    if not isinstance(sd, dict):
        gaps.append(GAP_RELEASE_EVIDENCE + ":RST-01-first-host-shutdownEvidence-missing")
    else:
        valid_stop(sd, "host-h1.log", "RST-01-shutdownEvidence")
        if h1 is not None and sd != h1:
            errors.append("RST-01-shutdownEvidence-not-identical-to-final-cleanup-host-h1-stop")
    audits: dict[str, dict[str, Any]] = {}
    for label in ("host-h1.log", "host-h2.log"):
        audit = read_json(f"evidence/runtime-load-{label}.json")
        if audit is None:
            continue
        audits[label] = audit
        if audit.get("schemaVersion") != 1 or not _is_int(audit.get("hostPid")) or audit["hostPid"] <= 0 or audit.get("hostVersion") != PINNED_DSH_VERSION:
            errors.append(f"runtime-load-{label}:schema-pid-or-version-invalid")
        loads = audit.get("notifierLoads")
        if not isinstance(loads, list) or not any(isinstance(x, dict) and isinstance(x.get("relativePath"), str) and x["relativePath"].replace("\\", "/").removeprefix("./") == "lib/index.js" and x.get("sha256") == PINNED_INDEX_JS_SHA256 and x.get("runtime") in ("cjs", "esm") and _is_int(x.get("bytes")) and x["bytes"] > 0 and _number(x.get("observedAtMs")) and x["observedAtMs"] > 0 for x in loads):
            errors.append(f"runtime-load-{label}:actual-host-notifier-entry-load-not-evidenced")
        raw, errs = _read_regular(extract_dir / "evidence" / label, MAX_LOG_BYTES)
        errors.extend(errs)
        if raw is not None:
            text = raw.decode("utf-8", "replace")
            fact = {"bytes": len(raw), "sha256": _sha(raw), "startupUrlMarker": bool(re.search(r"http://127\.0\.0\.1:\d+", text))}
            raw_logs[label] = fact
            if len(raw) == 0 or not fact["startupUrlMarker"]:
                errors.append(f"{label}:raw-log-empty-or-lacks-actual-host-startup-url")
    if len(audits) == 2:
        pid1, pid2 = audits["host-h1.log"].get("hostPid"), audits["host-h2.log"].get("hostPid")
        if not _is_int(pid1) or not _is_int(pid2) or pid1 == pid2:
            errors.append("runtime-load-two-hosts:do-not-show-two-distinct-os-pids")
        try:
            t1 = audits["host-h1.log"]["notifierLoads"][0]["observedAtMs"]
            t2 = audits["host-h2.log"]["notifierLoads"][0]["observedAtMs"]
            if not t1 < t2:
                errors.append("runtime-load-two-hosts:load-order-not-h1-before-h2")
        except (IndexError, KeyError, TypeError):
            pass
        inst = obs.get("INST-01") if isinstance(obs.get("INST-01"), dict) else {}
        sr = inst.get("serverRuntimeLoadEvidence") if isinstance(inst.get("serverRuntimeLoadEvidence"), dict) else {}
        if sr.get("verified") is not True or sr.get("observedHostPid") != pid1 or sr.get("expectedHostPid") != pid1 or sr.get("sha256") != PINNED_INDEX_JS_SHA256:
            errors.append("INST-01:server-runtime-load-not-bound-to-first-host-pid-and-entry-sha")
    facts.update({"hostStops": stops, "rawHostLogs": raw_logs, "runtimeLoadAudits": {k: {"hostPid": v.get("hostPid"), "notifierLoads": v.get("notifierLoads")} for k, v in audits.items()}})
    return {
        "schema": "r15b-host-release-verdict/1", "ok": not errors and not gaps, "errors": sorted(set(errors)), "gaps": sorted(set(gaps)), "facts": facts, "batchId": batch,
        "scope": "frozen-kit raw stop records, two distinct runtime-loaded host pids, two raw startup logs, and same-batch cleanup; guest kit instrumentation is not independent physical-host OS proof of guest process exit",
        "osLevelIndependentGuestProcessProof": False,
    }


def run_frozen_verifier(extract_dir: pathlib.Path, *, kit_dir: pathlib.Path = DEFAULT_KIT_DIR, node_exe: str | None = None, timeout_s: int = 180) -> dict[str, Any]:
    candidates = [node_exe, os.environ.get("R15B_HOST_NODE"), shutil.which("node"), r"D:\Apps\NodeJS\node.exe"]
    node = next((str(p) for p in candidates if p and pathlib.Path(p).is_file()), None)
    if not node:
        return {"invoked": False, "ok": False, "corePassed": False, "errors": ["physical-host-node-executable-not-found"], "exitCode": None}
    cli = kit_dir / "run-r15.cjs"
    if not cli.is_file() or not (kit_dir / "lib" / "evaluator.cjs").is_file():
        return {"invoked": False, "ok": False, "corePassed": False, "errors": ["frozen-kit-run-r15-or-evaluator-missing"], "exitCode": None}
    cmd = [node, str(cli), "verify-results", "--dir", str(extract_dir)]
    try:
        cp = subprocess.run(cmd, cwd=str(kit_dir.parent.parent), env={k: v for k, v in os.environ.items() if k.upper() not in {"NODE_OPTIONS", "NODE_PATH"}}, capture_output=True, timeout=timeout_s)
    except (OSError, subprocess.TimeoutExpired) as exc:
        return {"invoked": True, "ok": False, "corePassed": False, "errors": [f"physical-host-node-run-failed:{type(exc).__name__}"], "exitCode": None}
    out, err = cp.stdout.decode("utf-8", "replace"), cp.stderr.decode("utf-8", "replace")
    try:
        obj = json.loads(out)
    except json.JSONDecodeError:
        obj = None
    summary: dict[str, Any] = {"invoked": True, "command": ["node", "notifier/kit/run-r15.cjs", "verify-results", "--dir", "<physical-host-strict-extract>"], "processReturnCode": cp.returncode, "stdoutSha256": _sha(cp.stdout), "stderrSha256": _sha(cp.stderr), "stderrExcerpt": err[:1200], "errors": [], "corePassed": False}
    if not isinstance(obj, dict) or obj.get("mode") != "verify-results":
        summary["ok"] = False
        summary["errors"].append("frozen-kit-did-not-return-verify-results-object")
        return summary
    di, ic = obj.get("directoryIntegrity") or {}, obj.get("internalConsistency") or {}
    be = obj.get("businessEvaluation") if isinstance(obj.get("businessEvaluation"), dict) else {}
    ep, cl = obj.get("externalProvenance") or {}, obj.get("cleanup") or {}
    counts = be.get("counts") if isinstance(be.get("counts"), dict) else {}
    table = be.get("results") if isinstance(be.get("results"), list) else []
    concise = [{"id": x.get("id"), "status": x.get("status"), "errors": x.get("errors")} for x in table if isinstance(x, dict)]
    rc_matches = _is_int(cp.returncode) and _is_int(obj.get("exitCode")) and cp.returncode == obj.get("exitCode")
    core = (
        rc_matches
        and cp.returncode in (0, 2)
        and di.get("ok") is True and not di.get("errors")
        and ic.get("ok") is True and not ic.get("errors")
        and be.get("overallPassed") is True and counts.get("PASS") == 16 and counts.get("total") == 16
        and not be.get("failed") and not be.get("missing")
        and cl.get("ok") is True and not cl.get("errors")
    )
    expected_ext_only = (
        cp.returncode == 2 and obj.get("ok") is False and obj.get("exitCode") == 2
        and ep.get("ok") is False and ep.get("errors") == ["external-provenance-requires-lead-independent-verification"]
    )
    clean_success = (
        cp.returncode == 0 and obj.get("ok") is True and obj.get("exitCode") == 0
        and ep.get("ok") is True and not ep.get("errors")
    )
    summary.update({"frozenExitCode": obj.get("exitCode"), "frozenOk": obj.get("ok"), "corePassed": core, "ok": bool(core and (clean_success or expected_ext_only)), "directoryIntegrity": {"ok": di.get("ok"), "errors": di.get("errors")}, "internalConsistency": {"ok": ic.get("ok"), "errors": ic.get("errors"), "screenshotsChecked": len(ic.get("screenshotsChecked") or [])}, "businessEvaluation": {"overallPassed": be.get("overallPassed"), "counts": counts, "missing": be.get("missing"), "failed": be.get("failed"), "results": concise}, "cleanup": {"ok": cl.get("ok"), "errors": cl.get("errors")}, "externalProvenanceAsJudgedByGuestProcess": {"ok": ep.get("ok"), "errors": ep.get("errors")}, "trustDisposition": "default kit verify-results reserves provenance for independent host review (PRECONDITION_FAIL=2); host corePassed does not rewrite the kit exit code" if expected_ext_only else "default frozen verdict"})
    if not summary["ok"]:
        summary["errors"].append("physical-host-frozen-verifier-did-not-pass-directory-integrity-16-items-and-cleanup")
    return summary


def verify_business_archive(archive_dir: pathlib.Path, *, extract_dir: pathlib.Path | None = None, expected_run_id: str | None = None, expected_challenge: str | None = None, node_exe: str | None = None, kit_dir: pathlib.Path = DEFAULT_KIT_DIR, frozen_runner: Callable[..., dict[str, Any]] | None = None) -> dict[str, Any]:
    archive_dir = pathlib.Path(archive_dir)
    owned_tmp: pathlib.Path | None = None
    if extract_dir is None:
        owned_tmp = pathlib.Path(tempfile.mkdtemp(prefix="r15b-host-verify-"))
        extract_dir = owned_tmp / "strict"
    extract_dir = pathlib.Path(extract_dir)
    try:
        prov = verify_result_zip_provenance(archive_dir, extract_dir, expected_run_id=expected_run_id, expected_challenge=expected_challenge)
        if not prov.get("ok"):
            return {"schema": "r15b-host-business-verdict/1", "ok": False, "verdict": "FAIL", "stage": "provenance-or-zip", "errors": prov.get("errors", []), "gaps": prov.get("gaps", []), "guestClaimOnly": {"guestOk": (prov.get("guestResult") or {}).get("ok"), "usedAsProof": False}}
        release = validate_business_release(extract_dir)
        if frozen_runner is not None:
            frozen = frozen_runner(extract_dir, kit_dir=kit_dir, node_exe=node_exe)
        else:
            frozen = run_frozen_verifier(extract_dir, kit_dir=kit_dir, node_exe=node_exe)
        errors = [*(f"release:{x}" for x in release.get("errors", [])), *(f"frozen:{x}" for x in frozen.get("errors", []))]
        # Enforce batchId UTC timestamp window against host/guest window when batch_ms is valid
        batch_ms = _parse_batch_id_utc_ms(release.get("batchId"))
        guest_res = prov.get("guestResult") or {}
        if batch_ms is not None and isinstance(guest_res, dict):
            g_start = _iso_ms(guest_res.get("startedUtc"))
            g_end = _iso_ms(guest_res.get("endedUtc"))
            if g_start is not None and g_end is not None:
                # Allow 1s floor truncation for YYYYMMDDTHHMMSS vs millisecond startedUtc
                if batch_ms < (g_start - 1000.0) or batch_ms > (g_end + 1000.0):
                    errors.append("release:batch-id-outside-guest-time-window")
        # Detect contradictions between guest claim and physical-host frozen verifier verdict
        if guest_res.get("ok") is True and (frozen.get("ok") is not True or frozen.get("corePassed") is not True):
            errors.append("guest-ok-contradicts-physical-host-verifier")
        if guest_res.get("verifyResultsExitCode") not in (None, frozen.get("processReturnCode")) and frozen.get("invoked") is True:
            errors.append("guest-verify-exit-code-contradicts-physical-host-verifier")
        if frozen.get("ok") is not True or frozen.get("corePassed") is not True:
            errors.append("physical-host-frozen-verifier-verdict-not-ok-plus-core-passed")
        if frozen.get("errors"):
            errors.append("physical-host-frozen-verifier-reported-errors")
        gaps = sorted(set([*prov.get("gaps", []), *release.get("gaps", [])]))
        ctx = prov["context"]
        return {
            "schema": "r15b-host-business-verdict/1", "ok": not errors and not gaps, "verdict": "PASS" if not errors and not gaps else ("FAIL" if errors else "INCOMPLETE"), "errors": errors, "gaps": gaps,
            "source": "physical-host-strict-zip-review + raw frozen-kit release + separate local Node frozen-kit verify-results", "guestClaimsAreNotVerdicts": True,
            "provenance": {"runId": prov["host"]["runId"], "challenge": prov["host"]["challenge"], "resultsZip": {k: prov["zip"][k] for k in ("zipSha256", "zipBytes", "memberCount", "uncompressedBytes")}, "outerEvidenceSha256": ctx["outerSha256"], "runtimeManifestSha256": ctx["runtimeManifestSha256"], "configSha256": ctx["configSha256"]},
            "release": release, "frozenVerifier": frozen,
            "outerOsNetworkScope": "guest-produced live isolation snapshots; original outer only records configured settings and pre-launch time, no independent host observation of guest adapters",
        }
    finally:
        if owned_tmp is not None:
            shutil.rmtree(owned_tmp, ignore_errors=True)


def verify_archive(archive_dir: pathlib.Path, *, only: str = "all", **kwargs: Any) -> dict[str, Any]:
    archive_dir = pathlib.Path(archive_dir)
    if only == "environment":
        environment = verify_environment_archive(archive_dir)
        return {"schema": "r15b-host-archive-verdict/1", "ok": environment["ok"], "verdict": environment["verdict"], "environment": environment, "errors": environment.get("errors", []), "gaps": environment.get("gaps", [])}
    if only == "business":
        business = verify_business_archive(archive_dir, **kwargs)
        return {"schema": "r15b-host-archive-verdict/1", "ok": business["ok"], "verdict": business["verdict"], "business": business, "errors": business.get("errors", []), "gaps": business.get("gaps", [])}
    environment = verify_environment_archive(archive_dir)
    business = verify_business_archive(archive_dir, **kwargs)
    env_ok, bus_ok = environment.get("ok") is True, business.get("ok") is True
    identity_match = environment.get("runId") == business.get("provenance", {}).get("runId") and environment.get("challenge") == business.get("provenance", {}).get("challenge")
    errors = [*("environment:" + x for x in environment.get("errors", [])), *("business:" + x for x in business.get("errors", [])), *( [] if identity_match else ["environment-business-identity-binding-mismatch"])]
    gaps = sorted(set(environment.get("gaps", []) + business.get("gaps", [])))
    ok = env_ok and bus_ok and identity_match and not errors and not gaps
    return {"schema": "r15b-host-archive-verdict/1", "ok": ok, "verdict": "PASS" if ok else ("FAIL" if errors else "INCOMPLETE"), "environment": environment, "business": business, "identityBinding": {"runId": business.get("provenance", {}).get("runId"), "challenge": business.get("provenance", {}).get("challenge"), "environmentBusinessMatch": identity_match}, "errors": sorted(set(errors)), "gaps": gaps, "guestOkNeverTrustedAsProof": True}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--archive-dir", required=True, type=pathlib.Path)
    parser.add_argument("--only", choices=("all", "environment", "business"), default="all")
    parser.add_argument("--expected-run-id")
    parser.add_argument("--expected-challenge")
    parser.add_argument("--node-exe")
    parser.add_argument("--kit-dir", type=pathlib.Path, default=DEFAULT_KIT_DIR)
    args = parser.parse_args(argv)
    result = verify_archive(args.archive_dir, only=args.only, expected_run_id=args.expected_run_id, expected_challenge=args.expected_challenge, node_exe=args.node_exe, kit_dir=args.kit_dir)
    print(json.dumps(result, indent=2, ensure_ascii=False))
    return 0 if result["ok"] else 1


if __name__ == "__main__":
    sys.exit(main())
