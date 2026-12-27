#!/usr/bin/env python3
"""Issue and independently re-judge run-scoped Sandbox scratch cleanup receipts."""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import pathlib
import re
import stat
import sys
from datetime import datetime, timezone
from typing import Any

SCHEMA = "r15wsb1-cleanup-receipt/2"
MODES = ("auto", "attended", "posthoc")
HEX64 = re.compile(r"^[0-9a-f]{64}$")
HEX32 = re.compile(r"^[a-f0-9]{32}$")


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def sha(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _regular(path: pathlib.Path, limit: int = 8 * 1024 * 1024) -> bytes:
    st = path.lstat()
    if getattr(st, "st_file_attributes", 0) & getattr(stat, "FILE_ATTRIBUTE_REPARSE_POINT", 0x400):
        raise ValueError("reparse-refused")
    if not stat.S_ISREG(st.st_mode) or st.st_size > limit:
        raise ValueError("not-bounded-regular-file")
    return path.read_bytes()


def _regular_digest(path: pathlib.Path) -> tuple[int, str]:
    st = path.lstat()
    if getattr(st, "st_file_attributes", 0) & getattr(stat, "FILE_ATTRIBUTE_REPARSE_POINT", 0x400):
        raise ValueError("reparse-refused")
    if not stat.S_ISREG(st.st_mode):
        raise ValueError("not-regular-file")
    digest = hashlib.sha256()
    count = 0
    with path.open("rb") as handle:
        while chunk := handle.read(1024 * 1024):
            digest.update(chunk)
            count += len(chunk)
    if count != st.st_size:
        raise ValueError("regular-file-changed-during-inventory")
    return count, digest.hexdigest()


def _json(path: pathlib.Path) -> dict[str, Any]:
    obj = json.loads(_regular(path).decode("utf-8"))
    if not isinstance(obj, dict):
        raise ValueError("not-object")
    return obj


def capture_tree(scratch_dir: pathlib.Path, expected_run_id: str) -> dict[str, Any]:
    """Read-only identity/inventory capture; refuses links and non-regular entries."""
    if expected_run_id is None or not HEX32.fullmatch(expected_run_id):
        raise ValueError("valid-expected-run-id-required")
    root = scratch_dir.lstat()
    if getattr(root, "st_file_attributes", 0) & getattr(stat, "FILE_ATTRIBUTE_REPARSE_POINT", 0x400):
        raise ValueError("scratch-root-reparse-refused")
    if not stat.S_ISDIR(root.st_mode):
        raise ValueError("scratch-root-not-directory")
    entries: list[dict[str, Any]] = []
    total = 0
    for base, dirs, files in os.walk(scratch_dir, topdown=True, followlinks=False):
        bp = pathlib.Path(base)
        for name in sorted(dirs):
            p = bp / name
            if p.is_symlink() or getattr(p.lstat(), "st_file_attributes", 0) & 0x400:
                raise ValueError("reparse-directory-refused")
        for name in sorted(files):
            p = bp / name
            rel = p.relative_to(scratch_dir).as_posix()
            size, digest = _regular_digest(p)
            entries.append({"path": rel, "bytes": size, "sha256": digest})
            total += size
    entries.sort(key=lambda x: x["path"])
    owner = next((e for e in entries if e["path"] == "owner.json"), None)
    if owner is None:
        raise ValueError("owner-inventory-entry-missing")
    owner_obj = json.loads((scratch_dir / "owner.json").read_text(encoding="utf-8"))
    if owner_obj.get("schema") != "r15wsb1-owner/1" or owner_obj.get("runId") != expected_run_id:
        raise ValueError("owner-schema-or-runid-mismatch")
    return {
        "scratchName": scratch_dir.name,
        "scratchParent": str(scratch_dir.resolve().parent),
        "resolvedPath": str(scratch_dir.resolve()),
        "rootNotReparse": True,
        "regularFileCount": len(entries),
        "regularBytes": total,
        "ownerSha256": owner["sha256"],
        "ownerSchema": owner_obj["schema"],
        "ownerMode": owner_obj.get("mode"),
        "archiveDirAtCreation": owner_obj.get("archiveDir"),
        "inventorySha256": sha(json.dumps(entries, separators=(",", ":"), sort_keys=True).encode("utf-8")),
        "inventory": entries,
    }


def issue_receipt(
    archive_dir: pathlib.Path,
    scratch_dir: pathlib.Path,
    expected_run_id: str,
    *,
    mode: str,
    evidence: dict[str, Any],
    cleanup_result: dict[str, Any],
    receipt_path: pathlib.Path | None = None,
    tree: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Capture before-state, bind it to the archive, then persist a completed-deletion receipt."""
    if mode not in MODES:
        raise ValueError("cleanup-mode-invalid")
    meta = _json(archive_dir / "run-meta.json")
    if meta.get("runId") != expected_run_id:
        raise ValueError("archive-run-meta-runid-mismatch")
    if tree is None:
        tree = capture_tree(scratch_dir, expected_run_id)
    binding = {
        "metaSha256": sha(_regular(archive_dir / "run-meta.json")),
        "configSha256": sha(_regular(archive_dir / "config.xml")),
        "hostSha256": None,
    }
    host_path = archive_dir / "host.json"
    if host_path.exists():
        host = _json(host_path)
        if host.get("runId") != expected_run_id:
            raise ValueError("archive-host-runid-mismatch")
        if host.get("configSha256") != binding["configSha256"]:
            raise ValueError("archive-config-binding-invalid")
        binding["hostSha256"] = sha(_regular(host_path))
    elif mode != "auto":
        raise ValueError("archive-host-required-for-nonauto-cleanup")
    receipt: dict[str, Any] = {
        "schema": SCHEMA,
        "mode": mode,
        "phase": "before-delete",
        "issuedUtc": utc_now(),
        "runId": expected_run_id,
        "archiveDir": str(archive_dir.resolve()),
        "archiveBinding": binding,
        "scratch": tree,
        "processObservation": evidence.get("processObservation"),
        "preconditions": evidence.get("preconditions"),
        "cleanup": cleanup_result,
        "postDeletion": {"scratchExists": scratch_dir.exists(), "observedUtc": utc_now()},
    }
    if mode == "auto":
        receipt["exitBasis"] = evidence.get("exitBasis")
    elif mode == "attended":
        receipt["confirmation"] = evidence.get("confirmation")
    else:
        receipt["discovery"] = evidence.get("discovery")
    out = receipt_path if receipt_path is not None else archive_dir / "cleanup-receipt.json"
    data = (json.dumps(receipt, indent=2, ensure_ascii=False) + "\n").encode("utf-8")
    with out.open("xb") as f:
        f.write(data)
    return receipt


def verify_receipt(archive_dir: pathlib.Path, receipt_path: pathlib.Path, expected_mode: str | None = None) -> tuple[bool, list[str], dict[str, Any]]:
    """Independent raw-data judge. Does not issue, mutate, or execute the cleanup implementation."""
    reasons: list[str] = []
    try:
        r = _json(receipt_path)
    except Exception as ex:
        return False, [f"receipt-unreadable:{type(ex).__name__}"], {}
    if r.get("schema") != SCHEMA:
        reasons.append("receipt-schema-invalid")
    mode = r.get("mode")
    if mode not in MODES:
        reasons.append("receipt-mode-invalid")
    if expected_mode is not None and mode != expected_mode:
        reasons.append("receipt-mode-unexpected")
    try:
        meta = _json(archive_dir / "run-meta.json")
        host = _json(archive_dir / "host.json")
        meta_sha = sha(_regular(archive_dir / "run-meta.json"))
        host_sha = sha(_regular(archive_dir / "host.json"))
        cfg_sha = sha(_regular(archive_dir / "config.xml"))
    except Exception as ex:
        return False, [f"archive-unreadable:{type(ex).__name__}"], {}
    rid = meta.get("runId")
    if not isinstance(rid, str) or not HEX32.fullmatch(rid):
        reasons.append("archive-runid-invalid")
    if r.get("runId") != rid or host.get("runId") != rid:
        reasons.append("receipt-runid-not-bound-to-archive")
    if host.get("configSha256") != cfg_sha:
        reasons.append("archive-config-hash-mismatch")
    b = r.get("archiveBinding")
    host_binding_ok = (b.get("hostSha256") is None) if (isinstance(b, dict) and mode == "auto") else (isinstance(b, dict) and b.get("hostSha256") == host_sha)
    if not isinstance(b, dict) or b.get("metaSha256") != meta_sha or not host_binding_ok or b.get("configSha256") != cfg_sha:
        reasons.append("receipt-archive-binding-mismatch")
    scratch = r.get("scratch")
    if not isinstance(scratch, dict):
        reasons.append("before-state-inventory-missing")
        scratch = {}
    inv = scratch.get("inventory")
    if not isinstance(inv, list) or not inv:
        reasons.append("before-state-inventory-empty-or-invalid")
        inv = []
    seen: set[str] = set()
    tc = 0
    tb = 0
    owner_entry = None
    for e in inv:
        if not isinstance(e, dict):
            reasons.append("before-state-entry-invalid")
            continue
        p = e.get("path")
        n = e.get("bytes")
        h = e.get("sha256")
        if not isinstance(p, str) or not p or p.startswith("/") or "\\" in p or ":" in p or ".." in p.split("/") or p in seen:
            reasons.append("before-state-path-invalid-or-duplicate")
            continue
        seen.add(p)
        if type(n) is not int or n < 0 or not isinstance(h, str) or not HEX64.fullmatch(h):
            reasons.append("before-state-entry-identity-invalid")
            continue
        tc += 1
        tb += n
        if p == "owner.json":
            owner_entry = e
    if tc != len(inv) or tc != scratch.get("regularFileCount") or tb != scratch.get("regularBytes"):
        reasons.append("before-state-count-or-size-mismatch")
    if scratch.get("inventorySha256") != sha(json.dumps(inv, separators=(",", ":"), sort_keys=True).encode("utf-8")):
        reasons.append("before-state-inventory-digest-mismatch")
    if owner_entry is None or scratch.get("ownerSha256") != owner_entry.get("sha256"):
        reasons.append("before-state-owner-binding-missing")
    root = scratch.get("resolvedPath")
    if not isinstance(root, str) or not pathlib.PureWindowsPath(root).name.startswith("R15WSB") or not isinstance(scratch.get("archiveDirAtCreation"), str):
        reasons.append("before-state-scratch-identity-invalid")
    if scratch.get("rootNotReparse") is not True or scratch.get("ownerSchema") != "r15wsb1-owner/1":
        reasons.append("before-state-owner-or-reparse-evidence-invalid")
    po = r.get("processObservation")
    if not isinstance(po, dict) or po.get("matchedCount") != 0 or po.get("matched") != [] or not isinstance(po.get("observedUtc"), str) or not isinstance(po.get("source"), str):
        reasons.append("process-absence-observation-invalid")
    pre = r.get("preconditions")
    if not isinstance(pre, dict) or pre.get("runIdGuardMatched") is not True or pre.get("ownerSchemaMatched") is not True or pre.get("treePrecheckPassed") is not True or pre.get("parentPrefixMatched") is not True or pre.get("rootRegularDirectory") is not True:
        reasons.append("guarded-cleanup-preconditions-not-evidenced")
    cl = r.get("cleanup")
    if not isinstance(cl, dict) or cl.get("cleaned") is not True or cl.get("reason") != "ok" or cl.get("scratch") != root:
        reasons.append("deletion-result-not-successful")
    if cl.get("scratch") != root:
        reasons.append("deletion-result-target-mismatch")
    post = r.get("postDeletion")
    if not isinstance(post, dict) or post.get("scratchExists") is not False or not isinstance(post.get("observedUtc"), str):
        reasons.append("post-deletion-absence-not-observed")
    if mode == "auto":
        eb = r.get("exitBasis")
        if not isinstance(eb, dict) or type(eb.get("launcherExitCode")) is not int or eb.get("launcherExitCode") != 0 or eb.get("clientProcessCount") != 0 or eb.get("inputUnchanged") is not True:
            reasons.append("auto-exit-basis-invalid")
        if host.get("automaticCleanup") is not True or host.get("cleanupStatus") != "auto-cleaned":
            reasons.append("auto-host-cleanup-claim-missing")
        if not isinstance(host.get("launcherExitCode"), int) or host.get("launcherExitCode") != 0 or host.get("inputUnchanged") is not True or host.get("clientPidsAfterWait") != []:
            reasons.append("auto-host-exit-evidence-invalid")
        if isinstance(host.get("scratchCleanup"), dict) and host["scratchCleanup"].get("cleaned") is True and host["scratchCleanup"].get("reason") == "ok" and host["scratchCleanup"].get("scratch") != root:
            reasons.append("auto-host-cleanup-target-mismatch")
    elif mode == "attended":
        c = r.get("confirmation")
        if not isinstance(c, dict) or c.get("performed") is not True or c.get("userAttended") is not True or c.get("scope") != "this-batch-normal-exit-prompt" or not isinstance(c.get("confirmedUtc"), str) or c.get("confirmedUtc") == c.get("issuedUtc"):
            reasons.append("attended-confirmation-not-evidenced")
        if host.get("cleanupStatus") != "needs-confirmation-client-running" or host.get("automaticCleanup") is not False:
            reasons.append("attended-host-state-not-consistent")
        if r.get("exitBasis") is not None or r.get("discovery") is not None:
            reasons.append("attended-mode-cross-claim")
    elif mode == "posthoc":
        d = r.get("discovery")
        if not isinstance(d, dict) or d.get("exitedBeforeObservation") is not True or d.get("exitMethod") != "unknown-post-hoc" or d.get("userConfirmationObserved") is not False or d.get("historicalHostPreserved") is not True:
            reasons.append("posthoc-discovery-or-unknown-method-invalid")
        if host.get("cleanupStatus") != "needs-confirmation-client-running" or host.get("automaticCleanup") is not False:
            reasons.append("posthoc-historical-host-state-not-consistent")
        if r.get("confirmation") is not None or r.get("exitBasis") is not None:
            reasons.append("posthoc-mode-invented-confirmation-or-auto-exit")
    ok = not reasons
    return ok, reasons, {"ok": ok, "mode": mode, "runId": rid, "receiptSha256": sha(_regular(receipt_path)), "receipt": str(receipt_path), "reasons": reasons}


def main() -> int:
    p = argparse.ArgumentParser()
    p.add_argument("archive", type=pathlib.Path)
    p.add_argument("receipt", type=pathlib.Path)
    p.add_argument("--expect-mode", choices=MODES)
    a = p.parse_args()
    ok, reasons, view = verify_receipt(a.archive, a.receipt, a.expect_mode)
    print(json.dumps({"ok": ok, "reasons": reasons, **{k: v for k, v in view.items() if k not in ("ok", "reasons")}}, indent=2))
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
