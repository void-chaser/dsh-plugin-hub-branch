#!/usr/bin/env bash
# Job 070: Aggregate dual-RC Linux L3-C outputs into /reports/l3-summary.json.
# Timeout: 600s | Expected exit: 0 | Stop on failure: yes
set -Eeuo pipefail
umask 022

python3 - <<'PY'
import json
from pathlib import Path

reports = Path("/reports")
files = [
    "010-env-audit.json",
    "020-rc3-single.json",
    "030-rc3-all.json",
    "040-rc4-single.json",
    "050-rc4-all.json",
    "060-verify-dual-rc.json",
]
summary = {"batch": "r8l-20261220-0229", "jobs": {}, "all_passed": True, "untested_no_browser": [
    "notifier_online_approval_click",
    "notifier_question_answer_click",
    "mcp_ui_workspace_switch_drag_click",
    "desktop_toast_and_sound",
    "windows_pwsh_acl",
]}
for fn in files:
    p = reports / fn
    if not p.is_file():
        summary["jobs"][fn] = {"missing": True, "passed": False}
        summary["all_passed"] = False
        continue
    d = json.loads(p.read_text(encoding="utf-8"))
    summary["jobs"][fn] = d
    if not d.get("passed"):
        summary["all_passed"] = False

out = reports / "l3-summary.json"
out.write_text(json.dumps(summary, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
print(json.dumps({"all_passed": summary["all_passed"], "jobs_count": len(files)}))
if not summary["all_passed"]:
    raise SystemExit(1)
PY
