"""Cross-boundary check: archived WSB1 raw observations -> real Notifier parser -> real startup gate."""
import copy, hashlib, json, shutil, subprocess, sys
from pathlib import Path

sys.dont_write_bytecode = True
B = Path(__file__).resolve().parents[1]
NODE = 'D:/Apps/NodeJS/node.exe'
NODE_SCRIPT = B / 'offline/sandbox_to_notifier.cjs'
KIT = B / 'notifier/kit'
sha = lambda data: hashlib.sha256(data).hexdigest()

def run(archive, out):
    cmd = [NODE, '--permission', '--allow-fs-read=' + str(KIT), '--allow-fs-read=' + str(archive), '--allow-fs-read=' + str(B / 'offline'), str(NODE_SCRIPT), str(archive)]
    p = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=True)
    out.write_bytes(p.stdout)
    return json.loads(p.stdout)

def main(archive, evidence):
    archive, evidence = Path(archive).resolve(), Path(evidence).resolve()
    evidence.mkdir(parents=True, exist_ok=False)
    positive = run(archive, evidence / 'positive.json')
    assert positive['mode'] == 'sandbox-observation-through-real-parser-and-gate'
    obs = positive['observations']
    assert [x['name'] for x in obs] == ['network-initial', 'network-final']
    for item in obs:
        raw = (archive / (item['name'] + '.json')).read_bytes()
        assert item['fileSha256'] == sha(raw)
        assert item['parsed']['readable'] and item['parsed']['dnsIsolation']['ok']
        assert item['parsed']['dnsIsolation']['mode'] == 'site-local-trio-no-route'
        assert item['parsed']['hostOrLanReachable'] is False
        assert item['gate']['ok'] is True and item['gate']['errors'] == []
    print('POSITIVE actual archived network-initial/final -> parse -> gate: 2/2', flush=True)

    original = json.loads((archive / 'network-initial.json').read_text('utf8'))
    controls = []
    # Keep every success-looking summary field. Only the underlying read-success truth changes.
    lie = copy.deepcopy(original)
    lie['dns']['systemReadOk'] = False
    controls.append(('read-success-false-with-old-ok-true', lie, lambda x: x['parsed']['readable'] and x['parsed']['dnsIsolation']['ok'] is False and x['parsed']['hostOrLanReachable'] is True and x['gate']['ok'] is False))
    # Keep the claimed classification. Introduce one external address in the raw observed records.
    lie = copy.deepcopy(original)
    lie['dns']['dotnetRecords'][0]['addresses'].append('192.0.2.53')
    controls.append(('external-raw-dns-with-trio-classification', lie, lambda x: x['parsed']['readable'] and x['parsed']['dnsIsolation']['ok'] is False and '192.0.2.53' in x['parsed']['reportedDnsServers'] and x['gate']['ok'] is False))
    for name, snap, predicate in controls:
        d = evidence / 'controls' / name
        d.mkdir(parents=True)
        d.joinpath('network-initial.json').write_text(json.dumps(snap, indent=2) + '\n', encoding='utf8')
        shutil.copyfile(archive / 'network-final.json', d / 'network-final.json')
        result = run(d, evidence / (name + '.json'))
        first = result['observations'][0]
        assert predicate(first), (name, first)
        assert any('dns' in e for e in first['gate']['errors']), first['gate']['errors']
        print('NEGATIVE', name, 'parsedOk=', first['parsed']['dnsIsolation']['ok'], 'gateOk=', first['gate']['ok'], 'errors=', len(first['gate']['errors']), flush=True)
    print('ARCHIVED-RAW-UNCHANGED', obs[0]['fileSha256'] == sha((archive / 'network-initial.json').read_bytes()) and obs[1]['fileSha256'] == sha((archive / 'network-final.json').read_bytes()), flush=True)
    print('SCOPE outer attestation is a timestamp-rebound selftest fixture; only DNS observations and gate decision are cross-boundary evidence. Runtime DSH startup and 16 business tests are not claimed by this tool.')

if __name__ == '__main__':
    assert len(sys.argv) == 3
    main(sys.argv[1], sys.argv[2])
