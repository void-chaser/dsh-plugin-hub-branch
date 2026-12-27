#!/usr/bin/env bash
# 010-smoke: environment, isolation, inputs and restored trees before any gate run.
set -Eeuo pipefail
umask 022

readonly JOB="${JOB_ID:-010-smoke}"
readonly RESULTS="/reports/smoke-result.txt"
readonly BASE_COMMIT="952447f9eda5ad6f388d12484fc1238dfe413d06"
readonly CANDIDATE_SHA256="e8e33e8e9b4400c14dade7aaffd31c0c83edaef5dd1bc50f46c3f0966a34850f"
readonly BASE_TREE="/work/trees/baseline"
readonly CAND_TREE="/work/trees/candidate"
: > "$RESULTS"
note() { printf '[smoke] %s\n' "$*" | tee -a "$RESULTS"; }
fail() { echo "[smoke] FAIL $*" | tee -a "$RESULTS" >&2; echo "SMOKE_RESULT=FAIL reason=$*" >> "$RESULTS"; exit 1; }
on_err() {
  local rc=$?
  trap - ERR
  echo "[smoke] FAIL line=$LINENO rc=$rc cmd=$BASH_COMMAND"
  echo "SMOKE_RESULT=FAIL exit=$rc line=$LINENO" >> "$RESULTS" 2>/dev/null || true
  exit "$rc"
}
trap on_err ERR

note "BEGIN job=$JOB started_at=$(date -u +%Y-%m-%dT%H:%M:%SZ)"
note "id=$(id)"
if [ "$(id -u)" != "1000" ] || [ "$(id -g)" != "1001" ]; then fail "unexpected uid/gid"; fi
note "HOME=$HOME DSH_HOME=$DSH_HOME TMPDIR=$TMPDIR CI=$CI"
if [ "$HOME" != "/work/home" ] || [ "$DSH_HOME" != "/work/dsh-home" ] || [ "$TMPDIR" != "/tmp" ] || [ "$CI" != "true" ]; then
  fail "unexpected environment values"
fi
if [ ! -d "$HOME" ] || [ ! -d "$DSH_HOME" ]; then fail "HOME or DSH_HOME directory missing"; fi

. /etc/os-release
if [ "$ID" != "ubuntu" ] || [ "$VERSION_ID" != "24.04" ]; then fail "unexpected OS: $PRETTY_NAME"; fi
if [ "$(dpkg --print-architecture)" != "amd64" ] || [ "$(uname -m)" != "x86_64" ]; then fail "unexpected architecture"; fi
note "os=$PRETTY_NAME id=$ID version_id=$VERSION_ID codename=$VERSION_CODENAME arch=$(uname -m) kernel=$(uname -srm)"

node_v="$(node --version)"
pnpm_v="$(pnpm --version)"
git_v="$(git --version)"
bash_v="$(bash --version | sed -n '1p')"
jq_v="$(jq --version)"
python_v="$(python3 --version)"
gcc_v="$(g++ --version | sed -n '1p')"
make_v="$(make --version | sed -n '1p')"
note "tool node=$node_v pnpm=$pnpm_v git=$git_v bash=$bash_v jq=$jq_v python3=$python_v g++=$gcc_v make=$make_v"
if [ "$node_v" != "v24.24.0" ]; then fail "node version $node_v"; fi
if [ "$pnpm_v" != "11.21.0" ]; then fail "pnpm version $pnpm_v"; fi
for c in git bash jq python3 g++ make patch curl xz tar; do
  if ! command -v "$c" >/dev/null 2>&1; then fail "missing command $c"; fi
done

mount_opts() { awk -v p="$1" '$5==p {print $6; exit}' /proc/self/mountinfo; }
root_opts="$(mount_opts /)"
input_opts="$(mount_opts /input)"
work_opts="$(mount_opts /work)"
reports_opts="$(mount_opts /reports)"
tmp_opts="$(mount_opts /tmp)"
note "mount_options root=$root_opts"
note "mount_options input=$input_opts"
note "mount_options work=$work_opts"
note "mount_options reports=$reports_opts"
note "mount_options tmp=$tmp_opts"
if [[ ",$root_opts," != *",ro,"* ]]; then fail "rootfs is not read-only: $root_opts"; fi
if [[ ",$input_opts," != *",ro,"* ]]; then fail "/input is not read-only: $input_opts"; fi
if [[ ",$work_opts," != *",rw,"* ]] || [[ ",$work_opts," == *",ro,"* ]]; then fail "/work is not writable: $work_opts"; fi
if [[ ",$reports_opts," != *",rw,"* ]] || [[ ",$reports_opts," == *",ro,"* ]]; then fail "/reports is not writable: $reports_opts"; fi
cat /proc/self/mountinfo > /reports/smoke-mountinfo.txt
note "mountpoints=$(awk '{print $5}' /proc/self/mountinfo | tr '\n' ' ')"
if grep -qE '(^|[ /])/var/run/docker\.sock([ /]|$)' /proc/self/mountinfo; then fail "docker socket is mounted"; fi

if ( : > /input/smoke-write-probe ) 2>/dev/null; then fail "/input allowed a write"; fi
if [ -e /input/smoke-write-probe ]; then fail "input probe exists"; fi
if ( : > /etc/smoke-write-probe ) 2>/dev/null; then fail "rootfs /etc allowed a write"; fi
if [ -e /etc/smoke-write-probe ]; then fail "etc probe exists"; fi
probe_work="/work/.smoke-write-$$"
probe_reports="/reports/.smoke-write-$$"
probe_home="$HOME/.smoke-write-$$"
printf 'smoke\n' > "$probe_work"
printf 'smoke\n' > "$probe_reports"
printf 'smoke\n' > "$probe_home"
if [ "$(cat "$probe_work")" != "smoke" ] || [ "$(cat "$probe_reports")" != "smoke" ] || [ "$(cat "$probe_home")" != "smoke" ]; then fail "readback mismatch"; fi
rm -f "$probe_work" "$probe_reports" "$probe_home"
note "write_checks input=denied etc=denied work=allowed reports=allowed HOME=allowed"

if [ -e /var/run/docker.sock ] || [ -e /run/docker.sock ]; then fail "docker socket path exists"; fi
if [ -e /vol1 ] || [ -e /vol2 ]; then fail "host storage path visible"; fi
note "host_path_checks docker_sock=absent vol1=absent vol2=absent"

ifaces="$(awk 'NR>2 {gsub(/^ +| +$/,"",$1); sub(/:$/,"",$1); print $1}' /proc/net/dev)"
routes="$(ip route show | wc -l)"
note "net_ifaces=$(printf '%s' "$ifaces" | tr '\n' ',') route_lines=$routes"
note "$(ip -brief addr show)"
if [ "$ifaces" != "lo" ]; then fail "non-loopback network interface present: $ifaces"; fi
if [ "$routes" -ne 0 ]; then fail "non-empty route table"; fi
node - <<'NODE'
const timer = setTimeout(() => { console.error('offline probe timed out'); process.exit(8); }, 5000);
fetch('https://registry.npmjs.org/', { signal: AbortSignal.timeout(3000) })
  .then((res) => { console.error(`UNEXPECTED network reachable status=${res.status}`); clearTimeout(timer); process.exit(9); })
  .catch((err) => {
    console.log(`offline_probe=blocked error=${err.name} cause=${err.cause && err.cause.code ? err.cause.code : ''}`);
    clearTimeout(timer);
  });
NODE

cap_eff="$(awk '/^CapEff:/ {print $2}' /proc/self/status)"
cap_prm="$(awk '/^CapPrm:/ {print $2}' /proc/self/status)"
no_new_privs="$(awk '/^NoNewPrivs:/ {print $2}' /proc/self/status)"
seccomp="$(awk '/^Seccomp:/ {print $2}' /proc/self/status)"
uid_status="$(awk '/^Uid:/ {print $0}' /proc/self/status)"
gid_status="$(awk '/^Gid:/ {print $0}' /proc/self/status)"
note "status $uid_status | $gid_status | CapEff=$cap_eff CapPrm=$cap_prm NoNewPrivs=$no_new_privs Seccomp=$seccomp"
if [ "$cap_eff" != "0000000000000000" ] || [ "$cap_prm" != "0000000000000000" ]; then fail "capabilities remain: $cap_eff/$cap_prm"; fi
if [ "$no_new_privs" != "1" ]; then fail "NoNewPrivs=$no_new_privs"; fi
if [ "$seccomp" != "2" ]; then fail "Seccomp=$seccomp (expected 2)"; fi

pids_max="$(cat /sys/fs/cgroup/pids.max)"
mem_max="$(cat /sys/fs/cgroup/memory.max)"
cpu_max="$(cat /sys/fs/cgroup/cpu.max)"
swap_max='(missing)'
if [ -r /sys/fs/cgroup/memory.swap.max ]; then swap_max="$(cat /sys/fs/cgroup/memory.swap.max)"; fi
note "cgroup pids.max=$pids_max memory.max=$mem_max memory.swap.max=$swap_max cpu.max=$cpu_max"
if [ "$pids_max" != "512" ]; then fail "pids.max=$pids_max"; fi
if [ "$mem_max" != "3221225472" ]; then fail "memory.max=$mem_max"; fi
read -r cpu_quota cpu_period <<< "$cpu_max"
if [ "$cpu_quota" = "max" ] || [ "${cpu_period:-0}" -le 0 ] || [ $((cpu_quota / cpu_period)) -ne 2 ]; then fail "cpu.max=$cpu_max"; fi

if [ ! -s /work/prepare.ok ]; then fail "prepare.ok missing"; fi
if [ ! -s /work/runner.ready ]; then fail "runner.ready missing"; fi
if [ "$(cat /work/runner.current 2>/dev/null || true)" != "$JOB" ]; then fail "runner.current is not $JOB"; fi
note "sentinels prepare.ok=present runner.ready=present runner.current=$JOB"
note "prepare_results: $(tr '\n' '|' < /reports/prepare-results.tsv)"
if ! awk -F '\t' 'NR>1 && $2!=0 {bad=1} END {exit(bad ? 1 : 0)}' /reports/prepare-results.tsv; then fail "prepare-results.tsv has a failed step"; fi
if [ ! -f /reports/host-state-before.txt ]; then fail "host-state-before.txt missing"; fi

input_files="$(find /input -mindepth 1 -maxdepth 1 -printf '%y %f %s\n' | LC_ALL=C sort)"
note "input_entries=$(printf '%s' "$input_files" | tr '\n' '|')"
(cd /input && sha256sum -c SHA256SUMS)
note "input_checksum=verified"
if [ -s /input/candidate.patch ]; then :; fi

if [ "$(git -C "$BASE_TREE" rev-parse HEAD)" != "$BASE_COMMIT" ]; then fail "baseline HEAD mismatch"; fi
if [ "$(git -C "$BASE_TREE" rev-parse origin/main)" != "$BASE_COMMIT" ]; then fail "baseline origin/main mismatch"; fi
if [ "$(git -C "$BASE_TREE" rev-parse --is-shallow-repository)" != "false" ]; then fail "baseline is shallow"; fi
if [ "$(git -C "$BASE_TREE" branch --show-current)" != "main" ]; then fail "baseline branch mismatch"; fi
base_tags="$(git -C "$BASE_TREE" tag | wc -l)"
base_commits="$(git -C "$BASE_TREE" rev-list --count HEAD)"
base_status_lines="$(git -C "$BASE_TREE" status --porcelain=v1 --untracked-files=all | wc -l)"
note "baseline head=$(git -C "$BASE_TREE" rev-parse HEAD) origin_main=$(git -C "$BASE_TREE" rev-parse origin/main) branch=$(git -C "$BASE_TREE" branch --show-current) tags=$base_tags commits=$base_commits status_lines=$base_status_lines"
if [ "$base_tags" -lt 1 ] || [ "$base_commits" -le 1 ]; then fail "baseline history/tags missing"; fi
if [ "$base_status_lines" -ne 0 ]; then fail "baseline is not clean"; fi
if [ "$(git -C "$BASE_TREE" remote get-url origin)" != "https://github.com/void-chaser/dsh-plugin-hub.git" ]; then fail "baseline origin URL unexpected"; fi

if [ "$(git -C "$CAND_TREE" rev-parse HEAD)" != "$BASE_COMMIT" ]; then fail "candidate HEAD mismatch"; fi
if [ "$(git -C "$CAND_TREE" rev-parse origin/main)" != "$BASE_COMMIT" ]; then fail "candidate origin/main mismatch"; fi
if [ "$(git -C "$CAND_TREE" branch --show-current)" != "task/rc3-stabilize" ]; then fail "candidate branch mismatch"; fi
if [ "$(git -C "$CAND_TREE" rev-parse --is-shallow-repository)" != "false" ]; then fail "candidate is shallow"; fi
cand_status_lines="$(git -C "$CAND_TREE" status --porcelain=v1 --untracked-files=all | wc -l)"
cand_untracked="$(git -C "$CAND_TREE" status --porcelain=v1 --untracked-files=all | grep -c '^??' || true)"
note "candidate head=$(git -C "$CAND_TREE" rev-parse HEAD) origin_main=$(git -C "$CAND_TREE" rev-parse origin/main) branch=$(git -C "$CAND_TREE" branch --show-current) status_lines=$cand_status_lines untracked=$cand_untracked"
if [ "$cand_status_lines" -ne 34 ] || [ "$cand_untracked" -ne 0 ]; then fail "candidate working diff is not the expected 34 tracked files"; fi
git -C "$CAND_TREE" diff --cached --quiet
cand_sha="$(git -C "$CAND_TREE" diff --binary | sha256sum | awk '{print $1}')"
note "candidate_live_diff_sha256=$cand_sha expected=$CANDIDATE_SHA256"
if [ "$cand_sha" != "$CANDIDATE_SHA256" ]; then fail "candidate live diff hash mismatch"; fi
git -C "$CAND_TREE" apply --reverse --check /input/candidate.patch
cmp -s /input/candidate.patch /reports/candidate-rediff.patch
note "candidate_patch=reverse-applies and matches stored rediff"
if [ ! -d "$BASE_TREE/node_modules" ] || [ ! -d "$CAND_TREE/node_modules" ]; then fail "node_modules missing"; fi
note "node_modules=present baseline_store=$(du -sh "$BASE_TREE/node_modules" | awk '{print $1}') candidate_store=$(du -sh "$CAND_TREE/node_modules" | awk '{print $1}')"

note "SMOKE_RESULT PASS finished_at=$(date -u +%Y-%m-%dT%H:%M:%SZ)"
echo "SMOKE_RESULT=PASS" | tee -a "$RESULTS"
