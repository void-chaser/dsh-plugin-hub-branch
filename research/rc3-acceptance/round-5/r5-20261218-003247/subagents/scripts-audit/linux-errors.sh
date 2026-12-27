set +e
ROOT=/tmp/sa-scripts-audit
grep -n -A12 '^✖ #579' $ROOT/logs/linux2-orphan-baseline.log | head -n 35
echo ==FAIL2==; grep -n -A8 '^✖ #572: orphan-baseline CLI' $ROOT/logs/linux2-orphan-baseline.log | head -n 40
echo ==CI==; grep -E '^✖|jq: command not found|EPERM' $ROOT/logs/linux-ci-artifact-order.log | head -n 12