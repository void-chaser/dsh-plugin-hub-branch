#!/usr/bin/env bash
# 021-r5-candidate: focused R5 Linux gate-gap tests on restored candidate tree.
set -Eeuo pipefail
umask 022

readonly JOB="${JOB_ID:-021-r5-candidate}"
readonly TREE="/work/trees/candidate"
readonly TREE_LABEL="candidate"
readonly EXPECTED_COMMIT="952447f9eda5ad6f388d12484fc1238dfe413d06"
readonly EXPECTED_SHA="e8e33e8e9b4400c14dade7aaffd31c0c83edaef5dd1bc50f46c3f0966a34850f"
readonly EXPECTED_STATUS_LINES=34
readonly JOBS="/reports/jobs"
readonly STEP_TSV="/reports/job-steps.tsv"
readonly TESTS=(
  observe-workflow-exec.test.ts
  red-line-approval.test.ts
  orphan-baseline.test.ts
  ci-artifact-order.test.ts
)

note() { printf '[%s] %s\n' "$JOB" "$*"; }
fail() { printf '[%s] FAIL %s\n' "$JOB" "$*" >&2; exit 1; }
on_err() {
  local rc=$?
  trap - ERR
  printf '[%s] FAIL line=%s rc=%s cmd=%s\n' "$JOB" "$LINENO" "$rc" "$BASH_COMMAND" >&2
  exit "$rc"
}
trap on_err ERR

note "BEGIN at $(date -u +%Y-%m-%dT%H:%M:%SZ) tree=$TREE tree_label=$TREE_LABEL"
[ -d "$TREE/.git" ] || fail "tree is not a git checkout: $TREE"
cd "$TREE"
[ "$(git rev-parse HEAD)" = "$EXPECTED_COMMIT" ] || fail "HEAD differs from expected baseline"
[ "$(git rev-parse --is-shallow-repository)" = "false" ] || fail "tree is shallow"
note "head=$(git rev-parse HEAD) branch=$(git branch --show-current) origin_main=$(git rev-parse origin/main)"

git status --porcelain=v1 --untracked-files=all > "$JOBS/$JOB__status-before.txt"
pre_status_lines="$(wc -l < "$JOBS/$JOB__status-before.txt")"
pre_status_lines=$((pre_status_lines))
git diff --binary > "$JOBS/$JOB__pre.diff"
pre_sha="$(sha256sum "$JOBS/$JOB__pre.diff" | awk '{print $1}')"
note "pre_status_lines=$pre_status_lines pre_diff_sha256=$pre_sha expected_status_lines=$EXPECTED_STATUS_LINES expected_diff_sha256=$EXPECTED_SHA"
if [ "$pre_status_lines" -ne "$EXPECTED_STATUS_LINES" ] || [ "$pre_sha" != "$EXPECTED_SHA" ]; then fail "restored tree does not match expected state"; fi
if grep -q '^??' "$JOBS/$JOB__status-before.txt"; then fail "untracked file present before R5"; fi

if [ ! -s "$STEP_TSV" ]; then
  printf 'job\tstep\texit\tstart_epoch\telapsed_s\tlog\ttests\tpass\tfail\tskipped\n' > "$STEP_TSV"
fi
overall=0
if [ ! -s "/reports/jobs/$JOB__r5-summary.txt" ]; then
  printf 'job\ttree\ttest\texit\telapsed_s\ttests\tpass\tfail\tskipped\tlog\n' > "/reports/jobs/$JOB__r5-summary.txt"
fi

for file in "${TESTS[@]}"; do
  slug="${file%.test.ts}"
  if [ ! -f "scripts/test/$file" ]; then fail "target missing: scripts/test/$file"; fi
  log="$JOBS/$JOB__$slug.log"
  started_at="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  start_epoch="$(date +%s)"
  note "BEGIN test=$slug at $started_at log=$log"
  set +e
  node --test --test-reporter=tap "scripts/test/$file" > "$log" 2>&1
  rc=$?
  set -e
  elapsed=$(( $(date +%s) - start_epoch ))
  stats="$(awk '$1=="#" && $2=="tests" {t=$3} $1=="#" && $2=="pass" {p=$3} $1=="#" && $2=="fail" {f=$3} $1=="#" && $2=="skipped" {s=$3} END {if (t=="") print "-1 -1 -1 -1"; else print t+0, p+0, f+0, s+0}' "$log")"
  read -r tests pass fail skipped <<< "$stats"
  cat "$log"
  note "END test=$slug exit=$rc elapsed_s=$elapsed tests=$tests pass=$pass fail=$fail skipped=$skipped at=$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  printf '%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\n' "$JOB" "$slug" "$rc" "$start_epoch" "$elapsed" "jobs/$JOB__$slug.log" "$tests" "$pass" "$fail" "$skipped" >> "$STEP_TSV"
  printf '%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\n' "$JOB" "$TREE_LABEL" "$slug" "$rc" "$elapsed" "$tests" "$pass" "$fail" "$skipped" "jobs/$JOB__$slug.log" >> "/reports/jobs/$JOB__r5-summary.txt"
  if [ "$rc" -ne 0 ]; then overall=1; fi
done

git status --porcelain=v1 --untracked-files=all > "$JOBS/$JOB__status-after.txt"
post_status_lines="$(wc -l < "$JOBS/$JOB__status-after.txt")"
post_status_lines=$((post_status_lines))
git diff --binary > "$JOBS/$JOB__post.diff"
post_sha="$(sha256sum "$JOBS/$JOB__post.diff" | awk '{print $1}')"
note "post_status_lines=$post_status_lines post_diff_sha256=$post_sha"
if [ "$pre_status_lines" -ne "$post_status_lines" ] || [ "$pre_sha" != "$post_sha" ] || ! cmp -s "$JOBS/$JOB__status-before.txt" "$JOBS/$JOB__status-after.txt"; then
  note "TREE_MUTATED_BY_R5=true"
  overall=1
else
  note "TREE_MUTATED_BY_R5=false"
fi
printf 'job=%s\ntree=%s\nexit=%s\npre_status_lines=%s\npost_status_lines=%s\npre_diff_sha256=%s\npost_diff_sha256=%s\nfinished_at=%s\n' "$JOB" "$TREE_LABEL" "$overall" "$pre_status_lines" "$post_status_lines" "$pre_sha" "$post_sha" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > "$JOBS/$JOB__r5-summary.txt.meta"
note "R5_JOB_DONE job=$JOB tree=$TREE_LABEL exit=$overall"
exit "$overall"
