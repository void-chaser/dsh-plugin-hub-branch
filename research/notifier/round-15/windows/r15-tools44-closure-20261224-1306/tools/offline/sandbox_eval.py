"""Evaluate the same synthetic snapshots emitted by integration.cjs with the sandbox runner.
Run under python -I -B. Reads only the cases file given on the command line; writes JSON to stdout.
No Sandbox launch, no network, no subprocess.
"""
import importlib.util
import json
import pathlib
import sys


def main() -> int:
    root = pathlib.Path(__file__).resolve().parent.parent
    cases_path = pathlib.Path(sys.argv[1])
    spec = importlib.util.spec_from_file_location("r15_wsb_env_offline", root / "wsb-env.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    payload = json.loads(cases_path.read_text(encoding="utf-8"))
    results = []
    for case in payload["cases"]:
        ok, reasons = module.verify_isolation_snapshot(case["snapshot"], "synthetic-run", "initial")
        results.append({
            "name": case["name"],
            "expectedOk": case["expectedOk"],
            "ok": bool(ok),
            "reasons": list(reasons),
            "pass": bool(ok) == bool(case["expectedOk"]),
        })
    failed = sum(1 for item in results if not item["pass"])
    print(json.dumps({"schema": "r15tools41-sandbox-parity/1", "python": sys.version.split()[0], "isolated": bool(sys.flags.isolated), "dontWriteBytecode": bool(sys.flags.dont_write_bytecode), "total": len(results), "failed": failed, "results": results}, indent=2))
    return 0 if failed == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
