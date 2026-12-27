#!/usr/bin/env bash
# 031-gate-candidate: canonical pnpm gate:full on restored candidate tree, then split labels and record evidence.
set -Eeuo pipefail
umask 022

readonly JOB="${JOB_ID:-031-gate-candidate}"
readonly TREE="/work/trees/candidate"
readonly TREE_LABEL="candidate"
readonly JOBS="/reports/jobs"
readonly LOG="$JOBS/$JOB.log"
readonly STEPS_DIR="$JOBS/${JOB}__steps"
readonly EXPECTED_COMMIT="952447f9eda5ad6f388d12484fc1238dfe413d06"
readonly EXPECTED_SHA="e8e33e8e9b4400c14dade7aaffd31c0c83edaef5dd1bc50f46c3f0966a34850f"
readonly EXPECTED_STATUS_LINES=34

note() { printf '[gate] %s\n' "$*"; }
fail() { printf '[gate] FAIL %s\n' "$*" >&2; exit 90; }
on_err() {
  local rc=$?
  trap - ERR
  printf '[gate] FAIL line=%s rc=%s cmd=%s\n' "$LINENO" "$rc" "$BASH_COMMAND" >&2
  exit "$rc"
}
trap on_err ERR

note "BEGIN job=$JOB tree=$TREE tree_label=$TREE_LABEL at $(date -u +%Y-%m-%dT%H:%M:%SZ)"
[ -d "$TREE/.git" ] || fail "tree is not a git checkout"
[ -d "$JOBS" ] || fail "reports jobs dir missing"
cd "$TREE"
[ "$(git rev-parse HEAD)" = "$EXPECTED_COMMIT" ] || fail "HEAD differs"
note "head=$(git rev-parse HEAD) branch=$(git branch --show-current) origin_main=$(git rev-parse origin/main)"
node --version
pnpm --version
git --version

git status --porcelain=v1 --untracked-files=all > "$JOBS/$JOB__status-before.txt"
pre_status_lines="$(wc -l < "$JOBS/$JOB__status-before.txt")"
pre_status_lines=$((pre_status_lines))
git diff --binary > "$JOBS/$JOB__pre.diff"
pre_sha="$(sha256sum "$JOBS/$JOB__pre.diff" | awk '{print $1}')"
note "pre_status_lines=$pre_status_lines pre_diff_sha256=$pre_sha"
[ "$pre_status_lines" -eq "$EXPECTED_STATUS_LINES" ] || fail "unexpected pre-gate status count"
[ "$pre_sha" = "$EXPECTED_SHA" ] || fail "unexpected pre-gate diff hash"
if grep -q '^??' "$JOBS/$JOB__status-before.txt"; then fail "untracked file present before gate"; fi

set +e
node scripts/gate/local-gate.mjs --tier full --dry-run > "$JOBS/$JOB__plan.txt" 2>&1
plan_rc=$?
set -e
cat "$JOBS/$JOB__plan.txt"
note "plan_exit=$plan_rc"
planned_steps="$(grep -c '^  - ' "$JOBS/$JOB__plan.txt" || true)"
note "planned_steps=$planned_steps"

gate_start_epoch="$(date +%s)"
gate_started_at="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
note "RUN pnpm gate:full start=$gate_started_at cwd=$PWD"
set +e
pnpm gate:full
gate_rc=$?
set -e
gate_elapsed=$(( $(date +%s) - gate_start_epoch ))
gate_finished_at="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
note "END pnpm gate:full exit=$gate_rc elapsed_s=$gate_elapsed at=$gate_finished_at"

git status --porcelain=v1 --untracked-files=all > "$JOBS/$JOB__status-after.txt"
post_status_lines="$(wc -l < "$JOBS/$JOB__status-after.txt")"
post_status_lines=$((post_status_lines))
git diff --binary > "$JOBS/$JOB__post.diff"
post_sha="$(sha256sum "$JOBS/$JOB__post.diff" | awk '{print $1}')"
note "post_status_lines=$post_status_lines post_diff_sha256=$post_sha"
tree_unchanged=true
if [ "$pre_sha" != "$post_sha" ] || [ "$pre_status_lines" -ne "$post_status_lines" ]; then tree_unchanged=false; fi
if ! cmp -s "$JOBS/$JOB__status-before.txt" "$JOBS/$JOB__status-after.txt"; then tree_unchanged=false; fi
note "tree_unchanged_after_gate=$tree_unchanged"

parse_rc=0
set +e
python3 - "$LOG" "$JOB" "$gate_rc" "$planned_steps" "$pre_sha" "$post_sha" "$pre_status_lines" "$post_status_lines" "$tree_unchanged" "$gate_elapsed" <<'PY'
import json, re, sys
from collections import Counter
from pathlib import Path

log_path = Path(sys.argv[1])
job = sys.argv[2]
reported_rc = int(sys.argv[3])
planned = int(sys.argv[4])
pre_sha, post_sha = sys.argv[5], sys.argv[6]
pre_n, post_n = int(sys.argv[7]), int(sys.argv[8])
tree_unchanged = sys.argv[9] == "true"
elapsed = int(sys.argv[10])

text = log_path.read_text(encoding="utf-8", errors="replace")
lines = text.splitlines(keepends=True)
prefix = "[local-gate] ▶ "
markers = []
for i, line in enumerate(lines):
    if line.startswith(prefix):
        markers.append((i, line[len(prefix):].strip()))
summary_idx = next((i for i, line in enumerate(lines)
                    if line.startswith("[local-gate] 执行摘要：")), None)

out = Path("/reports/jobs") / f"{job}__steps"
out.mkdir(parents=True, exist_ok=True)
def chunk(start, end):
    return "".join(lines[start:end]) if end is not None and end > start else ""

first_marker = markers[0][0] if markers else (summary_idx if summary_idx is not None else len(lines))
(out / "00-preamble.log").write_text(chunk(0, first_marker), encoding="utf-8")

summary_results = []
if summary_idx is not None:
    for line in lines[summary_idx:]:
        m = re.match(r"^\s+exit=(\d+|skip)\s+(.*\S)\s*$", line.rstrip("\n"))
        if m:
            summary_results.append((m.group(1), m.group(2).strip()))
    (out / "99-summary.log").write_text("".join(lines[summary_idx:]), encoding="utf-8")
else:
    (out / "99-summary.log").write_text("", encoding="utf-8")

rows = []
mismatches = []
for idx, (line_no, label) in enumerate(markers):
    end = markers[idx + 1][0] if idx + 1 < len(markers) else (summary_idx if summary_idx is not None and summary_idx > line_no else len(lines))
    filename = f"step-{idx:02d}.log"
    (out / filename).write_text("".join(lines[line_no:end]), encoding="utf-8")
    code, summary_label = ("unknown", None)
    if idx < len(summary_results):
        code, summary_label = summary_results[idx]
        if summary_label != label:
            mismatches.append({"index": idx, "marker_label": label, "summary_label": summary_label})
    rows.append({"index": idx, "label": label, "exit": code, "log": f"jobs/{job}__steps/{filename}", "line": line_no + 1})

with (out / "steps.tsv").open("w", encoding="utf-8", newline="") as f:
    f.write("index\tlabel\texit\tlog\tline\n")
    for row in rows:
        f.write(f"{row['index']}\t{row['label']}\t{row['exit']}\t{row['log']}\t{row['line']}\n")

result_line = next((line.strip() for line in lines if line.startswith("[local-gate] 结果：")), None)
counts = Counter(row["exit"] for row in rows)
manifest = {
    "job": job,
    "reported_runner_exit": reported_rc,
    "planned_steps": planned,
    "marker_count": len(markers),
    "result_line": result_line,
    "summary_present": summary_idx is not None,
    "summary_result_lines": len(summary_results),
    "step_exit_counts": dict(counts),
    "label_alignment_mismatches": mismatches,
    "tree_unchanged": tree_unchanged,
    "pre_diff_sha256": pre_sha,
    "post_diff_sha256": post_sha,
    "pre_status_lines": pre_n,
    "post_status_lines": post_n,
    "gate_elapsed_s": elapsed,
    "steps": rows,
    "preamble_log": f"jobs/{job}__steps/00-preamble.log",
    "summary_log": f"jobs/{job}__steps/99-summary.log",
}
(out / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
print(f"[gate-parse] markers={len(markers)} summary_results={len(summary_results)} planned={planned} counts={dict(counts)}")
print(f"[gate-parse] result_line={result_line!r} mismatches={len(mismatches)}")
PY
parse_rc=$?
set -e
note "gate_parse_exit=$parse_rc"

gate_result="unknown"
if [ "$gate_rc" -eq 0 ]; then gate_result="PASS"; elif [ "$gate_rc" -eq 1 ]; then gate_result="FAIL"; elif [ "$gate_rc" -eq 2 ]; then gate_result="GATE-FAULT"; elif [ "$gate_rc" -eq 124 ]; then gate_result="TIMEOUT"; fi

{
  printf 'job=%s\n' "$JOB"
  printf 'tree=%s\n' "$TREE_LABEL"
  printf 'command=pnpm gate:full\n'
  printf 'gate_exit=%s\n' "$gate_rc"
  printf 'gate_result=%s\n' "$gate_result"
  printf 'gate_started_at=%s\n' "$gate_started_at"
  printf 'gate_finished_at=%s\n' "$gate_finished_at"
  printf 'gate_elapsed_s=%s\n' "$gate_elapsed"
  printf 'plan_exit=%s\n' "$plan_rc"
  printf 'planned_steps=%s\n' "$planned_steps"
  printf 'pre_status_lines=%s\n' "$pre_status_lines"
  printf 'post_status_lines=%s\n' "$post_status_lines"
  printf 'pre_diff_sha256=%s\n' "$pre_sha"
  printf 'post_diff_sha256=%s\n' "$post_sha"
  printf 'tree_unchanged_after_gate=%s\n' "$tree_unchanged"
  printf 'parser_exit=%s\n' "$parse_rc"
  printf 'runner_exit=%s\n' "$gate_rc"
} > "$JOBS/$JOB__gate-meta.txt"

if [ ! -s "/reports/gate-results.tsv" ]; then
  printf 'job\ttree\tgate_exit\tgate_result\tgate_elapsed_s\tplanned_steps\tstarted_steps\texited_steps\tskipped_steps\tpre_status_lines\tpost_status_lines\ttree_unchanged\tpre_diff_sha256\tpost_diff_sha256\n' > "/reports/gate-results.tsv"
fi
started_steps="$(awk -F '\t' 'NR>1 {n++} END {print n+0}' "$STEPS_DIR/steps.tsv" 2>/dev/null || echo 0)"
exited_steps="$(awk -F '\t' 'NR>1 && $3 ~ /^[0-9]+$/ {n++} END {print n+0}' "$STEPS_DIR/steps.tsv" 2>/dev/null || echo 0)"
skipped_steps="$(awk -F '\t' 'NR>1 && $3 == "skip" {n++} END {print n+0}' "$STEPS_DIR/steps.tsv" 2>/dev/null || echo 0)"
printf '%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\n' "$JOB" "$TREE_LABEL" "$gate_rc" "$gate_result" "$gate_elapsed" "$planned_steps" "$started_steps" "$exited_steps" "$skipped_steps" "$pre_status_lines" "$post_status_lines" "$tree_unchanged" "$pre_sha" "$post_sha" >> "/reports/gate-results.tsv"

note "GATE_JOB_DONE job=$JOB tree=$TREE_LABEL gate_rc=$gate_rc gate_result=$gate_result parse_rc=$parse_rc"
if [ "$parse_rc" -ne 0 ]; then exit 2; fi
exit "$gate_rc"
