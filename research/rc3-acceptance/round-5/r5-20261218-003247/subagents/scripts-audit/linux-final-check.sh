ROOT=/tmp/sa-scripts-audit
echo ==ORPHAN2==; grep -E '^ℹ (tests|pass|fail|skipped)' $ROOT/logs/linux2-orphan-baseline.log
echo ==ORPHAN2_FAILS==; grep -E '^✖ #' $ROOT/logs/linux2-orphan-baseline.log | head -n 8
echo ==OBS2==; grep -E '^ℹ (tests|pass|fail|skipped)' $ROOT/logs/linux2-observe-workflow-exec.log