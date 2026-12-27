import sys, tarfile, hashlib, json

left, right, output = sys.argv[1:4]

def inspect(path):
    result = {}
    with tarfile.open(path, 'r:gz') as archive:
        for member in archive.getmembers():
            entry = {
                'type': 'dir' if member.isdir() else 'file' if member.isfile() else 'other',
                'mode': member.mode & 0o7777,
                'mtime': member.mtime,
                'uid': member.uid,
                'gid': member.gid,
                'uname': member.uname,
                'gname': member.gname,
                'size': member.size,
                'sha256': None,
            }
            if member.isfile():
                entry['sha256'] = hashlib.sha256(archive.extractfile(member).read()).hexdigest()
            result[member.name] = entry
    return result

a = inspect(left)
b = inspect(right)
keys_a, keys_b = set(a), set(b)
result = {
    'A': left,
    'B': right,
    'memberCountA': len(a),
    'memberCountB': len(b),
    'onlyA': sorted(keys_a - keys_b),
    'onlyB': sorted(keys_b - keys_a),
    'changed': [{'member': key, 'A': a[key], 'B': b[key]} for key in sorted(keys_a & keys_b) if a[key] != b[key]],
}
with open(output, 'w', encoding='utf-8') as f:
    json.dump(result, f, ensure_ascii=False, indent=2)
    f.write('\n')
print(json.dumps({'memberCountA': result['memberCountA'], 'memberCountB': result['memberCountB'], 'onlyA': result['onlyA'], 'onlyB': result['onlyB'], 'changedCount': len(result['changed']), 'changed': result['changed'][:3]}, ensure_ascii=False))
