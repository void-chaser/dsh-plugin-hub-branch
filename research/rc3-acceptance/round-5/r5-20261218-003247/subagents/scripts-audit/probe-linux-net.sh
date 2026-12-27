set +e
for u in https://nodejs.org/dist/v24.11.0/SHASUMS256.txt https://npmmirror.com/mirrors/node/v24.11.0/SHASUMS256.txt https://cdn.npmmirror.com/binaries/node/v24.11.0/SHASUMS256.txt; do
  echo URL=$u
  curl -sS -I --max-time 15 "$u" | head -n 1
  echo curl_exit=$?
done