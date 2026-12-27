echo ==OBSERVE==; grep -E '^ℹ (tests|pass|fail|skipped|cancelled)|^✖|not ok' /tmp/sa-scripts-audit/logs/linux-observe-workflow-exec.log | tail -n 25
echo ==OBSERVE_TAIL==; tail -n 35 /tmp/sa-scripts-audit/logs/linux-observe-workflow-exec.log
echo ==REDLINE==; grep -E '^ℹ (tests|pass|fail|skipped)' /tmp/sa-scripts-audit/logs/linux-red-line-approval.log