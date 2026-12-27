echo DATE=$(date -Is)
ls -l /tmp/sa-scripts-audit/logs 2>/dev/null || true
du -sm /tmp/sa-scripts-audit/cand 2>/dev/null || true
ps -eo pid,etime,args | grep -E 'tar|node' | grep -v grep | head -8