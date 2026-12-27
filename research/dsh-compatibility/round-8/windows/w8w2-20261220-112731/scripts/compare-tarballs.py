import sys, tarfile, hashlib, json
from pathlib import PurePosixPath

a_path, b_path, out_path = sys.argv[1:4]

def read_all(path):
    result = {}
    with tarfile.open(path, 'r:gz') as tar:
        for item in tar.getmembers():
            if item.isdir():
                continue
            if not item.isfile():
                raise SystemExit(f'non-regular archive entry: {path}: {item.name} type={item.type!r}')
            raw = tar.extractfile(item).read()
            result[item.name.removeprefix('package/')] = {
                'sha256': hashlib.sha256(raw).hexdigest(),
                'mode': item.mode & 0o7777,
                'size': len(raw),
                'mtime': item.mtime,
            }
    return result

a, b = read_all(a_path), read_all(b_path)
keys_a, keys_b = set(a), set(b)
diff = {
    'A': a_path,
    'B': b_path,
    'filesA': len(a),
    'filesB': len(b),
    'onlyA': sorted(keys_a - keys_b),
    'onlyB': sorted(keys_b - keys_a),
    'metadataChanges': [],
    'changed': [],
}
for key in sorted(keys_a & keys_b):
    if a[key] != b[key]:
        row = {'path': key, 'A': a[key], 'B': b[key]}
        if a[key]['sha256'] == b[key]['sha256'] and a[key]['size'] == b[key]['size']:
            diff['metadataChanges'].append(row)
        else:
            diff['changed'].append(row)
with open(out_path, 'w', encoding='utf-8') as output:
    json.dump(diff, output, ensure_ascii=False, indent=2)
    output.write('\n')
print(json.dumps({k: v for k, v in diff.items() if k not in ('changed', 'metadataChanges')}, ensure_ascii=False))
print('changed=' + json.dumps(diff['changed'], ensure_ascii=False))
print('metadataChanges=' + json.dumps(diff['metadataChanges'], ensure_ascii=False))
