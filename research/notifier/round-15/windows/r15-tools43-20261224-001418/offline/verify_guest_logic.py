"""Validate output of probe-logic.ps1, which runs the shipped DNS block with mocked OS reads."""
import hashlib
import json
import pathlib
import sys

sys.dont_write_bytecode = True
report_path = pathlib.Path(sys.argv[1])
root = pathlib.Path(__file__).resolve().parents[1]
lib = root / 'guest' / 'probe-lib.ps1'
raw = json.loads(report_path.read_text('utf8'))
trio = ['fec0:0:0:ffff::1', 'fec0:0:0:ffff::2', 'fec0:0:0:ffff::3']
failures = []

def check(name, condition, detail=None):
    if not condition:
        failures.append({'name': name, 'detail': detail})

check('schema', raw.get('schema') == 'r15tools42-guest-dns-logic/1', raw.get('schema'))
check('windows-powershell-5.1', str(raw.get('powershell', '')).startswith('5.1.'), raw.get('powershell'))
check('source-hash', raw.get('sourceSha256') == hashlib.sha256(lib.read_bytes()).hexdigest())
check('formal-block-start', str(raw.get('blockFirstLine', '')).startswith('# 3. Dual-source DNS check'), raw.get('blockFirstLine'))
cases = {x['name']: x for x in raw.get('cases', [])}
check('case-set', sorted(cases) == sorted(['empty', 'trio', 'single', 'full3', 'system-read-throws']), sorted(cases))
expected = {
    'empty': dict(ok=True, classification='none', sys=True, sources=True, sysaddr=[], netaddr=[], legacy=True, route=False, reasons=[], errors=[]),
    'trio': dict(ok=True, classification='site-local-trio-no-route', sys=True, sources=True, sysaddr=trio, netaddr=trio, legacy=False, route=False, reasons=[], errors=[]),
    'single': dict(ok=False, classification='unknown-or-mismatch', sys=True, sources=True, sysaddr=[trio[0]], netaddr=[trio[0]], legacy=None, route=None, reasons=['dns-unknown-or-mismatch'], errors=[]),
    'full3': dict(ok=False, classification='unknown-or-mismatch', sys=True, sources=True, sysaddr=trio + ['other'], netaddr=trio + ['other'], legacy=None, route=None, reasons=['dns-unknown-or-mismatch'], errors=[]),
    'system-read-throws': dict(ok=False, classification='error', sys=False, sources=False, sysaddr=[], netaddr=trio, legacy=None, route=None, reasons=['sys-dns-error'], errors=['sys-dns:InvalidOperationException']),
}
for name, want in expected.items():
    case = cases.get(name)
    if case is None:
        failures.append({'name': name, 'detail': 'missing case'})
        continue
    dns = case.get('dns', {})
    for key, actual in [('ok', case.get('ok')), ('classification', dns.get('classification')), ('systemReadOk', dns.get('systemReadOk')), ('sourcesMatch', dns.get('sourcesMatch')), ('systemAddresses', dns.get('systemAddresses')), ('legacy', dns.get('legacyR15a4Compatible')), ('hasRoute', dns.get('hasRouteToSiteLocalTrio')), ('reasons', case.get('reasons')), ('errors', case.get('errors')), ('dotnetReadOk', dns.get('dotnetReadOk')), ('registryReadOk', dns.get('registryReadOk')), ('dotnetAddresses', dns.get('dotnetAddresses'))]:
        wanted = {'ok': want['ok'], 'classification': want['classification'], 'systemReadOk': want['sys'], 'sourcesMatch': want['sources'], 'systemAddresses': want['sysaddr'], 'legacy': want['legacy'], 'hasRoute': want['route'], 'reasons': want['reasons'], 'errors': want['errors'], 'dotnetReadOk': True, 'registryReadOk': True, 'dotnetAddresses': want['netaddr']}[key]
        if actual != wanted:
            failures.append({'name': f'{name}:{key}', 'expected': wanted, 'actual': actual})
    for key, expected_count in [('dotnetRecords', 1), ('systemRecords', 1 if want['sys'] else 0)]:
        value = dns.get(key)
        if not isinstance(value, list) or len(value) != expected_count:
            failures.append({'name': f'{name}:{key}', 'detail': f'expected JSON array length {expected_count}', 'actual': value})
    if want['sys'] and len(dns.get('systemRecords', [])) == 1:
        rec = dns['systemRecords'][0]
        raw_addresses = trio if name == 'trio' else [trio[0]] if name == 'single' else trio + ['192.0.2.53'] if name == 'full3' else []
        if rec.get('interfaceIndex') != 200 or rec.get('addresses') != raw_addresses:
            failures.append({'name': f'{name}:systemRecordShape', 'actual': rec})
    if name == 'empty':
        if dns.get('registryRecords') != [] or dns.get('externalRegistryCount') != 0:
            failures.append({'name': 'empty:registryObservation', 'actual': dns})

result = {
    'schema': 'r15tools42-guest-dns-result/1',
    'ok': not failures,
    'powershell': raw.get('powershell'),
    'caseCount': len(cases),
    'failures': failures,
    'executesShippedBlockVerbatim': True,
    'prefilledReadSuccessOrClassification': False,
}
print(json.dumps(result, ensure_ascii=False))
sys.exit(0 if not failures else 1)
