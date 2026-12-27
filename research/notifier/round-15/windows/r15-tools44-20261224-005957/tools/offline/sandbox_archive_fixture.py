"""Build pure synthetic smoke archives for exercising the real wsb-env.py verify CLI.

No Sandbox, network, subprocess, registry or host inventory is used. The positive archive is
assembled in memory from the tool's own synthetic isolation snapshots and WSB XML builder;
only the negative variants mutate one field. Run under python -I -B.
"""
import copy
import hashlib
import importlib.util
import json
import pathlib
import sys


def digest(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def write_json(path: pathlib.Path, value: object) -> None:
    path.write_text(json.dumps(value, indent=2) + "\n", encoding="utf-8")


def main() -> int:
    root = pathlib.Path(__file__).resolve().parent.parent
    out = pathlib.Path(sys.argv[1]).resolve()
    scratch = out / "_fixture_build_scratch"
    in_dir = scratch / "input"
    out_dir = scratch / "output"
    in_dir.mkdir(parents=True, exist_ok=True)
    out_dir.mkdir(parents=True, exist_ok=True)
    out.mkdir(parents=True, exist_ok=True)

    spec = importlib.util.spec_from_file_location("r15_wsb_env_fixture", root / "wsb-env.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)

    run_id = "a1" * 16
    challenge = "b2" * 16
    memory_mb = 2048
    xml_bytes = module.build_wsb_xml(in_dir, out_dir, memory_mb)
    blob = b"r15-tools41-synthetic-transfer-blob-not-secret"
    host = {
        "schema": "r15wsb1-host/1", "runId": run_id, "challenge": challenge, "mode": "smoke",
        "memoryMB": memory_mb, "configSha256": digest(xml_bytes), "blobBytes": len(blob), "blobSha256": digest(blob),
        "inputUnchanged": True, "verify": {"ok": True}, "launcherPid": 4242, "launcherExitCode": 0,
        "automaticCleanup": True, "cleanupStatus": "auto-cleaned", "scratchCleanup": {"cleaned": True, "reason": "ok"},
        "clientPidsAfterWait": [], "lateResultObserved": False,
    }
    meta = {
        "schema": "r15wsb1-run-meta/1", "runId": run_id, "challenge": challenge, "mode": "smoke",
        "createdUtc": "2026-12-23T00:00:00Z", "previousSentinelRunId": None, "hashes": {"payloadBlobSha256": digest(blob)},
    }
    initial = module.make_synthetic_isolation(run_id, "initial")
    final = module.make_synthetic_isolation(run_id, "final")
    started = {"schema": "r15wsb1-started/1", "id": run_id, "challenge": challenge, "mode": "smoke", "guestUser": "WDAGUtilityAccount", "startedUtc": "2026-12-23T00:00:01Z"}
    result = {
        "schema": "r15wsb1-guest-result/1", "id": run_id, "challenge": challenge, "mode": "smoke", "ok": True, "stage": "done",
        "errorType": None, "errorLine": None, "errorCode": None, "errorDetail": None,
        "readonlyInput": {"writeDenied": True, "hResult": 2147942405},
        "sentinel": {"previousAbsent": True, "wroteCurrent": True, "previousExpectedId": None, "path": "C:\\WSBOutput\\R15WSB1-SENTINEL.txt"},
        "loopbackEcho": {"ipv4": {"ok": True}, "ipv6": {"ok": True}},
        "transfer": {"blobSha256": digest(blob), "blobBytes": len(blob)}, "isolationInitialOk": True, "isolationFinalOk": True,
    }

    variants: dict[str, tuple[dict, dict, dict, dict, dict]] = {}

    def add(name: str, mutate) -> None:
        h, m, i, f, s, r = copy.deepcopy(host), copy.deepcopy(meta), copy.deepcopy(initial), copy.deepcopy(final), copy.deepcopy(started), copy.deepcopy(result)
        mutate(h, m, i, f, s, r)
        variants[name] = (h, m, i, f, s, r)

    add("positive-smoke", lambda *a: None)
    add("bad-launcher-null", lambda h, *a: h.update(launcherExitCode=None))
    add("bad-launcher-missing", lambda h, *a: h.pop("launcherExitCode"))
    add("bad-launcher-string-zero", lambda h, *a: h.update(launcherExitCode="0"))
    add("bad-launcher-boolean-false", lambda h, *a: h.update(launcherExitCode=False))
    add("bad-launcher-nonzero", lambda h, *a: h.update(launcherExitCode=1))
    add("bad-launcher-null-with-cleanup-unproven", lambda h, *a: h.update(launcherExitCode=None, automaticCleanup=False, cleanupStatus="unverified"))
    add("bad-dotnet-record-down", lambda h, m, i, f, *a: (i["dns"]["dotnetRecords"][0].update(state="Down"), f["dns"]["dotnetRecords"][0].update(state="Down")))

    for name, (h, m, i, f, s, r) in variants.items():
        d = out / name
        d.mkdir(parents=True, exist_ok=True)
        (d / "config.xml").write_bytes(xml_bytes)
        write_json(d / "host.json", h)
        write_json(d / "run-meta.json", m)
        write_json(d / "network-initial.json", i)
        write_json(d / "network-final.json", f)
        write_json(d / "started.json", s)
        write_json(d / "result.json", r)

    print(json.dumps({"schema": "r15tools41-sandbox-archive-fixture/1", "syntheticOnly": True, "archives": list(variants), "memoryMB": memory_mb}, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
