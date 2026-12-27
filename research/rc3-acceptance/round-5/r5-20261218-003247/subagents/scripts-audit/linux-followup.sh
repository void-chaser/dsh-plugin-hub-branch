set +e
ROOT=/tmp/sa-scripts-audit
export PATH=$ROOT/node/bin:$PATH
cd $ROOT/cand
echo NODE=$(node -v) PATH=$PATH
echo JQ=$(command -v jq || echo missing)
node --test scripts/test/observe-workflow-exec.test.ts > $ROOT/logs/linux2-observe-workflow-exec.log 2>&1; echo observe_path_exit=$?
node --test scripts/test/orphan-baseline.test.ts > $ROOT/logs/linux2-orphan-baseline.log 2>&1; echo orphan_path_exit=$?
for f in linux-ci-artifact-order linux-orphan-baseline linux-observe-workflow-exec; do echo ==$f==; grep -E '^ℹ (tests|pass|fail|skipped)' $ROOT/logs/$f.log; done