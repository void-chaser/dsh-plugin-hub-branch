import hashlib
import json
import pathlib
import shutil
import sys
import tempfile

TOOLS = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(TOOLS))
import cleanup_evidence as ce


def main() -> int:
    root_arg = pathlib.Path(sys.argv[1]).resolve()
    assert root_arg.is_dir()
    run_id = "0123456789abcdef0123456789abcdef"
    scratch = pathlib.Path(tempfile.mkdtemp(prefix="cleanup-evidence-selftest-", dir=str(root_arg)))
    try:
        owner = {"schema": "r15wsb1-owner/1", "runId": run_id, "mode": "runtime"}
        (scratch / "owner.json").write_text(json.dumps(owner), encoding="utf-8")
        large_size = 128 * 1024 * 1024 + 1048577
        large = scratch / "owned-runtime-input.bin"
        with large.open("wb") as handle:
            handle.truncate(large_size)
        chunk = bytes(1024 * 1024)
        expected = hashlib.sha256()
        full, rest = divmod(large_size, len(chunk))
        for _ in range(full):
            expected.update(chunk)
        if rest:
            expected.update(chunk[:rest])
        tree = ce.capture_tree(scratch, run_id)
        entry = next(e for e in tree["inventory"] if e["path"] == large.name)
        owner_bytes = (scratch / "owner.json").stat().st_size
        bounded_refused = False
        try:
            ce._regular(large)
        except ValueError as ex:
            bounded_refused = str(ex) == "not-bounded-regular-file"
        checks = {
            "largeAccepted": entry["bytes"] == large_size and entry["sha256"] == expected.hexdigest(),
            "countsAndTotal": tree["regularFileCount"] == 2 and tree["regularBytes"] == large_size + owner_bytes,
            "receiptBoundedReadPreserved": bounded_refused,
        }
        result = {
            "schema": "r15-resume-cleanup-evidence-selftest/1",
            "syntheticOnly": True,
            "largeBytes": large_size,
            "checks": checks,
            "total": len(checks),
            "failed": sum(1 for v in checks.values() if not v),
            "ok": all(checks.values()),
        }
    finally:
        shutil.rmtree(scratch)
    result["scratchRemoved"] = not scratch.exists()
    result["ok"] = result["ok"] and result["scratchRemoved"]
    print(json.dumps(result))
    return 0 if result["ok"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
