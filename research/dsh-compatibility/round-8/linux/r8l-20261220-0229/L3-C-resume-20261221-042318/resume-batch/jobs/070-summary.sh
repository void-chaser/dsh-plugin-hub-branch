#!/usr/bin/env bash
# Job 070 (resume): Aggregate hash-verified first-round (010/020/040/060 + original 030 failure)
# with resume (030/050) outputs into /reports/l3-resume-summary.json.
# Timeout: 600s | Expected exit: 0 | Stop on failure: yes
set -Eeuo pipefail
umask 022

python3 - <<'PY'
import hashlib
import json
from pathlib import Path

first_dir = Path("/input/first-round-reports")
anchors_file = Path("/input/first-round-anchors.sha256")
resume_dir = Path("/reports")

def sha256_file(p: Path) -> str:
    h = hashlib.sha256()
    with p.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()

def verify_anchors(path: Path, base: Path) -> dict:
    verified = {}
    errors = []
    if not path.is_file():
        return {"ok": False, "errors": [f"missing anchors file: {path}"], "files": {}}
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line:
            continue
        parts = line.split()
        if len(parts) != 2:
            errors.append(f"malformed anchor line: {raw!r}")
            continue
        exp_sha, rel = parts
        fp = base / rel
        if fp.is_symlink() or not fp.is_file():
            errors.append(f"missing or symlinked first-round file: {rel}")
            verified[rel] = {"ok": False, "error": "missing"}
            continue
        got_sha = sha256_file(fp)
        ok = (got_sha == exp_sha.lower())
        verified[rel] = {"ok": ok, "expected": exp_sha, "got": got_sha}
        if not ok:
            errors.append(f"sha256 mismatch for {rel}: got={got_sha} exp={exp_sha}")
    return {"ok": len(errors) == 0, "errors": errors, "files": verified}

def check_phase(p: dict) -> bool:
    return bool(
        p.get("boundLoopback") is True
        and p.get("skillsStatus") == 200
        and p.get("verifyCount") == 1
        and p.get("verifyModelInvocable") is True
        and p.get("verifyPathInSlot") is True
        and p.get("notifierHealthStatus") == 200 and p.get("notifierHealthOk") is True
        and p.get("notifierConfigStatus") == 200 and p.get("notifierConfigOk") is True
        and p.get("mcpHealthStatus") == 200 and p.get("mcpHealthOk") is True
        and p.get("mcpServersStatus") == 200 and p.get("mcpServersIsObject") is True
        and p.get("usageHealthStatus") == 200 and p.get("usageHealthOk") is True
        and p.get("usageStatsStatus") == 200 and p.get("usageStatsOk") is True
        and (p.get("usageBadProtoInspect") or {}).get("status") == 422
        and (p.get("usageBadProtoInspect") or {}).get("detailMentionsReserved") is True
        and (p.get("usageBadCtorInspect") or {}).get("status") == 422
        and (p.get("usageBadCtorInspect") or {}).get("detailMentionsReserved") is True
        and (p.get("usageBadProtoSelect") or {}).get("status") == 400
        and (p.get("usageBadProtoSelect") or {}).get("error") == "invalid provider/adapterName"
        and (p.get("usageBadCtorSelect") or {}).get("status") == 400
        and (p.get("usageBadCtorSelect") or {}).get("error") == "invalid provider/adapterName"
        and p.get("fakeKeyHitsApis") == 0
        and p.get("fakeKeyHitsLogs") == 0
        and p.get("cleanExit") is True
        and p.get("phasePassed") is True
    )

anchor_check = verify_anchors(anchors_file, first_dir)
summary = {
    "batch": "r8l-20261220-0229",
    "mode": "l3c-resume",
    "first_round_anchors_verified": anchor_check,
    "first_round_accepted": {},
    "first_round_retained_failure": {},
    "resume_runs": {},
    "verify_interpretation": {
        "rc3_probe_clean": "skip (no stored credentials; exit 0; temp cleaned)",
        "rc4_version_check": "expected version-gate refusal (exit 2 citing 0.3.0-rc.4 vs 0.3.0-rc.3; functional rc.4 compatibility NOT passed)",
    },
    "untested_no_browser": [
        "notifier_online_approval_click",
        "notifier_question_answer_click",
        "mcp_ui_workspace_switch_drag_click",
        "desktop_toast_and_sound",
        "live_notification_delivery",
        "live_provider_credentials",
        "windows_pwsh_acl",
    ],
    "all_passed": False,
}

all_ok = anchor_check["ok"]

for fn in ["010-env-audit.json", "020-rc3-single.json", "040-rc4-single.json", "060-verify-dual-rc.json"]:
    p = first_dir / fn
    if not p.is_file():
        summary["first_round_accepted"][fn] = {"missing": True, "passed": False}
        all_ok = False
        continue
    d = json.loads(p.read_text(encoding="utf-8"))
    summary["first_round_accepted"][fn] = {"source": f"/input/first-round-reports/{fn}", "data": d}
    if not d.get("passed"):
        all_ok = False

stderr_p = first_dir / "030-rc3-all-h1.stderr.log"
summary["first_round_retained_failure"] = {
    "job": "030-rc3-all-lifecycle-and-contracts",
    "source": "/input/first-round-reports/030-rc3-all-h1.stderr.log",
    "exit": 1,
    "stderr": stderr_p.read_text(encoding="utf-8").strip() if stderr_p.is_file() else None,
    "classification": "harness_cli_arg_order_bug",
}

for fn in ["030-rc3-all-resume.json", "050-rc4-all-resume.json"]:
    p = resume_dir / fn
    if not p.is_file():
        summary["resume_runs"][fn] = {"missing": True, "independent_ok": False}
        all_ok = False
        continue
    d = json.loads(p.read_text(encoding="utf-8"))
    h1_ok = check_phase(d.get("h1") or {})
    h2_ok = check_phase(d.get("h2") or {})
    state_ok = bool(d.get("legacyProtoPreserved") is True and d.get("syntheticKeepPreserved") is True and d.get("fakeKeyHitsState") == 0)
    ind_ok = bool(d.get("passed") is True and h1_ok and h2_ok and state_ok)
    summary["resume_runs"][fn] = {
        "source": f"/reports/{fn}",
        "independent_ok": ind_ok,
        "h1_ok": h1_ok,
        "h2_ok": h2_ok,
        "state_ok": state_ok,
        "data": d,
    }
    if not ind_ok:
        all_ok = False

summary["all_passed"] = all_ok
out = resume_dir / "l3-resume-summary.json"
out.write_text(json.dumps(summary, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
print(json.dumps({"all_passed": all_ok, "anchors_ok": anchor_check["ok"], "resume_count": len(summary["resume_runs"])}))
if not all_ok:
    raise SystemExit(1)
PY