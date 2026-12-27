import sys, tarfile, gzip, io, copy, hashlib, json, os

src, manifest_path, out = sys.argv[1:4]
with tarfile.open(src, 'r:gz') as archive:
    members = archive.getmembers()
    payloads = {}
    for member in members:
        if member.isfile():
            stream = archive.extractfile(member)
            payloads[member.name] = stream.read()

manifest_name = next((name for name in payloads if name.endswith('/package.json')), None)
if manifest_name is None:
    raise SystemExit('package.json missing from input tarball')
with open(manifest_path, 'rb') as f:
    replacement = f.read()
new_manifest = json.loads(replacement)
old_manifest = json.loads(payloads[manifest_name])
expected = copy.deepcopy(old_manifest)
expected.setdefault('engines', {})['dsh'] = '0.3.0-rc.3 || 0.3.0-rc.4'
if new_manifest != expected:
    raise SystemExit('B manifest has semantic changes beyond the exact engines.dsh addition')
payloads[manifest_name] = replacement

with open(out, 'wb') as raw:
    with gzip.GzipFile(filename='', mode='wb', fileobj=raw, mtime=0) as gz:
        with tarfile.open(fileobj=gz, mode='w', format=tarfile.PAX_FORMAT) as target:
            for member in members:
                new_member = copy.copy(member)
                if member.isfile():
                    data = payloads[member.name]
                    new_member.size = len(data)
                    target.addfile(new_member, io.BytesIO(data))
                else:
                    target.addfile(new_member)
print(json.dumps({
    'input': src,
    'output': out,
    'manifestPath': manifest_name,
    'files': len(members),
    'inputSha256': hashlib.sha256(open(src, 'rb').read()).hexdigest(),
    'outputSha256': hashlib.sha256(open(out, 'rb').read()).hexdigest(),
    'outputSize': os.path.getsize(out),
    'manifestSha256': hashlib.sha256(replacement).hexdigest(),
}, indent=2))
